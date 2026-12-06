import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { ApiError } from "@/lib/auth";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { cloudProfileSchema } from "@/lib/cloud-profile";
import { PROFILE_EDITOR, readProfile } from "@/lib/profile-storage";
import { matchingPerson, type MatchingPerson } from "@/lib/recommendations";

const PREFERENCES = "curious-recommendation-preferences-v1";
const preferencesSchema = z.object({ kind: z.literal(PREFERENCES), excludedIds: z.array(z.uuid()).max(2000), mutationId: z.uuid(), candidateId: z.uuid() }).strict();
export type RecommendationPreferences = { ownerId: string; revision: number; excludedIds: string[]; mutationId: string | null; candidateId: string | null };
function preferencesId(ownerId: string) {
  const hex = createHash("sha256").update(`${PREFERENCES}:${ownerId}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
function failure() { return new ApiError(503, "RECOMMENDATIONS_STORAGE_UNAVAILABLE", "暂时无法读取推荐资料，请稍后再试。"); }
function decode(row: { owner_id: string; revision: number; items: unknown }): RecommendationPreferences {
  const parsed = preferencesSchema.safeParse(Array.isArray(row.items) ? row.items[0] : null);
  if (!parsed.success) throw failure();
  return { ownerId: row.owner_id, revision: row.revision, excludedIds: parsed.data.excludedIds, mutationId: parsed.data.mutationId, candidateId: parsed.data.candidateId };
}
export async function readRecommendationPreferences(ownerId: string): Promise<RecommendationPreferences> {
  const { data, error } = await createAdminSupabase().from("profile_drafts").select("owner_id,revision,items").eq("id", preferencesId(ownerId)).eq("owner_id", ownerId).eq("prompt_version", PREFERENCES).maybeSingle();
  if (error) throw failure();
  return data ? decode(data) : { ownerId, revision: 0, excludedIds: [], mutationId: null, candidateId: null };
}
export async function dismissRecommendation(ownerId: string, candidateId: string, expectedRevision: number, mutationId: string): Promise<RecommendationPreferences> {
  if (ownerId === candidateId) throw new ApiError(400, "INVALID_CANDIDATE", "不能对自己的画像执行此操作。");
  const current = await readRecommendationPreferences(ownerId);
  if (current.mutationId === mutationId && current.candidateId !== candidateId) throw new ApiError(409, "MUTATION_REUSED", "这次操作标识已被使用，请刷新推荐后重试。");
  if (current.excludedIds.includes(candidateId)) return current;
  if (current.revision !== expectedRevision) throw new ApiError(409, "PREFERENCES_CONFLICT", "另一个页面更新了推荐偏好，请刷新推荐后再选择。");
  if (current.excludedIds.length >= 2000) throw new ApiError(409, "PREFERENCES_FULL", "暂时达到不感兴趣列表的容量上限。");
  const candidate = await readProfile(candidateId);
  if (!matchingPerson(candidateId, candidate.data)) throw new ApiError(404, "CANDIDATE_UNAVAILABLE", "这位小伙伴已经撤回画像，请刷新推荐。");
  const client = createAdminSupabase();
  const values = { revision: current.revision + 1, updated_at: new Date().toISOString(), items: [{ kind: PREFERENCES, excludedIds: [...current.excludedIds, candidateId], mutationId, candidateId }] };
  const query = current.revision === 0
    ? client.from("profile_drafts").insert({ ...values, id: preferencesId(ownerId), owner_id: ownerId, status: "ready", memory_version: 0, memory_snapshot: [], prompt_version: PREFERENCES, model_id: null })
    : client.from("profile_drafts").update(values).eq("id", preferencesId(ownerId)).eq("owner_id", ownerId).eq("prompt_version", PREFERENCES).eq("revision", expectedRevision);
  const { data, error } = await query.select("owner_id,revision,items").maybeSingle();
  if (error && error.code !== "23505") throw failure();
  if (!data) {
    const latest = await readRecommendationPreferences(ownerId);
    if (latest.excludedIds.includes(candidateId)) return latest;
    throw new ApiError(409, "PREFERENCES_CONFLICT", "另一页面刚修改了推荐偏好，请刷新后重试。");
  }
  return decode(data);
}

export async function recommendationCandidates(ownerId: string, excludedIds: string[]) {
  const excluded = new Set([ownerId, ...excludedIds]);
  const seen = new Set<string>();
  const candidates: MatchingPerson[] = [];
  const client = createAdminSupabase();
  let scannedCount = 0;
  // Bounded work for a hackathon-scale user base. Excluded and private users do
  // not consume the 40-person model shortlist. Scan additional pages if needed.
  for (let offset = 0; offset < 1000 && candidates.length < 40; offset += 100) {
    const { data, error } = await client.from("profile_drafts").select("owner_id,items").eq("prompt_version", PROFILE_EDITOR).neq("owner_id", ownerId).order("updated_at", { ascending: false }).order("id").range(offset, offset + 99);
    if (error) throw failure();
    scannedCount += data.length;
    for (const row of data) {
      if (excluded.has(row.owner_id) || seen.has(row.owner_id)) continue;
      seen.add(row.owner_id);
      const item = Array.isArray(row.items) ? row.items[0] : null;
      if (item?.kind !== PROFILE_EDITOR) continue;
      const parsed = cloudProfileSchema.safeParse(item.data);
      if (!parsed.success) continue;
      const person = matchingPerson(row.owner_id, parsed.data);
      if (person) candidates.push(person);
      if (candidates.length === 40) break;
    }
    if (data.length < 100) break;
  }
  return { candidates, scannedCount };
}
