import { apiErrorResponse, privateJson, requireIdentity, requireSameOrigin } from "@/lib/auth";
import { completeSchema } from "@/lib/interview-schema";
import { checkInterviewError, interviewId, readInterviewInput } from "@/lib/interviews";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    requireSameOrigin(request);
    const id = interviewId((await context.params).id);
    const input = await readInterviewInput(request, completeSchema);
    const { supabase } = await requireIdentity();
    const { data, error } = await supabase.rpc("complete_interview", { p_session_id: id, p_expected_version: input.expectedVersion });
    checkInterviewError(error);
    return privateJson(data);
  } catch (error) { return apiErrorResponse(error); }
}
