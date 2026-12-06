"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { InterviewDetail } from "@/lib/interview-schema";
import { interviewMessage, interviewRequest } from "./client-api";
import styles from "./interviews.module.css";

type AnswerRequest = { requestId: string; expectedVersion: number; answer: string };

export function InterviewPanel({ id }: { id: string }) {
  const [detail, setDetail] = useState<InterviewDetail | null>(null);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const lock = useRef(false);
  const pending = useRef<AnswerRequest | null>(null);
  const path = `/api/interviews/${encodeURIComponent(id)}`;

  useEffect(() => {
    const controller = new AbortController();
    interviewRequest<InterviewDetail>(path, undefined, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setDetail(data); })
      .catch((error) => { if (!controller.signal.aborted) setError(interviewMessage(error)); })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [path]);

  async function refresh() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const data = await interviewRequest<InterviewDetail>(path);
      const alreadySaved = data.turns.some((turn) => turn.client_request_id === pending.current?.requestId);
      if (alreadySaved && answer.trim() === pending.current?.answer) setAnswer("");
      pending.current = null;
      setDetail(data);
      setNotice(alreadySaved ? "上次的回答已成功保存。若还有未提交的文字，请根据当前问题确认后再保存。" : "已重新读取。未提交的文字仍保留，请确认它适合当前问题。关闭或刷新页面会丢失未提交的文字。");
    } catch (error) { setError(interviewMessage(error)); }
    finally { lock.current = false; setBusy(false); }
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current || !detail || !answer.trim()) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    const value = answer.trim();
    if (!pending.current || pending.current.answer !== value) pending.current = { requestId: crypto.randomUUID(), expectedVersion: detail.session.version, answer: value };
    try {
      setDetail(await interviewRequest<InterviewDetail>(`${path}/answers`, pending.current));
      setAnswer("");
      pending.current = null;
      setNotice("回答已保存。");
    } catch (error) { setError(interviewMessage(error)); }
    finally { lock.current = false; setBusy(false); }
  }

  async function complete() {
    if (lock.current || !detail || answer.trim()) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      setDetail(await interviewRequest<InterviewDetail>(`${path}/complete`, { expectedVersion: detail.session.version }));
      setNotice("本次访谈已结束，所有已保存的回答都可以随时回看。");
    } catch (error) { setError(interviewMessage(error)); }
    finally { lock.current = false; setBusy(false); }
  }

  const completed = detail?.session.status === "completed";
  const question = detail ? (detail.turns.length ? detail.turns.at(-1)!.next_question : detail.session.initial_question) : null;

  return (
    <main className={styles.main}>
      <nav className={styles.nav} aria-label="页面导航"><Link href="/interviews">← 我的访谈</Link><Link href="/identity">我的身份 ↗</Link></nav>
      <header className={styles.header}><span className={styles.eyebrow}>{completed ? "一段故事，已经留下" : "不用急，按自己的节奏聊"}</span><h1>{detail?.session.title ?? "正在打开访谈…"}</h1><p>{completed ? "这场访谈已结束，你可以随时回看，也可以开启新的对话。" : "每次点击保存，回答就会留在你的私人空间里。"}</p></header>
      <div className={styles.toolbar}><span className={completed ? styles.badge : styles.active}>{detail ? `${completed ? "已结束" : "进行中"} · 已保存 ${detail.turns.length} 条回答` : "正在读取"}</span><button className={styles.secondary} onClick={refresh} disabled={busy}>{busy ? "请稍候…" : "重新读取"}</button></div>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {notice && <p className={styles.notice} role="status">{notice}</p>}
      <div aria-busy={busy}>
        {detail?.turns.map((turn) => <article key={turn.id} className={styles.card}><span className={styles.eyebrow}>问题 {turn.turn_no}</span><h2 className={styles.question}>{turn.question}</h2><div className={styles.savedAnswer}><span>我的回答</span><p>{turn.answer}</p><time>{new Date(turn.created_at).toLocaleString("zh-CN")}</time></div></article>)}
        {detail && !completed && question && <section className={styles.card}><span className={styles.eyebrow}>问题 {detail.turns.length + 1}</span><h2 className={styles.question}>{question}</h2><form onSubmit={save} className={styles.form}><label htmlFor="answer">写下你的回答</label><textarea id="answer" value={answer} onChange={(event) => setAnswer(event.target.value)} placeholder="可以从一件具体的小事说起…" maxLength={8000} required disabled={busy} rows={6} /><span className={styles.hint}>{answer.length} / 8000 · 保存后可恢复，未保存的文字仅保留在当前页面。</span><button type="submit" disabled={busy || !answer.trim()}>保存回答 →</button></form></section>}
        {detail && !completed && <section className={styles.finish}><p>{question ? "聊到这里也可以。保存至少一条回答后，就能结束本次访谈。" : "三个问题都聊完了，感谢你留下这些故事。"}</p>{answer.trim() && <p>还有未保存的文字，请先保存或清空，再结束访谈。</p>}<button className={styles.secondary} onClick={complete} disabled={busy || !detail.turns.length || Boolean(answer.trim())}>结束本次访谈</button></section>}
        {completed && <div className={styles.finish}><Link href="/interviews">回到列表，开始另一场访谈 →</Link></div>}
      </div>
    </main>
  );
}
