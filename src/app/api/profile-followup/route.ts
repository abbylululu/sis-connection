import { ApiError, apiErrorResponse, privateJson, requireIdentity, requireSameOrigin } from "@/lib/auth";
import { followupInputSchema, localFollowup } from "@/lib/portrait";
import { modelFollowup, modelSettings } from "@/lib/profile-followup";

const limits = new Map<string, { count: number; until: number }>();
export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    if (!request.headers.get("content-type")?.includes("application/json")) throw new ApiError(415, "JSON_REQUIRED", "请使用页面上的追问入口。");
    const reader = request.body?.getReader();
    if (!reader) throw new ApiError(400, "BODY_REQUIRED", "请先选择一段想继续聊的内容。");
    const chunks: Uint8Array[] = []; let length = 0;
    try { while (true) { const part = await reader.read(); if (part.done) break; length += part.value.length; if (length > 10000) { await reader.cancel(); throw new ApiError(413, "TOO_LARGE", "这段内容太长，请选择一个小片段。"); } chunks.push(part.value); } } finally { reader.releaseLock(); }
    let json: unknown;
    try { json = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { throw new ApiError(400, "INVALID_JSON", "这段内容无法读取，请重试。"); }
    const parsed = followupInputSchema.safeParse(json);
    if (!parsed.success) throw new ApiError(400, "INVALID_INPUT", "请选择 12–1200 字的一段具体内容。");
    if (!parsed.data.useModel) return privateJson({ ...localFollowup(parsed.data), mode: "local" });
    const config = modelSettings(process.env);
    if (!config.key || !config.model) throw new ApiError(503, "MODEL_NOT_CONFIGURED", "模型尚未连接。你可以先用本地追问继续表达。");
    const { user } = await requireIdentity();
    const now = Date.now();
    for (const [id, limit] of limits) if (limit.until <= now) limits.delete(id);
    if (limits.size >= 10000 && !limits.has(user.id)) throw new ApiError(429, "BUSY", "追问服务暂时繁忙，请稍后再试。");
    const limit = limits.get(user.id) ?? { count: 0, until: now + 60000 };
    if (limit.count >= 8) throw new ApiError(429, "RATE_LIMITED", "先慢慢聊完这个问题，稍后再生成追问。");
    limits.set(user.id, { ...limit, count: limit.count + 1 });
    try { return privateJson({ ...await modelFollowup(parsed.data, config), mode: "model" }); }
    catch { throw new ApiError(502, "MODEL_UNAVAILABLE", "这次模型追问没有完成，可以重试或改用本地追问。"); }
  } catch (error) { return apiErrorResponse(error); }
}
