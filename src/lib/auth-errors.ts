import { isAuthError, isAuthRetryableFetchError } from "@supabase/supabase-js";

export function classifyAuthFailure(error: unknown) {
  if (isAuthError(error)) {
    if (error.code === "anonymous_provider_disabled") {
      return { status: 503, code: "ANONYMOUS_DISABLED", message: "匿名登录尚未开启，请先在 Supabase 完成认证配置。" };
    }
    if (error.status === 429) {
      return { status: 429, code: "AUTH_RATE_LIMITED", message: "建立身份的请求过于频繁，请稍后重试。" };
    }
    if (isAuthRetryableFetchError(error) && error.status === 0) {
      return { status: 503, code: "AUTH_NETWORK_UNAVAILABLE", message: "暂时无法连接身份服务，请稍后重试。" };
    }
    if (isAuthRetryableFetchError(error) || (error.status !== undefined && error.status >= 500)) {
      return { status: 503, code: "AUTH_UPSTREAM_UNAVAILABLE", message: "身份服务暂时不可用，请稍后重试。" };
    }
  }
  return { status: 503, code: "SIGN_IN_FAILED", message: "身份创建未成功，请稍后重试。" };
}
