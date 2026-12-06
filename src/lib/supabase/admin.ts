import "server-only";
import { createClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/auth";

// Never attach browser cookies to this client. Call only after owner verification.
export function createAdminSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key?.startsWith("sb_secret_")) {
    throw new ApiError(503, "AI_CONFIG_REQUIRED", "回答已保存。追问服务尚未配置完成，请稍后重试。");
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: (input, init = {}) => fetch(input, {
        ...init, cache: "no-store",
        signal: init.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(8000)]) : AbortSignal.timeout(8000),
      }),
    },
  });
}
