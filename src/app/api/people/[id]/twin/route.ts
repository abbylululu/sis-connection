import { z } from "zod";
import { ApiError, apiErrorResponse, privateJson, requireIdentity, requireSameOrigin } from "@/lib/auth";
import { isShared, twinPerson } from "@/lib/cloud-profile";
import { modelSettings } from "@/lib/profile-followup";
import { modelTwin, twinInputSchema } from "@/lib/twin-model";
import { readProfile } from "@/lib/profile-storage";
import { readJson } from "@/lib/request-json";

const limits = new Map<string, { count: number; until: number; active: number }>();
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    requireSameOrigin(request);
    const parsed = twinInputSchema.safeParse(await readJson(request, 8000));
    if (!parsed.success) throw new ApiError(400, "INVALID_QUESTION", "请填写一个简短的问题，最多保留四个先前问题。");
    const { user } = await requireIdentity();
    const { id } = await params;
    const ownerId = id === "self" ? user.id : id;
    if (!z.uuid().safeParse(ownerId).success) throw new ApiError(404, "NOT_FOUND", "没有找到这个分身。");
    const profile = await readProfile(ownerId);
    if (id !== "self" && (!profile.revision || !isShared(profile.data))) throw new ApiError(404, "NOT_SHARED", "本人尚未授权分享，或已撤回授权。");
    const now = Date.now();
    for (const [key, limit] of limits) if (limit.until <= now && limit.active === 0) limits.delete(key);
    if (limits.size >= 10000 && !limits.has(user.id)) throw new ApiError(429, "TWIN_BUSY", "小知暂时繁忙，请稍后再来聊。");
    const limit = limits.get(user.id) ?? { count: 0, until: now + 60000, active: 0 };
    if (limit.count >= 12 || limit.active >= 1) throw new ApiError(429, "TWIN_RATE_LIMITED", "先等小知回答完这一句，稍后再继续聊。");
    limit.count += 1; limit.active += 1; limits.set(user.id, limit);
    try {
      let answer;
      try { answer = await modelTwin(twinPerson(ownerId, profile.data), parsed.data, modelSettings(process.env)); }
      catch (error) {
        if (error instanceof Error && error.message === "MODEL_NOT_CONFIGURED") throw new ApiError(503, "MODEL_NOT_CONFIGURED", "小知的模型尚未配置，请稍后再试。");
        throw new ApiError(502, "TWIN_MODEL_UNAVAILABLE", "小知这次没有生成有依据的回答。请重试，或换一个与已分享内容有关的问题。");
      }
      // A revocation made while the model was generating must also take effect.
      const current = await readProfile(ownerId);
      if (current.revision !== profile.revision) throw new ApiError(409, "TWIN_AUTHORIZATION_CHANGED", "本人刚刚更新了资料或授权，请重新提问。");
      return privateJson({ ...answer, revision: profile.revision });
    } finally { limit.active -= 1; }
  } catch (error) { return apiErrorResponse(error); }
}
