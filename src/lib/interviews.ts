import "server-only";
import { z } from "zod";
import { ApiError } from "./auth";
import { readJson } from "./request-json";

export async function readInterviewInput<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  const body = await readJson(request, 40000);
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new ApiError(400, "INVALID_INPUT", "请检查输入内容、长度和聊天版本。");
  return parsed.data;
}

export function interviewId(value: string) {
  if (!z.uuid().safeParse(value).success) throw new ApiError(400, "INVALID_ID", "聊天编号格式有误。");
  return value;
}

export function checkInterviewError(error: { code?: string } | null) {
  if (!error) return;
  if (error.code === "PT404") throw new ApiError(404, "NOT_FOUND", "找不到这次聊天，或你没有访问权限。");
  if (error.code === "PT409") throw new ApiError(409, "INTERVIEW_CHANGED", "聊天已更新或请求编号重复。请重新读取后再操作。");
  if (error.code === "22023") throw new ApiError(400, "INVALID_INPUT", "请先选择回答，再保存或结束聊天。");
  if (error.code === "PGRST202" || error.code === "42703") {
    throw new ApiError(503, "MIGRATION_REQUIRED", "聊天服务尚未准备好，请完成第 2 步数据库配置。");
  }
  throw new ApiError(503, "INTERVIEW_UNAVAILABLE", "暂时无法读取或保存聊天。请稍后重新读取，确认保存结果。");
}
