"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { localFollowup, type FollowupInput } from "@/lib/portrait";
import { updateDemo, useDemo } from "./demo-store";

type Followup = ReturnType<typeof localFollowup> & { source: string; mode: "local" | "model" };
export function FollowupBox({ dimension, text }: { dimension: FollowupInput["dimension"]; text: string }) {
  const selectedText = text.trim().slice(0, 1200);
  const demo = useDemo();
  const [result, setResult] = useState<Followup | null>(null);
  const [consentedText, setConsentedText] = useState<string | null>(null);
  const consent = consentedText === selectedText;
  const [answer, setAnswer] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const controller = useRef<AbortController | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  useEffect(() => () => controller.current?.abort(), [selectedText]);
  const active = result?.source === selectedText ? result : null;
  async function askModel() {
    if (!consent || pending === selectedText) return;
    controller.current?.abort();
    const request = new AbortController(); controller.current = request;
    setPending(selectedText); setNotice("");
    try {
      const response = await fetch("/api/profile-followup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dimension, text: selectedText, useModel: true }), signal: AbortSignal.any([request.signal, AbortSignal.timeout(25000)]) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error?.message ?? "这次追问没有完成。");
      if (!request.signal.aborted) { setResult({ question: data.question, options: data.options, mode: "model", source: selectedText }); setAnswer(""); setSaved(null); }
    } catch (error) { if (!request.signal.aborted) setNotice(error instanceof Error && error.name !== "TimeoutError" ? error.message : "追问超时，可以稍后重试或使用本地追问。"); }
    finally { if (controller.current === request) setPending(null); }
  }
  function saveAnswer() {
    if (!active || !answer.trim() || demo.fragments.length >= 100) return;
    const signature = `${active.question}\n${answer.trim()}`;
    if (saved === signature) return;
    const persisted = updateDemo((data) => ({ ...data, published: false, fragments: [...data.fragments, { id: crypto.randomUUID(), label: `追问：${active.question}`.slice(0, 200), text: answer.trim(), scope: "private" }] }));
    setSaved(signature);
    setNotice(persisted ? "回答已加入私人草稿。到画像确认页决定是否展示或供分身使用。" : "浏览器暂时无法长期保存，这条草稿仅保留在当前页面会话中。");
  }
  if (selectedText.length < 12) return null;
  return <section className="cq-followup"><p className="cq-eyebrow">这个细节，值得再聊一点</p><p className="cq-sub">只围绕下面这段继续提问，不自动给你贴标签。</p><blockquote>{selectedText}</blockquote><div className="cq-actions"><button type="button" className="cq-button" onClick={() => { controller.current?.abort(); setResult({ ...localFollowup({ dimension, text: selectedText }), source: selectedText, mode: "local" }); setAnswer(""); setNotice(""); setSaved(null); }}>本地追问</button><button type="button" className="cq-button cq-primary" onClick={askModel} disabled={!consent || pending === selectedText}>{pending === selectedText ? "正在想一个好问题…" : "用 AI 深挖这一段"}</button></div><label className="cq-check"><input type="checkbox" checked={consent} onChange={(event) => setConsentedText(event.target.checked ? selectedText : null)} />允许将上方这一段发送给模型生成追问。不会发送我的其他画像、手记或聊天。</label>{active && <div className="cq-intro"><span className="cq-sub">{active.mode === "model" ? "AI 追问" : "本地追问 · 未调用模型"}</span><h3>{active.question}</h3><div className="cq-prompts">{active.options.map((option) => <button key={option} type="button" className="cq-button" onClick={() => { setAnswer(option); setSaved(null); }}>{option}</button>)}</div><label className="cq-field">也可以自己回答<textarea value={answer} onChange={(event) => { setAnswer(event.target.value); setSaved(null); }} maxLength={1200} placeholder="说说那个具体的瞬间…" /></label><div className="cq-actions"><button type="button" className="cq-button cq-primary" disabled={!answer.trim() || demo.fragments.length >= 100 || saved === `${active.question}\n${answer.trim()}`} onClick={saveAnswer}>存为私人草稿</button></div></div>}{notice && <p role="status" className="cq-note">{notice} {notice.includes("身份") && <Link href="/identity">建立我的身份 →</Link>}</p>}</section>;
}
