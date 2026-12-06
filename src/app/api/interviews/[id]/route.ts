import { ApiError, apiErrorResponse, privateJson, requireIdentity } from "@/lib/auth";
import { checkInterviewError, interviewId } from "@/lib/interviews";
import { presentOwnerInterview } from "@/lib/guided-chat-server";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const id = interviewId((await context.params).id);
    const { supabase, user } = await requireIdentity();
    const { data, error } = await supabase.rpc("read_interview", { p_session_id: id });
    checkInterviewError(error);
    if (!data) throw new ApiError(404, "NOT_FOUND", "找不到这次聊天，或你没有访问权限。");
    return privateJson(await presentOwnerInterview(data, user.id));
  } catch (error) { return apiErrorResponse(error); }
}
