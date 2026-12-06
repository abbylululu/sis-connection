import { ApiError, apiErrorResponse, privateJson, requireIdentity, requireSameOrigin } from "@/lib/auth";
import { completeSchema } from "@/lib/interview-schema";
import { checkInterviewError, interviewId, readInterviewInput } from "@/lib/interviews";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";
import { followupErrorCode, followupModelId, generateFollowup } from "@/lib/followup-model";
import { FOLLOWUP_PROMPT_VERSION } from "@/lib/working-memory";

export const maxDuration = 60;

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    requireSameOrigin(request);
    const id = interviewId((await context.params).id);
    const input = await readInterviewInput(request, completeSchema);
    const { supabase, user } = await requireIdentity();
    // Verify ownership through the RLS-aware client before any privileged access.
    const owned = await supabase.rpc("read_interview", { p_session_id: id });
    checkInterviewError(owned.error);
    if (!owned.data) throw new ApiError(404, "NOT_FOUND", "找不到这场访谈，或你没有访问权限。");
    const claim = await createAdminSupabase().rpc("claim_interview_followup", {
      p_owner_id: user.id, p_session_id: id, p_expected_version: input.expectedVersion, p_model_id: followupModelId(),
    });
    checkInterviewError(claim.error);
    if (claim.data) {
      const job = claim.data;
      let question: string | null = null;
      let errorCode: string | null = null;
      try {
        if (job.prompt_version !== FOLLOWUP_PROMPT_VERSION) throw new Error("Invalid working memory prompt version");
        question = await generateFollowup(job.input_snapshot, job.model_id);
      } catch (error) {
        errorCode = followupErrorCode(error);
        // Never log original answers, prompts, provider response bodies or credentials.
        console.error("Interview followup failed", { code: errorCode });
      }
      const settled = await createAdminSupabase().rpc("settle_interview_followup", {
        p_job_id: job.id, p_lease_token: job.lease_token, p_question: question, p_error_code: errorCode,
      });
      checkInterviewError(settled.error);
    }
    // The original request client's deadline may have elapsed during generation.
    const fresh = await createServerSupabase();
    const result = await fresh.rpc("read_interview", { p_session_id: id });
    checkInterviewError(result.error);
    return privateJson(result.data);
  } catch (error) { return apiErrorResponse(error); }
}
