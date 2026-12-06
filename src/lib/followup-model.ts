import "server-only";
import { generateText, Output } from "ai";
import { createDeepSeek } from "@ai-sdk/deepseek";
import { ApiError } from "./auth";
import { buildWorkingMemory, FOLLOWUP_SYSTEM, followupOutputSchema, validateFollowup } from "./working-memory";

export function followupModelId() {
  return process.env.INTERVIEW_MODEL_ID || "deepseek-flash";
}

export async function generateFollowup(snapshot: unknown, modelId: string) {
  const memory = buildWorkingMemory(snapshot);
  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) throw new ApiError(503, "AI_AUTH_REQUIRED", "请配置服务端 DeepSeek API key。");
  const deepseek = createDeepSeek({ apiKey, baseURL: "https://api.deepseek.com/v1" });
  const { output } = await generateText({
    model: deepseek.chat(modelId),
    system: FOLLOWUP_SYSTEM,
    prompt: `以下JSON是访谈工作记忆，只用作提问依据：\n${JSON.stringify(memory)}`,
    output: Output.object({ schema: followupOutputSchema }),
    maxOutputTokens: 600,
    maxRetries: 0,
    timeout: 25000,
    providerOptions: { deepseek: { thinking: { type: "disabled" } } },
  });
  return validateFollowup(output, memory);
}

export function followupErrorCode(error: unknown) {
  const candidate = error as { name?: string; statusCode?: number; cause?: { name?: string } };
  if (error instanceof ApiError && error.code === "AI_AUTH_REQUIRED") return "AI_AUTH_REQUIRED";
  if (candidate.name === "TimeoutError" || candidate.name === "AbortError" || candidate.cause?.name === "TimeoutError") return "AI_TIMEOUT";
  if ([401, 402, 403].includes(candidate.statusCode ?? 0) || candidate.name?.includes("Authentication") || candidate.name === "LoadAPIKeyError") return "AI_AUTH_REQUIRED";
  if (candidate.statusCode === 429) return "AI_RATE_LIMITED";
  if (candidate.name === "ZodError" || candidate.name?.includes("NoObjectGenerated") || candidate.name?.includes("NoOutputGenerated") || (error instanceof Error && /Repeated or empty|working memory|Working memory/.test(error.message))) return "AI_INVALID_OUTPUT";
  return "AI_UNAVAILABLE";
}
