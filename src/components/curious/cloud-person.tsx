"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { type Person } from "@/lib/curious-demo";
import { PortraitSummary, PublicJournal } from "./portrait-ui";
import { enableCloud, useCloud, useDemo } from "./demo-store";
import type { TwinCitation } from "@/lib/twin-model";

type Turn = { question: string; text: string; source: string; revision: number; mode: "model" | "boundary"; citations: TwinCitation[] };
export function CloudPersonPage({ id, action = "profile" }: { id: string; action?: "profile" | "journal" | "twin" }) {
  const cloud = useCloud();
  const demo = useDemo();
  const [person, setPerson] = useState<Person | null>(null);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [retryQuestion, setRetryQuestion] = useState("");
  const [notice, setNotice] = useState("");
  const [question, setQuestion] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const revision = useRef<number | null>(null);
  const controller = useRef<AbortController | null>(null);
  const name = id === "self" ? demo.nickname : person?.name;
  useEffect(() => {
    if (id === "self") return;
    let active = true;
    const abort = new AbortController();
    async function read() {
      try {
        const response = await fetch(`/api/people/${id}`, { cache: "no-store", signal: abort.signal });
        const result = await response.json();
        if (!active) return;
        if (!response.ok) { setPerson(null); setTurns([]); controller.current?.abort(); throw new Error(result.error?.message || "暂时无法读取名片。"); }
        if (revision.current !== null && result.revision < revision.current) return;
        if (revision.current !== null && revision.current !== result.revision) { setTurns([]); setNotice("本人更新了分享范围，请重新提问。"); controller.current?.abort(); }
        revision.current = result.revision;
        setPerson(result.person); setLoadError("");
      } catch (err) { if (active && !abort.signal.aborted) setLoadError(err instanceof Error ? err.message : "读取失败，请稍后重试。"); }
    }
    void read();
    const interval = setInterval(() => { if (document.visibilityState === "visible") void read(); }, 15000);
    window.addEventListener("focus", read);
    return () => { active = false; abort.abort(); clearInterval(interval); window.removeEventListener("focus", read); controller.current?.abort(); };
  }, [id]);
  useEffect(() => { if (id === "self") { controller.current?.abort(); } }, [id, cloud.revision]);
  const visibleTurns = id === "self" ? turns.filter((turn) => turn.revision === cloud.revision && cloud.phase === "ready") : turns;
  async function ask(value: string) {
    if (busy || !value.trim()) return;
    setBusy(true); setError(""); setNotice(""); setRetryQuestion(value.trim());
    const abort = new AbortController(); controller.current = abort;
    try {
      const response = await fetch(`/api/people/${id}/twin`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: value.trim(), history: visibleTurns.slice(-4).map((turn) => turn.question) }), signal: AbortSignal.any([abort.signal, AbortSignal.timeout(65000)]) });
      const result = await response.json();
      if (!response.ok) { if (response.status === 409 || response.status === 404) setTurns([]); throw new Error(result.error?.message || "这次回答未完成，请重试。"); }
      if (abort.signal.aborted) return;
      // Every answer has the database revision used for its current permissions.
      setTurns((previous) => [...previous.filter((turn) => turn.revision === result.revision), { question: value.trim(), text: result.text, source: result.source, revision: result.revision, mode: result.mode, citations: result.citations ?? [] }].slice(-12));
      revision.current = result.revision; setQuestion(""); setRetryQuestion("");
    } catch (err) { if (!abort.signal.aborted) setError(err instanceof Error ? err.message : "暂时无法回答。"); }
    finally { setBusy(false); }
  }
  const blocked = busy || !cloud.ownerId || (id === "self" ? cloud.phase !== "ready" : !person);
  return <main className="cq-content cq-narrow"><Link className="cq-text-link" href={id === "self" ? "/express" : "/"}>← {id === "self" ? "我的好奇画像" : "发现小伙伴"}</Link>
    <p className="cq-eyebrow cq-gap">A LITTLE CURIOSITY</p><h1>{name ? `${name}的${action === "twin" ? "小知" : action === "journal" ? "好奇手记" : "好奇画像"}` : "正在打开好奇名片…"}</h1>
    {action === "twin" && <><p className="cq-sub">小知 · {id === "self" ? "我的" : "TA 的"} AI 分身。由大模型根据本人授权的资料回答，并展示可核对的来源。</p><div className="cq-note">发送问题后，模型会读取 TA 当前授权的资料及你最近的几个问题。没有依据的内容和具体邀约，留给本人决定。</div>
      {!cloud.ownerId && cloud.phase === "local" && <button className="cq-button cq-primary" onClick={() => void enableCloud()}>建立我的身份，开始聊聊</button>}
      {id === "self" && <Link className="cq-button" href="/interviews">和小知聊聊我，补充画像 ↗</Link>}
      <div className="cq-chat-log" aria-live="polite">{visibleTurns.map((turn, i) => <div key={i}><div className="cq-bubble user"><p>{turn.question}</p></div><div className="cq-bubble"><p className="cq-preserve">{turn.text}</p><div className="cq-source">{turn.mode === "model" ? "小知 · 模型回答" : "小知 · 分享边界"} · {turn.source}</div>{turn.citations.length > 0 && <details className="cq-gap"><summary>看看本人分享的原话</summary>{turn.citations.map((citation) => <blockquote key={citation.id}><p className="cq-sub">{citation.label}</p><p className="cq-preserve">{citation.quote}</p></blockquote>)}</details>}</div></div>)}</div>
      <div className="cq-prompts">{["TA 想分享什么兴趣？", "TA 最近有什么想法？", "和新朋友相处的节奏？"].map((value) => <button className="cq-button" key={value} disabled={blocked} onClick={() => void ask(value)}>{value}</button>)}</div>
      <form className="cq-compose" onSubmit={(event) => { event.preventDefault(); void ask(question); }}><label htmlFor="cloud-twin-question">对 TA 有什么好奇？</label><input id="cloud-twin-question" value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={240} /><button className="cq-button cq-primary" disabled={blocked || !question.trim()}>{busy ? "小知在想…" : "发送"}</button></form></>}
    {action === "profile" && person && <>{person.portrait && <PortraitSummary portrait={person.portrait} />}{person.fragments.filter((entry) => !entry.id.startsWith("portrait-") && !entry.id.startsWith("interest-")).map((entry) => <section className="cq-card" key={entry.id}><h3>{entry.label}</h3><p className="cq-preserve">{entry.text}</p></section>)}<Link className="cq-button cq-primary" href={`/people/${id}/twin`}>问问 TA 的小知</Link><PublicJournal entries={person.journal ?? []} ownerId={id} compact /></>}
    {action === "journal" && person && <PublicJournal entries={person.journal ?? []} ownerId={id} />}
    {notice && <p role="status" className="cq-note">{notice}</p>}{loadError && <p role="alert" className="cq-note warm">{loadError}</p>}{error && <div role="alert" className="cq-note warm"><p>{error}</p>{retryQuestion && <button className="cq-button" disabled={blocked} onClick={() => void ask(retryQuestion)}>重试这句话</button>}</div>}
  </main>;
}
