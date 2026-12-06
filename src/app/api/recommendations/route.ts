import { ApiError, apiErrorResponse, privateJson, requireIdentity, requireSameOrigin } from "@/lib/auth";
import { readProfile } from "@/lib/profile-storage";
import { matchingPerson, modelRecommendations, recommendationRequestSchema, type RecommendationResponse } from "@/lib/recommendations";
import { readRecommendationPreferences, recommendationCandidates } from "@/lib/recommendations-storage";
import { modelSettings } from "@/lib/profile-followup";
import { readJson } from "@/lib/request-json";

const limits = new Map<string, { count: number; until: number; active: boolean }>();
export async function POST(request: Request) {
  let release: (() => void) | undefined;
  try {
    requireSameOrigin(request);
    const { user } = await requireIdentity();
    const input = recommendationRequestSchema.safeParse(await readJson(request, 2000));
    if (!input.success) throw new ApiError(400, "INVALID_INPUT", "请从发现页面发起推荐。");
    if (input.data.expectedOwnerId !== user.id) throw new ApiError(409, "IDENTITY_CHANGED", "登录身份已变化，请刷新页面后继续。");
    const now = Date.now();
    for (const [id, limit] of limits) if (limit.until <= now && !limit.active) limits.delete(id);
    const limit = limits.get(user.id) ?? { count: 0, until: now + 60000, active: false };
    if (limit.active || limit.count >= 12 || !limits.has(user.id) && limits.size >= 10000) throw new ApiError(429, "RECOMMENDATIONS_RATE_LIMITED", "小知正在帮你找朋友，请稍等片刻再刷新。");
    limit.count += 1; limit.active = true; limits.set(user.id, limit);
    release = () => { limit.active = false; };
    const ownProfile = await readProfile(user.id);
    const viewer = matchingPerson(user.id, ownProfile.data);
    if (!viewer) throw new ApiError(409, "PROFILE_REQUIRED", "先填写并发布一点好奇画像，小知就能根据你愿意分享的信息找朋友。");
    const preferences = await readRecommendationPreferences(user.id);
    const { candidates, scannedCount } = await recommendationCandidates(user.id, preferences.excludedIds);
    const result: RecommendationResponse = { ownerId: user.id, preferencesRevision: preferences.revision, excludedCount: preferences.excludedIds.length, candidateCount: candidates.length, scannedCount, items: [], mode: "empty", message: "暂时没有更多已公开画像的小伙伴。你可以邀请朋友加入，之后再来看看。" };
    if (!candidates.length) return privateJson(result);
    const config = modelSettings(process.env);
    if (!config.key) throw new ApiError(503, "MODEL_NOT_CONFIGURED", "小知的推荐模型尚未连接，请联系应用管理员。");
    try { result.items = await modelRecommendations(viewer, candidates, config); }
    catch { throw new ApiError(502, "RECOMMENDATIONS_MODEL_UNAVAILABLE", "这次推荐没有完成，请重试。"); }
    // Re-check authorization and exclusions after the model's longer request.
    const latestOwn = await readProfile(user.id);
    const latestPreferences = await readRecommendationPreferences(user.id);
    if (latestOwn.revision !== ownProfile.revision || latestPreferences.revision !== preferences.revision) throw new ApiError(409, "RECOMMENDATIONS_CHANGED", "你的画像或偏好刚刚更新，请重新推荐。");
    const checked = await Promise.all(result.items.map(async (item) => {
      const latest = matchingPerson(item.person.id, (await readProfile(item.person.id)).data);
      const fact = latest?.facts.find((entry) => entry.id === item.candidateFact.id && entry.text === item.candidateFact.text && entry.label === item.candidateFact.label);
      return latest && fact ? { ...item, person: latest.person } : null;
    }));
    result.items = checked.filter((item): item is NonNullable<typeof item> => item !== null);
    result.mode = "model";
    result.message = result.items.length < 20 ? `这次找到 ${result.items.length} 位真实小伙伴；人数不足 20 时只展示实际结果。` : "小知从真实公开画像中挑选了 20 位小伙伴，推荐理由都附有双方原话。";
    return privateJson(result);
  } catch (error) { return apiErrorResponse(error); }
  finally { release?.(); }
}
