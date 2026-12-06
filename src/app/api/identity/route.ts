import { apiErrorResponse, privateJson, publicIdentity, requireIdentity } from "@/lib/auth";
import { readPrivateSpace } from "@/lib/identity";

export async function GET() {
  try {
    const { supabase, user } = await requireIdentity();
    const space = await readPrivateSpace(supabase, user.id);
    return privateJson({ user: publicIdentity(user), space });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
