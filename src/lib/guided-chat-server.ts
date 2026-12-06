import "server-only";
import { readProfile } from "@/lib/profile-storage";
import { decodeGuidedAnswer, presentInterview } from "@/lib/guided-chat";
import type { InterviewDetail } from "@/lib/interview-schema";

export async function presentOwnerInterview(detail: InterviewDetail, ownerId: string) {
  const last = detail.turns.at(-1);
  if (detail.session.status === "completed" || detail.turns.length >= 3 || last && decodeGuidedAnswer(last.answer)?.nextPrompt) return presentInterview(detail);
  const profile = await readProfile(ownerId);
  return presentInterview(detail, profile.data.portrait);
}
