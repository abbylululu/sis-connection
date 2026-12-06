"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useCloud } from "./demo-store";
import type { RecommendationResponse } from "@/lib/recommendations";

class RecommendationError extends Error {
  constructor(public code: string, message: string) { super(message); }
}
async function api<T>(url: string, body: unknown, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store", signal: AbortSignal.any([signal, AbortSignal.timeout(70000)]) });
  const result = await response.json();
  if (!response.ok) throw new RecommendationError(result.error?.code || "REQUEST_FAILED", result.error?.message || "这次推荐没有完成，请重试。");
  return result as T;
}

// The owner key remounts state if identity changes; a previous person's results
// and preference revision cannot accidentally be used for the new identity.
export function Recommendations() {
  const cloud = useCloud();
  return <section className="cq-connected" aria-labelledby="recommendations-heading">
    <p className="cq-eyebrow">LET CURIOSITY FIND A FRIEND</p>
    <h2 id="recommendations-heading">让小知，帮你找聊得来的人。</h2>
    <p className="cq-sub">从双方公开的兴趣、话题和相处偏好出发，每次认识最多 20 位真实小伙伴。你的私密内容和手记不会用于这次推荐。</p>
    {cloud.ownerId ? <MatchedPeople key={`${cloud.ownerId}:${cloud.revision}`} ownerId={cloud.ownerId} profileReady={cloud.phase === "ready"} /> : <div className="cq-note">先启用页面顶部的云端保存，并发布一点好奇画像，小知就能开始找朋友。<div className="cq-actions"><Link className="cq-button" href="/express">完善好奇画像</Link><Link className="cq-button cq-quiet" href="/identity">查看我的身份</Link></div></div>}
  </section>;
}

function MatchedPeople({ ownerId, profileReady }: { ownerId: string; profileReady: boolean }) {
  const [result, setResult] = useState<RecommendationResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [errorCode, setErrorCode] = useState("");
  const [notice, setNotice] = useState("");
  const controller = useRef<AbortController | null>(null);
  const inFlight = useRef(false);
  useEffect(() => () => controller.current?.abort(), []);

  async function refresh(candidateId?: string) {
    if (inFlight.current || !profileReady) return;
    inFlight.current = true;
    controller.current?.abort();
    const current = new AbortController(); controller.current = current;
    setBusy(true); setError(""); setErrorCode(""); setNotice("");
    let excluded = false;
    try {
      if (candidateId && result) {
        const preferences = await api<{ ownerId: string; revision: number; excludedIds: string[] }>("/api/recommendations/preferences", { expectedOwnerId: ownerId, expectedRevision: result.preferencesRevision, candidateId, mutationId: crypto.randomUUID() }, current.signal);
        if (preferences.ownerId !== ownerId) throw new RecommendationError("IDENTITY_CHANGED", "登录身份已变化，请刷新页面。");
        excluded = true;
        setResult((previous) => previous ? { ...previous, preferencesRevision: preferences.revision, excludedCount: preferences.excludedIds.length, items: previous.items.filter((item) => item.person.id !== candidateId) } : previous);
        setNotice("已保存你的选择，小知正在寻找其他小伙伴…");
      }
      const next = await api<RecommendationResponse>("/api/recommendations", { expectedOwnerId: ownerId }, current.signal);
      if (next.ownerId !== ownerId) throw new RecommendationError("IDENTITY_CHANGED", "登录身份已变化，请刷新页面。");
      if (!current.signal.aborted) { setResult(next); setNotice(excluded ? "已保存“不感兴趣”，并更新本次推荐。" : ""); }
    } catch (cause) {
      if (!current.signal.aborted) {
        setError(cause instanceof RecommendationError ? cause.message : "网络暂时没有回应，请重试。");
        setErrorCode(cause instanceof RecommendationError ? cause.code : "NETWORK_ERROR");
        if (excluded) setNotice("“不感兴趣”已经保存，这位小伙伴不会再次加入推荐。补充推荐暂未完成，可以稍后重试。");
      }
    } finally {
      inFlight.current = false;
      if (!current.signal.aborted) setBusy(false);
    }
  }
  return <>
    <div className="cq-actions"><button type="button" className="cq-button cq-primary" disabled={busy || !profileReady} onClick={() => void refresh()}>{busy ? "小知正在找朋友…" : result ? "让小知重新推荐" : "让小知帮我找朋友"}</button><Link className="cq-button cq-quiet" href="/express">补充我的画像</Link></div>
    {!profileReady && <p className="cq-sub cq-gap">请等待顶部显示“已保存到云端”，再让小知开始推荐。</p>}
    {busy && <p className="cq-note" role="status">正在阅读公开画像，寻找能聊起来的话题，可能需要几十秒。</p>}
    {notice && <p className="cq-note" role="status">{notice}</p>}
    {error && <p className="cq-note warm" role="alert">{error} {errorCode === "PROFILE_REQUIRED" && <Link href="/express">去填写并发布画像 →</Link>}{errorCode === "AUTH_REQUIRED" && <Link href="/identity">查看我的身份 →</Link>}</p>}
    {result && <>
      <p className="cq-sub cq-gap">{result.message}{result.excludedCount > 0 ? ` 已为你记住 ${result.excludedCount} 位不感兴趣的小伙伴。` : ""}</p>
      {result.items.length === 0 && !busy && <div className="cq-empty"><span aria-hidden="true">◌</span><h3>等下一份真实的好奇画像。</h3><p className="cq-sub">有新的小伙伴公开资料后，再请小知看看。</p></div>}
      <div className="cq-people">{result.items.map(({ person, reason, viewerFact, candidateFact }) => <article key={person.id} className="cq-card cq-person">
        <div className="cq-row cq-between"><div className="cq-row"><span className="cq-avatar">{person.initial}</span><div><h3 className="cq-name">{person.name}</h3><span className="cq-sub">真实小伙伴 · 公开画像</span></div></div></div>
        <p className="cq-story">“{person.fragments[0]?.text || candidateFact.text}”</p>
        <div className="cq-row">{person.tags.map((tag, index) => <span key={`${index}-${tag}`} className="cq-chip">{tag}</span>)}</div>
        <div className="cq-match"><strong>小知为什么想介绍你们认识</strong><p>{reason}</p><span className="cq-sub">依据：你的{viewerFact.label} × TA 的{candidateFact.label}</span></div>
        <div className="cq-actions"><Link className="cq-button cq-primary" href={`/people/${person.id}/twin`}>问问 TA 的小知</Link><Link className="cq-button" href={`/people/${person.id}`}>看看好奇画像</Link></div>
        <button type="button" className="cq-button cq-quiet cq-gap" disabled={busy || !profileReady} onClick={() => void refresh(person.id)}>不感兴趣，换一位</button>
      </article>)}</div>
    </>}
  </>;
}
