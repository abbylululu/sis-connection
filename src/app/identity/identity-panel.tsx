"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import styles from "./identity.module.css";

type Identity = { id: string; isAnonymous: boolean; createdAt: string };
type Space = {
  status: "ready" | "needs_initialization" | "needs_migration" | "unavailable";
  memoryVersion: number | null;
  createdAt: string | null;
};
type IdentityState = { user: Identity; space: Space };

const spaceMessages: Record<Space["status"], string> = {
  ready: "你的私人空间已准备好。之后的访谈和记忆会归属于这个身份。",
  needs_initialization: "身份已保存，点击继续，为你准备私人空间。",
  needs_migration: "身份已保存，私人空间的数据结构还需要完成配置。",
  unavailable: "身份已保存，暂时无法读取私人空间，请稍后重试。",
};

async function fetchIdentity(signal?: AbortSignal): Promise<IdentityState | null> {
  const response = await fetch("/api/identity", { cache: "no-store", signal });
  const body = await response.json();
  if (response.status === 401) return null;
  if (!response.ok) throw new Error(body.error?.message ?? "暂时无法确认身份。");
  return body;
}

function requestErrorMessage(error: unknown) {
  if (error instanceof Error && error.name === "TimeoutError") {
    return "连接身份服务超时，请稍后重试。";
  }
  if (error instanceof TypeError) {
    return "暂时无法连接本站服务，请刷新页面后重试。";
  }
  return error instanceof Error ? error.message : "暂时无法确认身份，请重试。";
}

export function IdentityPanel() {
  const [identity, setIdentity] = useState<IdentityState | null>(null);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState("正在确认你的身份…");
  const [failed, setFailed] = useState(false);
  const submitting = useRef(false);

  function showIdentity(state: IdentityState | null) {
    setIdentity(state);
    setMessage(state ? "已从服务器恢复你的身份。" : "为自己建立一个身份，下次回来时可以继续之前的访谈。");
  }

  useEffect(() => {
    const controller = new AbortController();
    fetchIdentity(AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]))
      .then((state) => { if (!controller.signal.aborted) showIdentity(state); })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setFailed(true);
        setMessage(requestErrorMessage(error));
      })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, []);

  async function refresh() {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setFailed(false);
    try {
      showIdentity(await fetchIdentity(AbortSignal.timeout(20000)));
    } catch (error) {
      setFailed(true);
      setMessage(requestErrorMessage(error));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  async function establishIdentity() {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setFailed(false);
    setMessage("正在准备你的身份与私人空间…");
    try {
      const response = await fetch("/api/auth/anonymous", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(20000),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message ?? "暂时无法建立身份。");
      setIdentity(body);
      setMessage(body.restored ? "已恢复原有身份。" : "身份已建立，并保存在当前浏览器中。");
    } catch (error) {
      setFailed(true);
      setMessage(requestErrorMessage(error));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  const ready = identity?.space.status === "ready";

  return (
    <main className={styles.main}>
      <nav className={styles.nav} aria-label="页面导航">
        <Link href="/">← 发现小伙伴</Link>
        <span>我的私人空间</span>
      </nav>
      <header className={styles.header}>
        <span className={styles.eyebrow}>每一次相遇，都从了解开始</span>
        <h1>先为自己留一个位置。</h1>
        <p>保存你的身份，让每次访谈都能接着上次继续。<br />关于你的理解，也会在一次次对话中慢慢积累。</p>
      </header>

      <section className={styles.card} aria-busy={busy}>
        <div className={styles.cardTitle}>
          <h2>我的身份</h2>
          <span className={styles.badge}>{identity ? "已保存" : "待建立"}</span>
        </div>
        <p className={failed ? styles.error : styles.status} role="status" aria-live="polite">{message}</p>
        {identity && (
          <dl className={styles.details}>
            <div><dt>身份编号</dt><dd className={styles.identifier}>{identity.user.id}</dd></div>
            <div><dt>身份类型</dt><dd>{identity.user.isAnonymous ? "匿名身份" : "已登录身份"}</dd></div>
            <div><dt>建立时间</dt><dd>{new Date(identity.user.createdAt).toLocaleString("zh-CN")}</dd></div>
          </dl>
        )}
        <div className={styles.actions}>
          {(!identity || !ready) && (
            <button onClick={establishIdentity} disabled={busy} type="button">
              {busy ? "请稍候…" : identity ? "继续准备私人空间" : "建立我的身份 →"}
            </button>
          )}
          <button className={styles.secondary} onClick={refresh} disabled={busy} type="button">
            {busy ? "正在检查…" : "重新检查身份"}
          </button>
        </div>
        <p className={styles.hint}>匿名身份保存在当前浏览器中。清除浏览器数据、退出匿名身份或换设备后，将无法找回这个身份。</p>
      </section>

      {identity && (
        <section className={styles.card}>
          <div className={styles.cardTitle}>
            <h2>我的私人空间</h2>
            <span className={ready ? styles.badge : styles.pending}>{ready ? "已准备好" : "待准备"}</span>
          </div>
          <p className={styles.description}>{spaceMessages[identity.space.status]}</p>
          {ready && (
            <dl className={styles.details}>
              <div><dt>记忆版本</dt><dd>{identity.space.memoryVersion === 0 ? "尚未开始积累" : `第 ${identity.space.memoryVersion} 版`}</dd></div>
              <div><dt>归属身份</dt><dd className={styles.identifier}>{identity.user.id}</dd></div>
            </dl>
          )}
          {ready && <p className={styles.description} style={{ marginTop: 20 }}><Link href="/interviews">和小知聊聊我 →</Link></p>}
        </section>
      )}

      <details className={styles.guide}>
        <summary>我的故事会被别人看到吗？</summary>
        <p>这里的访谈只属于你。只有你主动选择回答，并逐条确认分享范围后，才会用于好奇名片的本机预览。</p>
      </details>
      <footer className={styles.footer}>下一步：创建并保存你的第一场访谈。</footer>
    </main>
  );
}
