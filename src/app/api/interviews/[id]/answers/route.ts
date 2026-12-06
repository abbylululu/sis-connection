import { apiErrorResponse, privateJson, requireIdentity, requireSameOrigin } from "@/lib/auth";
import { answerSchema } from "@/lib/interview-schema";
import { checkInterviewError, interviewId, readInterviewInput } from "@/lib/interviews";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    requireSameOrigin(request);
    const id = interviewId((await context.params).id);
    const input = await readInterviewInput(request, answerSchema);
    const { supabase } = await requireIdentity();
    const { data, error } = await supabase.rpc("append_interview_answer", {
      p_session_id: id, p_request_id: input.requestId, p_expected_version: input.expectedVersion, p_answer: input.answer,
    });
    checkInterviewError(error);
    return privateJson(data);
  } catch (error) { return apiErrorResponse(error); }
}
