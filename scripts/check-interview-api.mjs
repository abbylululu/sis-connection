// Negative API boundary checks only; does not create accounts or business rows.
import assert from "node:assert/strict";

const origin = process.env.INTERVIEW_TEST_ORIGIN ?? "http://127.0.0.1:3001";
const id = "00000000-0000-4000-8000-000000000001";
async function check(path, status, body, source = origin) {
  const response = await fetch(new URL(path, origin), {
    method: body === undefined ? "GET" : "POST",
    headers: { Origin: source, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  assert.equal(response.status, status, `${path}: ${await response.text()}`);
  assert.match(response.headers.get("cache-control"), /private.*no-store/);
}

await check("/api/interviews", 401);
await check(`/api/interviews/${id}`, 401);
await check("/api/interviews", 401, { requestId: id, title: "Unsigned" });
await check(`/api/interviews/${id}/answers`, 401, { requestId: id, expectedVersion: 0, answer: "Unsigned" });
await check(`/api/interviews/${id}/complete`, 401, { expectedVersion: 0 });
await check(`/api/interviews/${id}/followup`, 401, { expectedVersion: 0 });
await check("/api/interviews", 403, { requestId: id, title: "Cross-origin" }, "https://unrelated.example");
await check(`/api/interviews/${id}/answers`, 403, { requestId: id, expectedVersion: 0, answer: "Cross-origin" }, "https://unrelated.example");
await check(`/api/interviews/${id}/complete`, 403, { expectedVersion: 0 }, "https://unrelated.example");
await check(`/api/interviews/${id}/followup`, 403, { expectedVersion: 0 }, "https://unrelated.example");
await check(`/api/interviews/${id}/followup`, 400, { expectedVersion: 0, owner_id: id, question: "Forged" });
await check("/api/interviews", 400, { requestId: id, title: "Forged", owner_id: id });
await check(`/api/interviews/${id}/answers`, 400, { requestId: id, expectedVersion: -1, answer: "Invalid" });
await check(`/api/interviews/${id}/answers`, 400, { requestId: id, expectedVersion: 0, answer: " ", question: "Forged question" });
await check("/api/interviews/invalid-id", 400);
console.log("PASS: unsigned access, cross-origin writes, forged fields and invalid inputs rejected. No accounts or business rows created.");
