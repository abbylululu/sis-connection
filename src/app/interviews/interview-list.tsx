"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { InterviewDetail, InterviewSession } from "@/lib/interview-schema";
import { interviewMessage, interviewRequest } from "./client-api";
import styles from "./interviews.module.css";

export function InterviewList() {
  const router = useRouter();
  const [sessions, setSessions] = useState<InterviewSession[]>([]);
  const [title, setTitle] = useState("");
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const pending = useRef<{ requestId: string; title: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    interviewRequest<{ sessions: InterviewSession[] }>("/api/interviews", undefined, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setSessions(data.sessions); })
      .catch((error) => { if (!controller.signal.aborted) setError(interviewMessage(error)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  async function refresh() {
    if (lock.current) return;
    lock.current = true;
    setLoading(true);
    setError("");
    try {
      const data = await interviewRequest<{ sessions: InterviewSession[] }>("/api/interviews");
      setSessions(data.sessions);
    } catch (error) { setError(interviewMessage(error)); }
    finally { lock.current = false; setLoading(false); }
  }

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current || !title.trim()) return;
    lock.current = true;
    setCreating(true);
    setError("");
    const value = title.trim();
    if (!pending.current || pending.current.title !== value) pending.current = { requestId: crypto.randomUUID(), title: value };
    try {
      const data = await interviewRequest<InterviewDetail>("/api/interviews", pending.current);
      pending.current = null;
      router.push(`/interviews/${data.session.id}`);
    } catch (error) { setError(interviewMessage(error)); }
    finally { lock.current = false; setCreating(false); }
  }

  return (
    <main className={styles.main}>
      <nav className={styles.nav} aria-label="页面导航"><Link href="/">SIS CONNECTION</Link><Link href="/identity">我的身份 ↗</Link></nav>
      <header className={styles.header}><span className={styles.eyebrow}>留下一段关于自己的故事</span><h1>每次聊一点，慢慢了解你。</h1><p>从一段具体的经历开始，让追问随着你的回答展开。<br />每次保存的回答都会留在这里，下次回来可以继续。</p></header>
      {error && <p className={styles.error} role="alert">{error} <Link href="/identity">检查我的身份</Link></p>}
      <section className={styles.card}>
        <h2>开始一场新访谈</h2>
        <form onSubmit={create} className={styles.form}>
          <label htmlFor="interview-title">给这次对话起个名字</label>
          <input id="interview-title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="例如：最近的我" maxLength={120} required disabled={creating} />
          <button type="submit" disabled={loading || creating || !title.trim()}>{creating ? "正在准备…" : "开始访谈 →"}</button>
        </form>
      </section>
      <section className={styles.card} aria-busy={loading}>
        <div className={styles.sectionTitle}><h2>我的访谈</h2><button className={styles.secondary} onClick={refresh} disabled={loading || creating}>{loading ? "正在读取…" : "重新读取"}</button></div>
        <p className={styles.hint}>最近 50 场，按最后保存时间排列。</p>
        {!loading && !error && !sessions.length && <p className={styles.empty}>还没有访谈。为今天的自己，留下一段故事吧。</p>}
        <ul className={styles.sessions}>{sessions.map((session) => (
          <li key={session.id}><Link href={`/interviews/${session.id}`}><div><strong>{session.title}</strong><span>{new Date(session.updated_at).toLocaleString("zh-CN")}</span></div><span className={session.status === "completed" ? styles.badge : styles.active}>{session.status === "completed" ? "已结束 · 查看" : "继续访谈 →"}</span></Link></li>
        ))}</ul>
      </section>
      <footer className={styles.footer}>每场访谈单独保存，只有当前身份可以访问。</footer>
    </main>
  );
}
