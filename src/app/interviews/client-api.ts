export async function interviewRequest<T>(path: string, body?: unknown, signal?: AbortSignal, timeoutMs = 20000): Promise<T> {
  const response = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    cache: "no-store",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error?.message ?? "操作未完成，请重新读取后再试。");
  return result;
}

export function interviewMessage(error: unknown) {
  if (error instanceof TypeError || (error instanceof Error && error.name === "TimeoutError")) {
    return "连接暂时中断，保存结果尚未确认。请重新读取，或使用相同内容重试。";
  }
  return error instanceof Error ? error.message : "操作未完成，请重试。";
}
