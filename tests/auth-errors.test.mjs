import assert from "node:assert/strict";
import { test } from "node:test";
import { AuthApiError, AuthRetryableFetchError } from "@supabase/supabase-js";
import { classifyAuthFailure } from "../src/lib/auth-errors.ts";
import { createSupabaseFetch } from "../src/lib/supabase/request.ts";

test("a failed connection is not presented as a Supabase configuration error", () => {
  const failure = classifyAuthFailure(new AuthRetryableFetchError("fetch failed", 0));
  assert.equal(failure.code, "AUTH_NETWORK_UNAVAILABLE");
  assert.equal(failure.status, 503);
  assert.doesNotMatch(failure.message, /配置/);
});

test("disabled anonymous sign-ins retain an actionable configuration message", () => {
  const failure = classifyAuthFailure(new AuthApiError("disabled", 422, "anonymous_provider_disabled"));
  assert.equal(failure.code, "ANONYMOUS_DISABLED");
  assert.match(failure.message, /匿名登录尚未开启/);
});

test("rate limiting and upstream failures remain distinguishable", () => {
  assert.equal(classifyAuthFailure(new AuthApiError("rate limit", 429)).status, 429);
  assert.equal(classifyAuthFailure(new AuthRetryableFetchError("gateway failed", 502)).code, "AUTH_UPSTREAM_UNAVAILABLE");
});

test("unknown provider errors do not expose the raw error message", () => {
  assert.doesNotMatch(classifyAuthFailure(new Error("private diagnostic")).message, /private diagnostic/);
});

test("private requests preserve caller cancellation and bypass shared caching", async (t) => {
  const controller = new AbortController();
  controller.abort();
  t.mock.method(globalThis, "fetch", async (_input, init) => {
    assert.equal(init.cache, "no-store");
    assert.equal(init.signal.aborted, true);
    return new Response("ok");
  });
  await createSupabaseFetch()("https://example.test", { signal: controller.signal });
});

test("an unresponsive upstream is aborted within the client request budget", async (t) => {
  t.mock.method(globalThis, "fetch", (_input, init) => new Promise((_resolve, reject) => {
    const guard = setTimeout(() => reject(new Error("Request was never aborted")), 1000);
    const abort = () => { clearTimeout(guard); reject(init.signal.reason); };
    if (init.signal.aborted) abort();
    else init.signal.addEventListener("abort", abort, { once: true });
  }));
  await assert.rejects(createSupabaseFetch(25)("https://example.test"), { name: "TimeoutError" });
});
