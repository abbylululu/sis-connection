import { ApiError, apiErrorResponse, privateJson, requireIdentity, requireSameOrigin } from "@/lib/auth";
import { answerSchema } from "@/lib/interview-schema";
import type { InterviewDetail } from "@/lib/interview-schema";
import { checkInterviewError, interviewId, readInterviewInput } from "@/lib/interviews";
import { decodeGuidedAnswer, encodeGuidedAnswer, missingProfileDimensions, nextGuidedPrompt, sameGuidedInput } from "@/lib/guided-chat";
import { presentOwnerInterview } from "@/lib/guided-chat-server";
import { readProfile } from "@/lib/profile-storage";
import { attachGuidedFollowup } from "@/lib/guided-chat-model";
import { modelSettings } from "@/lib/profile-followup";
import { createServerSupabase } from "@/lib/supabase/server";

// Coalesce retries in this worker; the database request ID remains the durable
// source of truth across workers. Entries expire and never contain API keys.
const preparing = new Map<string, { encoded: string; until: number; result: Promise<string> }>();
const rates = new Map<string, { count: number; until: number }>();
function allowModelCall(ownerId: string) {
  const now = Date.now();
  for (const [key, value] of rates) if (value.until <= now) rates.delete(key);
  if (rates.size >= 10000 && !rates.has(ownerId)) return false;
  const rate = rates.get(ownerId) ?? { count: 0, until: now + 60000 };
  if (rate.count >= 8) return false;
  rates.set(ownerId, { ...rate, count: rate.count + 1 });
  return true;
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    requireSameOrigin(request);
    const id = interviewId((await context.params).id);
    const input = await readInterviewInput(request, answerSchema);
    const { supabase, user } = await requireIdentity();
    let answer = input.answer;
    if (input.guided) {
      const result = await supabase.rpc("read_interview", { p_session_id: id });
      checkInterviewError(result.error);
      if (!result.data) throw new ApiError(404, "NOT_FOUND", "找不到这次聊天，或你没有访问权限。");
      const current = result.data as InterviewDetail;
      const duplicate = current.turns.find((turn) => turn.client_request_id === input.requestId);
      if (duplicate) {
        const saved = decodeGuidedAnswer(duplicate.answer);
        if (!saved || !sameGuidedInput(saved, input.guided)) throw new ApiError(409, "INTERVIEW_CHANGED", "请求编号已经使用，请重新读取后再试。");
        return privateJson(await presentOwnerInterview(current, user.id));
      }
      if (current.session.version !== input.expectedVersion) throw new ApiError(409, "INTERVIEW_CHANGED", "聊天已更新，请重新读取当前问题。");
      const profile = await readProfile(user.id);
      const prompt = nextGuidedPrompt(current, profile.data.portrait);
      if (!prompt) throw new ApiError(409, "INTERVIEW_CHANGED", "这次聊天已经聊完了，可以回看或开启下一次。");
      try { answer = encodeGuidedAnswer(prompt, input.guided); }
      catch (error) { throw new ApiError(400, "INVALID_ANSWER", error instanceof Error ? error.message : "请重新选择回答。"); }
      const provisional: InterviewDetail = { ...current, turns: [...current.turns, { id: input.requestId, client_request_id: input.requestId, turn_no: current.turns.length + 1, question: prompt.question, answer, next_question: null, created_at: new Date().toISOString() }] };
      const next = nextGuidedPrompt(provisional, profile.data.portrait);
      const key = `${user.id}:${id}:${input.requestId}`;
      const now = Date.now();
      for (const [pendingKey, value] of preparing) if (value.until <= now) preparing.delete(pendingKey);
      let preparation = preparing.get(key);
      if (preparation && preparation.encoded !== answer) throw new ApiError(409, "INTERVIEW_CHANGED", "这个保存请求正在处理中，请勿改变其内容。");
      if (!preparation) {
        if (preparing.size >= 1000) throw new ApiError(429, "BUSY", "正在处理较多回答，请稍后重试。");
        const needsModel = Boolean(next && input.guided.note && input.guided.modelConsent && !input.guided.skipped);
        const rateLimited = needsModel && !allowModelCall(user.id);
        preparation = { encoded: answer, until: now + 120000, result: attachGuidedFollowup(answer, next, missingProfileDimensions(profile.data.portrait), input.requestId, modelSettings(process.env), fetch, rateLimited) };
        preparing.set(key, preparation);
      }
      answer = await preparation.result;
    } else if (answer && decodeGuidedAnswer(answer)) {
      throw new ApiError(400, "INVALID_ANSWER", "请使用选择题入口提交回答。");
    }
    // Model latency can outlive the original client's shared 12s deadline.
    const writer = await createServerSupabase();
    const { data, error } = await writer.rpc("append_interview_answer", {
      p_session_id: id, p_request_id: input.requestId, p_expected_version: input.expectedVersion, p_answer: answer,
    });
    if (error?.code === "PT409" && input.guided) {
      // Concurrent workers may produce different prompts; only the committed
      // envelope wins. A replay returns that persisted question unchanged.
      const latest = await writer.rpc("read_interview", { p_session_id: id });
      checkInterviewError(latest.error);
      const detail = latest.data as InterviewDetail | null;
      const duplicate = detail?.turns.find((turn) => turn.client_request_id === input.requestId);
      const saved = duplicate ? decodeGuidedAnswer(duplicate.answer) : null;
      if (detail && saved && sameGuidedInput(saved, input.guided)) return privateJson(await presentOwnerInterview(detail, user.id));
    }
    checkInterviewError(error);
    return privateJson(await presentOwnerInterview(data, user.id));
  } catch (error) { return apiErrorResponse(error); }
}
