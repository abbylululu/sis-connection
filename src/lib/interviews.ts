import "server-only";
import { z } from "zod";
import { ApiError } from "./auth";

export async function readInterviewInput<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  let body: unknown;
  try { body = await request.json(); } catch { throw new ApiError(400, "INVALID_INPUT", "请求格式有误，请重试。"); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new ApiError(400, "INVALID_INPUT", "请检查输入内容、长度和访谈版本。");
  return parsed.data;
}

export function interviewId(value: string) {
  if (!z.uuid().safeParse(value).success) throw new ApiError(400, "INVALID_ID", "访谈编号格式有误。");
  return value;
}

export function checkInterviewError(error: { code?: string } | null) {
  if (!error) return;
  if (error.code === "PT404") throw new ApiError(404, "NOT_FOUND", "找不到这场访谈，或你没有访问权限。");
  if (error.code === "PT409") throw new ApiError(409, "INTERVIEW_CHANGED", "访谈已更新或请求编号重复。请重新读取后再操作。");
  if (error.code === "22023") throw new ApiError(400, "INVALID_INPUT", "请先填写有效回答，再保存或结束访谈。");
  if (error.code === "PGRST202" || error.code === "42703") {
    throw new ApiError(503, "MIGRATION_REQUIRED", "访谈服务尚未准备好，请检查当前步骤的数据库配置。");
  }
  throw new ApiError(503, "INTERVIEW_UNAVAILABLE", "暂时无法读取或保存访谈。请稍后重新读取，确认保存结果。");
}
