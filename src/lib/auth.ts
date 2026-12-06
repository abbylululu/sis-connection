import "server-only";

import { isAuthSessionMissingError, type User } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { classifyAuthFailure } from "@/lib/auth-errors";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export function privateJson(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", Vary: "Cookie" },
  });
}

export function apiErrorResponse(error: unknown) {
  if (error instanceof ApiError) {
    return privateJson({ error: { code: error.code, message: error.message } }, error.status);
  }
  return privateJson(
    { error: { code: "SERVICE_UNAVAILABLE", message: "身份服务暂时无法连接，请稍后重试。" } },
    503,
  );
}

export async function getVerifiedUser(supabase: Awaited<ReturnType<typeof createServerSupabase>>) {
  const { data, error } = await supabase.auth.getUser();
  if (error && !isAuthSessionMissingError(error)) {
    // A temporary Auth outage must not silently replace an existing identity.
    const failure = classifyAuthFailure(error);
    if (failure.code === "AUTH_NETWORK_UNAVAILABLE" || failure.code === "AUTH_UPSTREAM_UNAVAILABLE") {
      throw new ApiError(failure.status, failure.code, failure.message);
    }
    throw new ApiError(503, "AUTH_UNAVAILABLE", "暂时无法验证已有身份，请稍后重试。");
  }
  return data.user;
}

export async function requireIdentity() {
  const supabase = await createServerSupabase();
  const user = await getVerifiedUser(supabase);
  if (!user) throw new ApiError(401, "AUTH_REQUIRED", "请先建立身份。");
  return { supabase, user };
}

export function publicIdentity(user: User) {
  return { id: user.id, isAnonymous: user.is_anonymous === true, createdAt: user.created_at };
}

export function requireSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  let source: URL;
  try {
    source = new URL(origin ?? "");
  } catch {
    throw new ApiError(403, "ORIGIN_REJECTED", "请从本站页面发起操作。");
  }
  // Next normalizes loopback URLs to localhost internally; the Host header
  // preserves the actual browser origin (e.g. 127.0.0.1) behind its proxy.
  const host = request.headers.get("host") ?? new URL(request.url).host;
  const protocol = request.headers.get("x-forwarded-proto")?.split(",")[0].trim()
    ?? new URL(request.url).protocol.slice(0, -1);
  if (source.origin !== origin || source.host !== host || source.protocol !== `${protocol}:`) {
    throw new ApiError(403, "ORIGIN_REJECTED", "请从本站页面发起操作。");
  }
}
