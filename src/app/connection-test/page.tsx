"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { getSupabase, isConfigured, readMessages, type TestMessage } from "@/lib/supabase";
import styles from "./page.module.css";

function errorText(error: unknown) {
  return error instanceof Error ? error.message : "请求失败，请检查网络、连接配置和数据库策略。";
}

export default function Home() {
  const [messages, setMessages] = useState<TestMessage[]>([]);
  const [content, setContent] = useState("");
  const [busy, setBusy] = useState(isConfigured);
  const [status, setStatus] = useState(isConfigured ? "正在连接数据库…" : "等待配置 Supabase");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!isConfigured) return;
    let active = true;
    readMessages().then((data) => {
      if (!active) return;
      setMessages(data);
      setStatus("数据库读取成功");
    }).catch((error) => {
      if (!active) return;
      setFailed(true);
      setStatus(errorText(error));
    }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, []);

  async function refresh() {
    setBusy(true);
    setFailed(false);
    try {
      setMessages(await readMessages());
      setStatus("数据库读取成功，已刷新最新记录");
    } catch (error) {
      setFailed(true);
      setStatus(errorText(error));
    } finally { setBusy(false); }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = content.trim();
    if (!text || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const { error } = await getSupabase().from("test_messages")
        .insert({ content: text }).abortSignal(AbortSignal.timeout(15000));
      if (error) throw new Error(`写入失败：${error.message}`);
      setContent("");
      setStatus("写入成功，正在重新读取…");
      try {
        setMessages(await readMessages());
        setStatus("写入并重新读取成功。刷新页面可验证数据持久化。");
      } catch {
        setFailed(true);
        setStatus("数据已写入，但刷新列表失败。请点击重新读取，不要重复提交。");
      }
    } catch (error) {
      setFailed(true);
      setStatus(errorText(error));
    } finally { setBusy(false); }
  }

  return (
    <main className={styles.main}>
      <header><span className={styles.eyebrow}>SIS CONNECTION · 环境验证</span>
        <h1>连接，从这里开始。</h1>
        <p>写入一条测试消息，验证 Next.js 与 Supabase 的连接。</p>
        <p><Link href="/identity">进入身份与私人空间 →</Link></p>
      </header>
      <section className={styles.card}>
        <div className={styles.sectionTitle}><h2>数据库连接</h2><span className={styles.badge}>{isConfigured ? "已配置" : "待配置"}</span></div>
        <p role="status" aria-live="polite" className={failed ? styles.error : styles.status}>{status}</p>
        {!isConfigured && <p className={styles.hint}>填写根目录 .env.local 中的项目 URL 和 publishable key，执行 supabase/setup.sql，再重启开发服务。</p>}
        <form onSubmit={submit}>
          <label htmlFor="message">测试消息</label>
          <textarea id="message" value={content} onChange={(event) => setContent(event.target.value)} maxLength={200} rows={3} required placeholder="例如：本地连接测试成功" disabled={busy || !isConfigured} />
          <div className={styles.actions}><span>{content.length} / 200</span><button disabled={busy || !isConfigured || !content.trim()} type="submit">{busy ? "处理中…" : "写入数据库 →"}</button></div>
        </form>
      </section>
      <section className={styles.card} aria-busy={busy}>
        <div className={styles.sectionTitle}><h2>最近的测试记录</h2><button className={styles.secondary} onClick={refresh} disabled={busy || !isConfigured}>重新读取</button></div>
        {messages.length ? <ul className={styles.messages}>{messages.map((message) => <li key={message.id}><p>{message.content}</p><time dateTime={message.created_at}>{new Date(message.created_at).toLocaleString("zh-CN")}</time></li>)}</ul> : <p className={styles.hint}>{busy ? "正在读取…" : "暂无记录，写入第一条消息开始验证。"}</p>}
      </section>
      <footer>仅用于连接测试。测试表允许公开读写，请勿填写个人信息或密钥。</footer>
    </main>
  );
}
