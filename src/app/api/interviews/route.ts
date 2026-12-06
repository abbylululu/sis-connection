import { apiErrorResponse, privateJson, requireIdentity, requireSameOrigin } from "@/lib/auth";
import { createInterviewSchema } from "@/lib/interview-schema";
import { checkInterviewError, readInterviewInput } from "@/lib/interviews";
import { presentOwnerInterview } from "@/lib/guided-chat-server";

export async function GET() {
  try {
    const { supabase, user } = await requireIdentity();
    const { data, error } = await supabase.from("interview_sessions")
      .select("id,title,initial_question,status,version,created_at,updated_at,completed_at")
      .eq("owner_id", user.id).order("updated_at", { ascending: false }).order("id").limit(50);
    checkInterviewError(error);
    return privateJson({ sessions: data });
  } catch (error) { return apiErrorResponse(error); }
}

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const input = await readInterviewInput(request, createInterviewSchema);
    const { supabase, user } = await requireIdentity();
    const { data, error } = await supabase.rpc("create_interview", { p_request_id: input.requestId, p_title: input.title });
    checkInterviewError(error);
    return privateJson(await presentOwnerInterview(data, user.id));
  } catch (error) { return apiErrorResponse(error); }
}
