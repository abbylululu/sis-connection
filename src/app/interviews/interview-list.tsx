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
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const pending = useRef<{ requestId: string } | null>(null);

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

  async function create() {
    if (lock.current) return;
    lock.current = true;
    setCreating(true);
    setError("");
    if (!pending.current) pending.current = { requestId: crypto.randomUUID() };
    try {
      const data = await interviewRequest<InterviewDetail>("/api/interviews", pending.current);
      pending.current = null;
      router.push(`/interviews/${data.session.id}`);
    } catch (error) { setError(interviewMessage(error)); }
    finally { lock.current = false; setCreating(false); }
  }

  return (
    <main className={styles.main}>
      <nav className={styles.nav} aria-label="页面导航"><Link href="/people/self/twin">← 我的小知</Link><Link href="/identity">我的身份 ↗</Link></nav>
      <header className={styles.header}><span className={styles.eyebrow}>小知 · 我的 AI 分身</span><h1>聊聊我</h1><p>选几个答案，让小知多认识你一点。<br />每次聊三个小问题，顺着你的关键词，补充兴趣、活动与相处方式。</p></header>
      {error && <p className={styles.error} role="alert">{error} <Link href="/identity">检查我的身份</Link></p>}
      <section className={styles.card}>
        <h2>今天，补充一点什么？</h2>
        <p className={styles.hint}>大多数问题点选就好，也可以补充一句短话。先保存在私人空间，再由你选择加入画像与小知。</p>
        <div className={styles.form}><button type="button" onClick={create} disabled={loading || creating}>{creating ? "正在准备…" : "和小知聊几句 →"}</button></div>
      </section>
      <section className={styles.card} aria-busy={loading}>
        <div className={styles.sectionTitle}><h2>我们聊过的</h2><button className={styles.secondary} onClick={refresh} disabled={loading || creating}>{loading ? "正在读取…" : "重新读取"}</button></div>
        <p className={styles.hint}>最近 50 次聊天，按最后保存时间排列。</p>
        {!loading && !error && !sessions.length && <p className={styles.empty}>还没有聊过。从一个轻松的选择开始吧。</p>}
        <ul className={styles.sessions}>{sessions.map((session) => (
          <li key={session.id}><Link href={`/interviews/${session.id}`}><div><strong>{session.title}</strong><span>{new Date(session.updated_at).toLocaleString("zh-CN")}</span></div><span className={session.status === "completed" ? styles.badge : styles.active}>{session.status === "completed" ? "已聊完 · 回看" : "接着聊 →"}</span></Link></li>
        ))}</ul>
      </section>
      <footer className={styles.footer}>每次聊天单独保存，只有当前身份可以访问。自填一句话并允许后，小知会用 AI 根据关键词接着问。</footer>
    </main>
  );
}
