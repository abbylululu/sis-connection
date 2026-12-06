import {
  ApiError,
  apiErrorResponse,
  getVerifiedUser,
  privateJson,
  publicIdentity,
  requireSameOrigin,
} from "@/lib/auth";
import { initializePrivateSpace } from "@/lib/identity";
import { createServerSupabase } from "@/lib/supabase/server";
import { classifyAuthFailure } from "@/lib/auth-errors";

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const supabase = await createServerSupabase();
    let user = await getVerifiedUser(supabase);
    const restored = Boolean(user);

    if (!user) {
      const { data, error } = await supabase.auth.signInAnonymously();
      if (error) {
        console.error("Anonymous sign-in failed", { name: error.name, code: error.code, status: error.status });
        const failure = classifyAuthFailure(error);
        throw new ApiError(failure.status, failure.code, failure.message);
      }
      user = data.user;
    }

    if (!user) throw new ApiError(503, "SIGN_IN_FAILED", "身份未能建立，请重试。");
    const space = await initializePrivateSpace(supabase, user.id);
    return privateJson({ user: publicIdentity(user), space, restored }, restored ? 200 : 201);
  } catch (error) {
    return apiErrorResponse(error);
  }
}
