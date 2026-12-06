import { apiErrorResponse, privateJson, requireIdentity, requireSameOrigin } from "@/lib/auth";
import { completeSchema } from "@/lib/interview-schema";
import { checkInterviewError, interviewId, readInterviewInput } from "@/lib/interviews";
import { presentOwnerInterview } from "@/lib/guided-chat-server";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    requireSameOrigin(request);
    const id = interviewId((await context.params).id);
    const input = await readInterviewInput(request, completeSchema);
    const { supabase, user } = await requireIdentity();
    const { data, error } = await supabase.rpc("complete_interview", { p_session_id: id, p_expected_version: input.expectedVersion });
    checkInterviewError(error);
    return privateJson(await presentOwnerInterview(data, user.id));
  } catch (error) { return apiErrorResponse(error); }
}
