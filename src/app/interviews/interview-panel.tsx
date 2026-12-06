"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { InterviewDetail } from "@/lib/interview-schema";
import type { GuidedInput } from "@/lib/guided-chat";
import { interviewMessage, interviewRequest } from "./client-api";
import styles from "./interviews.module.css";

type AnswerRequest = { requestId: string; expectedVersion: number; guided: GuidedInput };

export function InterviewPanel({ id }: { id: string }) {
  const [detail, setDetail] = useState<InterviewDetail | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [modelConsent, setModelConsent] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const lock = useRef(false);
  const pending = useRef<AnswerRequest | null>(null);
  const path = `/api/interviews/${encodeURIComponent(id)}`;

  useEffect(() => {
    const controller = new AbortController();
    interviewRequest<InterviewDetail>(path, undefined, controller.signal)
      .then((data) => { if (!controller.signal.aborted) { setDetail(data); setModelConsent(Boolean(data.turns.at(-1)?.guided?.modelConsent)); } })
      .catch((error) => { if (!controller.signal.aborted) setError(interviewMessage(error)); })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [path]);

  async function refresh() {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError("");
    try {
      const data = await interviewRequest<InterviewDetail>(path);
      const alreadySaved = data.turns.some((turn) => turn.client_request_id === pending.current?.requestId);
      const sameDraft = pending.current?.guided.note === note.trim() && JSON.stringify(pending.current?.guided.selected) === JSON.stringify(selected);
      if (alreadySaved && sameDraft) { setSelected([]); setNote(""); }
      else if (data.prompt?.id !== detail?.prompt?.id) setSelected([]);
      pending.current = null; setDetail(data);
      setNotice(alreadySaved ? "上次的回答已保存，接着聊就好。" : "已读取最新问题。补充文字还在，请确认后再保存。");
    } catch (error) { setError(interviewMessage(error)); }
    finally { lock.current = false; setBusy(false); }
  }

  async function save(skipped = false) {
    const prompt = detail?.prompt;
    if (lock.current || !detail || !prompt || (!skipped && !selected.length && !note.trim())) return;
    lock.current = true; setBusy(true); setError(""); setNotice("");
    const guided: GuidedInput = { promptId: prompt.id, selected: skipped ? [] : selected, note: skipped ? "" : note.trim(), skipped, modelConsent };
    if (!pending.current || JSON.stringify(pending.current.guided) !== JSON.stringify(guided)) pending.current = { requestId: crypto.randomUUID(), expectedVersion: detail.session.version, guided };
    try {
      const result = await interviewRequest<InterviewDetail>(`${path}/answers`, pending.current);
      setDetail(result);
      setSelected([]); setNote(""); pending.current = null;
      const outcome = result.turns.at(-1)?.guided?.modelOutcome;
      setNotice(skipped ? "这题先跳过，小知不会替你猜。" : outcome === "model" ? "回答已保存，小知根据你的话生成了下一问。" : outcome === "fallback" ? "回答已保存，但这次 AI 追问没有完成。下面先用关键词提示接着聊。" : "回答已保存到私人空间。");
    } catch (error) { setError(interviewMessage(error)); }
    finally { lock.current = false; setBusy(false); }
  }

  async function complete() {
    if (lock.current || !detail || selected.length || note.trim()) return;
    lock.current = true; setBusy(true); setError(""); setNotice("");
    try {
      setDetail(await interviewRequest<InterviewDetail>(`${path}/complete`, { expectedVersion: detail.session.version }));
      setNotice("今天先聊到这儿。可以选出想加入画像与小知的回答。");
    } catch (error) { setError(interviewMessage(error)); }
    finally { lock.current = false; setBusy(false); }
  }

  const completed = detail?.session.status === "completed";
  const prompt = detail?.prompt;
  const hasDraft = Boolean(selected.length || note.trim());
  return <main className={styles.main}>
    <nav className={styles.nav} aria-label="页面导航"><Link href="/interviews">← 聊聊我</Link><Link href="/people/self/twin">我的小知 ↗</Link></nav>
    <header className={styles.header}><span className={styles.eyebrow}>小知 · 我的 AI 分身</span><h1>{completed ? "又认识你多一点。" : "今天，聊聊我。"}</h1><p>{completed ? "回答已经保存。你可以回看，也可以挑选愿意加入画像的部分。" : "选一个答案，或补充一句话。顺着你的关键词，把画像补充得具体一点。"}</p></header>
    <div className={styles.toolbar}><span className={completed ? styles.badge : styles.active}>{detail ? `${completed ? "已聊完" : "进行中"} · ${detail.turns.length} / 3` : "正在读取"}</span><button className={styles.secondary} onClick={refresh} disabled={busy}>{busy ? "请稍候…" : "重新读取"}</button></div>
    {error && <p className={styles.error} role="alert">{error} <Link href="/identity">查看我的身份</Link></p>}
    {notice && <p className={styles.notice} role="status">{notice}</p>}
    <div aria-busy={busy}>
      {detail?.turns.map((turn) => <article key={turn.id} className={styles.card}><span className={styles.eyebrow}>刚刚聊到的 · {turn.turn_no}</span><h2 className={styles.question}>{turn.question}</h2><div className={styles.savedAnswer}><span>我的回答</span><p>{turn.answer}</p><time>{new Date(turn.created_at).toLocaleString("zh-CN")}</time></div></article>)}
      {detail && !completed && prompt && <section className={styles.card}>
        <span className={styles.eyebrow}>补充画像 · {prompt.label} · {prompt.source === "model" ? "AI 关键词追问" : "选择引导"}</span>
        <h2 className={styles.question}>{prompt.question}</h2><p className={styles.hint}>{prompt.hint}</p>
        <form className={styles.form} onSubmit={(event) => { event.preventDefault(); void save(); }}>
          <div className={styles.choices} aria-label={`${prompt.label}选项`}>{prompt.options.map((option) => <button type="button" key={option} disabled={busy} aria-pressed={selected.includes(option)} onClick={() => setSelected((values) => values.includes(option) ? values.filter((value) => value !== option) : prompt.multiple ? [...values, option].slice(0, 6) : [option])}>{option}</button>)}</div>
          <label htmlFor="answer">想补充几个字？（选填）</label><input id="answer" value={note} onChange={(event) => setNote(event.target.value)} placeholder="一句话也可以，小知会顺着你的关键词接着问" maxLength={120} disabled={busy} />
          <span className={styles.hint}>{note.length} / 120 · {prompt.multiple ? "最多选 6 项" : "单选"} · 保存后才能下次接着聊</span>
          {detail.turns.length < 2 && <div className={styles.modelPermission}>
            <label className={styles.modelConsent}><input type="checkbox" checked={modelConsent} disabled={busy} onChange={(event) => setModelConsent(event.target.checked)} />允许小知用我本次聊天的自填回答生成 AI 追问。</label>
            <p className={styles.hint}>自填内容不为空时，将当前选择、这一句补充和待补充的画像维度名称发给模型。本次后续沿用这个选择，可随时取消；未允许时仍可按选择题继续。</p>
          </div>}
          {detail.turns.length >= 2 && <p className={styles.hint}>这是今天的最后一个小问题，记下后就完成本次聊天，不会再发送给模型生成下一问。</p>}
          <div className={styles.answerActions}><button type="submit" disabled={busy || !hasDraft}>{busy ? note.trim() && modelConsent && detail.turns.length < 2 ? "小知正在理解你的回答…" : "正在保存…" : "记下来，继续聊 →"}</button><button type="button" className={styles.secondary} onClick={() => void save(true)} disabled={busy || hasDraft}>这次先跳过</button></div>
        </form>
      </section>}
      {detail && !completed && <section className={styles.finish}><p>{prompt ? "不必一次说完，聊到这里也可以。" : "三个小问题聊完了，今天先到这里吧。"}</p>{hasDraft && <p>还有没保存的选择或文字，先记下来再结束吧。</p>}<button className={styles.secondary} onClick={complete} disabled={busy || !detail.turns.length || hasDraft}>今天先聊到这儿</button></section>}
      {completed && <div className={styles.finish}><p><Link href={`/express/from-interview/${id}`}>把想分享的回答加入画像与小知 →</Link></p><Link href="/interviews">回到聊聊我 →</Link></div>}
    </div>
    <footer className={styles.footer}>允许后，小知会用 AI 顺着你的自填回答追问；未选择的建议不会自动写入画像。</footer>
  </main>;
}
