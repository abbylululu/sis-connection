import { ApiError, apiErrorResponse, privateJson, requireIdentity, requireSameOrigin } from "@/lib/auth";
import { dismissRecommendationSchema } from "@/lib/recommendations";
import { dismissRecommendation, readRecommendationPreferences } from "@/lib/recommendations-storage";
import { readJson } from "@/lib/request-json";

export async function GET() {
  try { const { user } = await requireIdentity(); return privateJson(await readRecommendationPreferences(user.id)); }
  catch (error) { return apiErrorResponse(error); }
}
export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const { user } = await requireIdentity();
    const input = dismissRecommendationSchema.safeParse(await readJson(request, 2500));
    if (!input.success) throw new ApiError(400, "INVALID_INPUT", "请从小伙伴卡片选择不感兴趣。");
    if (input.data.expectedOwnerId !== user.id) throw new ApiError(409, "IDENTITY_CHANGED", "登录身份已变化，请刷新页面后继续。");
    return privateJson(await dismissRecommendation(user.id, input.data.candidateId, input.data.expectedRevision, input.data.mutationId));
  } catch (error) { return apiErrorResponse(error); }
}
