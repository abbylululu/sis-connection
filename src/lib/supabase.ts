import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export type TestMessage = { id: number; content: string; created_at: string };
let client: SupabaseClient | undefined;
export const isConfigured = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
);

export function getSupabase() {
  if (client) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("请先填写项目根目录的 .env.local，然后重启开发服务。");
  if (!key.startsWith("sb_publishable_")) {
    throw new Error("请使用 Supabase 的 publishable key，不要使用 secret 或 service_role 密钥。");
  }
  client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return client;
}

export async function readMessages(): Promise<TestMessage[]> {
  const { data, error } = await getSupabase()
    .from("test_messages")
    .select("id, content, created_at")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(20)
    .abortSignal(AbortSignal.timeout(15000));
  if (error) throw new Error(`读取失败：${error.message}`);
  return data ?? [];
}
