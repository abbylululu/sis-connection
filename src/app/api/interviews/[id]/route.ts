import { ApiError, apiErrorResponse, privateJson, requireIdentity } from "@/lib/auth";
import { checkInterviewError, interviewId } from "@/lib/interviews";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const id = interviewId((await context.params).id);
    const { supabase } = await requireIdentity();
    const { data, error } = await supabase.rpc("read_interview", { p_session_id: id });
    checkInterviewError(error);
    if (!data) throw new ApiError(404, "NOT_FOUND", "找不到这场访谈，或你没有访问权限。");
    return privateJson(data);
  } catch (error) { return apiErrorResponse(error); }
}
