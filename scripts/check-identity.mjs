import assert from "node:assert/strict";
import { createServerClient } from "@supabase/ssr";

const origin = process.env.IDENTITY_TEST_ORIGIN ?? "http://127.0.0.1:3000";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
assert(url && key?.startsWith("sb_publishable_"), "Missing public Supabase configuration");

function browser() {
  const jar = new Map();
  return {
    jar,
    async request(path, method = "GET") {
      const response = await fetch(new URL(path, origin), {
        method,
        headers: {
          Origin: origin,
          Cookie: [...jar].map(([name, value]) => `${name}=${value}`).join("; "),
        },
        signal: AbortSignal.timeout(30000),
      });
      for (const cookie of response.headers.getSetCookie()) {
        const [pair] = cookie.split(";");
        const equals = pair.indexOf("=");
        const name = pair.slice(0, equals);
        const value = pair.slice(equals + 1);
        if (/max-age=0(?:;|$)/i.test(cookie) || !value) jar.delete(name);
        else jar.set(name, value);
      }
      assert.match(response.headers.get("cache-control"), /private.*no-store/);
      return { response, body: await response.json() };
    },
    database() {
      return createServerClient(url, key, {
        cookies: {
          getAll: () => [...jar].map(([name, value]) => ({ name, value })),
          setAll: (cookies) => cookies.forEach(({ name, value }) => jar.set(name, value)),
        },
      });
    },
  };
}

try {
  const a = browser();
  const b = browser();
  assert.equal((await a.request("/api/identity")).response.status, 401);
  const rejected = await fetch(new URL("/api/auth/anonymous", origin), {
    method: "POST", headers: { Origin: "https://unrelated.example" },
  });
  assert.equal(rejected.status, 403);

  const first = await a.request("/api/auth/anonymous", "POST");
  assert.equal(first.response.status, 201, JSON.stringify(first.body));
  assert.equal(first.body.space.status, "ready", "Apply migration before running this check");
  assert(a.jar.size > 0, "Session cookies must be persisted");
  const aId = first.body.user.id;
  assert.equal((await a.request("/api/identity")).body.user.id, aId, "Reload must restore identity");
  const again = await a.request("/api/auth/anonymous", "POST");
  assert.equal(again.response.status, 200);
  assert.equal(again.body.user.id, aId, "Repeated bootstrap must reuse identity");
  assert.equal(again.body.space.createdAt, first.body.space.createdAt, "Initialization must be idempotent");

  const second = await b.request("/api/auth/anonymous", "POST");
  assert.equal(second.response.status, 201, JSON.stringify(second.body));
  assert.equal(second.body.space.status, "ready");
  const bId = second.body.user.id;
  assert.notEqual(aId, bId, "Separate cookie jars must have separate identities");
  assert.equal((await b.request("/api/identity")).body.user.id, bId);
  assert.equal((await a.request(`/api/identity?owner_id=${bId}`)).body.user.id, aId, "Client-supplied owner must be ignored");

  for (const [actor, own, other] of [[a, aId, bId], [b, bId, aId]]) {
    const database = actor.database();
    const mine = await database.from("user_memory_state").select("owner_id").eq("owner_id", own);
    assert.equal(mine.error, null);
    assert.equal(mine.data.length, 1);
    const theirs = await database.from("user_memory_state").select("owner_id").eq("owner_id", other);
    assert.equal(theirs.error, null);
    assert.equal(theirs.data.length, 0, "RLS must hide the other owner's existing row");
    const write = await database.from("user_memory_state").update({ version: 999 }).eq("owner_id", own);
    assert(write.error, "Direct writes to system-maintained memory must be denied");
  }

  console.log("PASS: server identity, cookie recovery, repeated initialization, two-user isolation, forged owner and direct-write rejection.");
  console.log("Created two anonymous test identities and their empty private memory spaces. No tokens were printed.");
} catch (error) {
  console.error("FAIL:", error instanceof Error ? error.message : "Identity check failed");
  process.exitCode = 1;
}
