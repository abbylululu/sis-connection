import { z } from "zod";
import { demoSchema, initialDemo, publicFragments, authorizedFragments, topic, type Person } from "./curious-demo.ts";
import { emptyPortrait, fieldKeys, journalContext, portraitFragments, publicJournal } from "./portrait.ts";

// Only owner-authored profile content belongs in this document. Demo conversations
// and invitations must never be uploaded as if they were real interactions.
export const cloudProfileSchema = demoSchema.pick({ nickname: true, published: true, fragments: true, portrait: true, journal: true }).strict().superRefine((data, ctx) => {
  for (const entries of [data.fragments, data.portrait.interests, data.journal]) {
    const ids = entries.map((entry) => entry.id);
    if (ids.some((id) => !id || id.length > 128) || new Set(ids).size !== ids.length) ctx.addIssue({ code: "custom", message: "内容标识重复或无效" });
  }
});
export type CloudProfile = z.infer<typeof cloudProfileSchema>;
export function profileContent(data: CloudProfile): CloudProfile {
  return cloudProfileSchema.parse({ nickname: data.nickname, published: data.published, fragments: data.fragments, portrait: data.portrait, journal: data.journal });
}
export function blankCloudProfile() { return profileContent(initialDemo); }
export const saveProfileSchema = z.object({ expectedOwnerId: z.uuid(), expectedRevision: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER), mutationId: z.uuid(), data: cloudProfileSchema }).strict();
export type SaveProfile = z.infer<typeof saveProfileSchema>;
export type CloudSnapshot = { ownerId: string; revision: number; updatedAt: string | null; mutationId: string | null; data: CloudProfile };

export function isShared(data: CloudProfile) {
  return data.published || data.journal.some((entry) => entry.visibility === "public" || entry.allowTwin);
}
// Build a new object so even network responses contain no hidden answers.
export function publicPerson(ownerId: string, data: CloudProfile): Person {
  const portrait = emptyPortrait();
  if (data.published) {
    for (const key of fieldKeys) if (data.portrait.fields[key].scope === "public") portrait.fields[key] = data.portrait.fields[key];
    portrait.interests = data.portrait.interests.filter((entry) => entry.scope === "public");
  }
  const fragments = publicFragments([...(data.published ? data.fragments : []), ...portraitFragments(portrait)]);
  const interest = topic(fragments.map((entry) => entry.text).join(" "));
  return { id: ownerId, name: data.nickname || "好奇的新朋友", initial: (data.nickname || "好").slice(0, 1), hook: "TA 想和新朋友分享什么兴趣？", interest, tags: portrait.interests.map((entry) => entry.path.at(-1)!).slice(0, 3), portrait, fragments, journal: publicJournal(data.journal) };
}
export function twinPerson(ownerId: string, data: CloudProfile): Person {
  const person = publicPerson(ownerId, data);
  return { ...person, fragments: [...authorizedFragments(data.published ? [...data.fragments, ...portraitFragments(data.portrait)] : []), ...journalContext(data.journal)], journal: undefined };
}
