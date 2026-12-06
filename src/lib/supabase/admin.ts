import "server-only";
import { createClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/auth";
import { getSupabaseConfig } from "./config";
import { createSupabaseFetch } from "./request";

// Secret is confined to the server. Callers must verify identity and scope every
// write to that owner; public reads must apply a projection before responding.
export function createAdminSupabase() {
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!secret) throw new ApiError(503, "STORAGE_NOT_CONFIGURED", "云端保存尚未配置，请联系应用管理员。");
  return createClient(getSupabaseConfig().url, secret, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: createSupabaseFetch() } });
}
