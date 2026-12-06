"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { MAX_INTERVIEW_TURNS, type InterviewDetail } from "@/lib/interview-schema";
import { interviewMessage, interviewRequest } from "./client-api";
import styles from "./interviews.module.css";

type AnswerRequest = { requestId: string; expectedVersion: number; answer: string };

const followupErrors: Record<string, string> = {
  AI_UNAVAILABLE: "暂时无法生成追问，稍后可以重试。",
  AI_TIMEOUT: "生成追问超时，稍后可以重试。",
  AI_INVALID_OUTPUT: "这次追问未能生成有效内容，可以重试。",
  AI_AUTH_REQUIRED: "DeepSeek 服务配置暂时不可用，请检查服务端 API key 和额度。",
  AI_RATE_LIMITED: "本小时的追问次数已达上限，或模型服务限流。请稍后重试。",
};

export function InterviewPanel({ id }: { id: string }) {
  const [detail, setDetail] = useState<InterviewDetail | null>(null);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [generating, setGenerating] = useState(false);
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

  const running = detail?.session.status === "active" && detail.followup?.status === "running" && !detail.followup.retryable;
  useEffect(() => {
    if (!running) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const data = await interviewRequest<InterviewDetail>(path, undefined, controller.signal);
        if (!controller.signal.aborted) setDetail(data);
      } catch (error) { if (!controller.signal.aborted) setError(interviewMessage(error)); }
      if (!controller.signal.aborted) timer = setTimeout(poll, 3000);
    }
    timer = setTimeout(poll, 3000);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [path, running]);

  async function requestFollowup(saved: InterviewDetail) {
    if (!saved.followup?.retryable) return;
    setGenerating(true);
    try {
      const data = await interviewRequest<InterviewDetail>(`${path}/followup`, { expectedVersion: saved.session.version }, undefined, 55000);
      setDetail(data);
      setNotice(data.followup?.status === "succeeded" ? "回答已保存，新的追问已准备好。" : "回答已保存。你可以稍后继续，或结束本次访谈。");
    } catch (error) { setError(`回答已保存。${interviewMessage(error)}`); }
    finally { setGenerating(false); }
  }

  async function retryFollowup() {
    if (lock.current || !detail) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try { await requestFollowup(detail); }
    finally { lock.current = false; setBusy(false); }
  }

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
      const saved = await interviewRequest<InterviewDetail>(`${path}/answers`, pending.current);
      setDetail(saved);
      setAnswer("");
      pending.current = null;
      setNotice("回答已保存。");
      await requestFollowup(saved);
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
        {detail && !completed && !question && detail.followup && detail.turns.length < MAX_INTERVIEW_TURNS && <section className={styles.card} aria-live="polite"><h2>{generating || running ? "正在顺着你的故事想一想…" : "回答已保存"}</h2><p className={styles.hint}>{detail.followup.status === "failed" ? followupErrors[detail.followup.errorCode ?? ""] ?? followupErrors.AI_UNAVAILABLE : "追问会参考本次访谈最近的问答。你可以留在这里等一会儿，也可以下次回来继续。"}</p>{detail.followup.retryable && <button className={styles.secondary} onClick={retryFollowup} disabled={busy}>{generating ? "正在生成追问…" : detail.followup.status === "pending" ? "继续生成追问" : "重试生成追问"}</button>}{detail.followup.attempts >= 3 && <p className={styles.hint}>这条追问已尝试三次。你仍可结束本次访谈，所有回答都会保留。</p>}</section>}
        {detail && !completed && question && <section className={styles.card}><span className={styles.eyebrow}>问题 {detail.turns.length + 1}</span><h2 className={styles.question}>{question}</h2><form onSubmit={save} className={styles.form}><label htmlFor="answer">写下你的回答</label><textarea id="answer" value={answer} onChange={(event) => setAnswer(event.target.value)} placeholder="可以从一件具体的小事说起…" maxLength={8000} required disabled={busy} rows={6} /><span className={styles.hint}>{answer.length} / 8000 · 保存后可恢复，未保存的文字仅保留在当前页面。</span><button type="submit" disabled={busy || !answer.trim()}>保存回答 →</button></form></section>}
        {detail && !completed && <section className={styles.finish}><p>{detail.turns.length >= MAX_INTERVIEW_TURNS ? "这场对话已聊了十二轮。感谢你留下这些故事，可以结束本次访谈了。" : "聊到这里也可以。保存至少一条回答后，就能结束本次访谈。"}</p>{answer.trim() && <p>还有未保存的文字，请先保存或清空，再结束访谈。</p>}<button className={styles.secondary} onClick={complete} disabled={busy || !detail.turns.length || Boolean(answer.trim())}>结束本次访谈</button></section>}
        {completed && <div className={styles.finish}><Link href="/interviews">回到列表，开始另一场访谈 →</Link></div>}
      </div>
    </main>
  );
}
