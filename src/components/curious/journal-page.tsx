"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { exampleJournal, type JournalEntry } from "@/lib/portrait";
import { people } from "@/lib/curious-demo";
import { useDemo, updateDemo } from "./demo-store";
import { PublicJournal } from "./portrait-ui";
import { FollowupBox } from "./followup-box";
import { CloudEditor } from "./cloud-editor";

export function JournalPage({ ownerId }: { ownerId?: string }) {
  return ownerId && ownerId !== "self" ? <JournalContent ownerId={ownerId} /> : <CloudEditor><JournalContent ownerId={ownerId} /></CloudEditor>;
}
function JournalContent({ ownerId }: { ownerId?: string }) {
  const demo = useDemo();
  const [tab, setTab] = useState("mine");
  const [kind, setKind] = useState<JournalEntry["kind"]>("日常碎片");
  const [text, setText] = useState("");
  const [tags, setTags] = useState("");
  const [visibility, setVisibility] = useState<JournalEntry["visibility"]>("private");
  const [allowTwin, setAllowTwin] = useState(false);
  const [editing, setEditing] = useState<JournalEntry | null>(null);
  const [notice, setNotice] = useState("");
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [composer, setComposer] = useState(false);
  function reset() { setEditing(null); setText(""); setTags(""); setKind("日常碎片"); setVisibility("private"); setAllowTwin(false); setComposer(false); }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!text.trim()) return;
    try {
      const now = new Date().toISOString();
      const persisted = updateDemo((data) => {
        if (editing && data.journal.find((entry) => entry.id === editing.id)?.updatedAt !== editing.updatedAt) throw new Error("这条手记已在其他页面更新，请重新打开编辑，以免覆盖新的分享范围。");
        if (!editing && data.journal.length >= 100) throw new Error("已保存 100 条手记，可以先整理旧记录。");
        const entry: JournalEntry = { id: editing?.id ?? crypto.randomUUID(), text: text.trim(), tags: [...new Set(tags.split(/[,，#\s]+/).map((tag) => tag.trim()).filter(Boolean))].slice(0, 5).map((tag) => tag.slice(0, 24)), kind, visibility, allowTwin, createdAt: editing?.createdAt ?? now, updatedAt: now };
        return { ...data, journal: editing ? data.journal.map((item) => item.id === editing.id ? entry : item) : [entry, ...data.journal] };
      });
      reset(); setNotice(persisted ? "手记已加入保存队列，请以上方保存状态为准。" : "浏览器暂时无法长期保存，手记只保留在当前页面会话中。");
    } catch (error) { setNotice(error instanceof Error ? error.message : "这条手记没有保存，请重试。"); }
  }
  function edit(entry: JournalEntry) { setEditing(entry); setText(entry.text); setTags(entry.tags.join("，")); setKind(entry.kind); setVisibility(entry.visibility); setAllowTwin(entry.allowTwin); setComposer(true); setTab("mine"); setNotice(""); }
  if (ownerId) {
    const person = people.find((item) => item.id === ownerId);
    return <main className="cq-content cq-narrow"><Link className="cq-button cq-quiet" href={`/people/${ownerId}`}>← 返回画像</Link><p className="cq-eyebrow cq-gap">LITTLE NOTES, MORE OF ME</p><h1>{ownerId === "self" ? demo.nickname : person?.name}的好奇手记</h1><p className="cq-demo-note">{ownerId === "self" ? "别人视角预览 · 只显示你选择公开的内容" : "示例人物 · 以下内容为演示资料"}</p><PublicJournal entries={ownerId === "self" ? demo.journal : exampleJournal(ownerId)} ownerId={ownerId} /><Link className="cq-button cq-primary cq-gap" href={`/people/${ownerId}/twin`}>带着好奇，问问小知</Link></main>;
  }
  return <main className="cq-content cq-narrow"><p className="cq-demo-note">日常公开展示与小知引用分别由你授权。启用云端保存后，以上方保存状态为准。</p><p className="cq-eyebrow">LITTLE NOTES, MORE OF ME</p><h1>好奇手记</h1><p className="cq-sub">今天的小发现、突然冒出的念头，<br />都是认识你的另一种方式。</p><div className="cq-journal-summary"><span><strong>{demo.journal.length}</strong> 条手记</span><span><strong>{demo.journal.filter((entry) => entry.allowTwin).length}</strong> 条供小知引用</span><Link href="/people/self/twin">试问小知 ↗</Link></div><div className="cq-filter"><button className="cq-button" aria-pressed={tab === "mine"} onClick={() => setTab("mine")}>我的手记</button><button className="cq-button" aria-pressed={tab === "examples"} onClick={() => setTab("examples")}>看看大家 · 示例</button></div>
    {tab === "mine" && <>{!composer ? <button className="cq-write-note" onClick={() => { reset(); setComposer(true); }}>✧ 记录一个今天的自己<span>不必写得完整，有个小片段就好。</span></button> : <section className="cq-card"><h2>{editing ? "编辑这条手记" : "今天，想留下什么？"}</h2><div className="cq-prompts">{["今天让我停下来的一件小事", "最近一直在想的一个问题", "想和新朋友一起尝试的事"].map((prompt) => <button type="button" className="cq-button" key={prompt} onClick={() => { if (!text.trim()) setText(`${prompt}：`); else setNotice(`写作提示：${prompt}`); }}>{prompt}</button>)}</div><form onSubmit={submit}><label className="cq-field">这是一条<select aria-label="手记类型" value={kind} onChange={(event) => setKind(event.target.value as JournalEntry["kind"])}><option>日常碎片</option><option>一个念头</option><option>最近在做</option></select></label><label className="cq-field">我想留下的内容<textarea aria-label="手记内容" rows={5} value={text} onChange={(event) => setText(event.target.value)} maxLength={2000} required placeholder="今天发生了什么？你为什么会在意它？" /></label><label className="cq-field">话题标签（选填，逗号分隔）<input aria-label="手记标签" value={tags} onChange={(event) => setTags(event.target.value)} maxLength={120} placeholder="例如：越野跑，城市日常" /></label><label className="cq-field">展示范围<select aria-label="手记展示范围" value={visibility} onChange={(event) => setVisibility(event.target.value as JournalEntry["visibility"])}><option value="private">不展示在公开手记中</option><option value="public">展示在公开手记中</option></select></label><label className="cq-check"><input type="checkbox" aria-label="允许小知引用这条手记" checked={allowTwin} onChange={(event) => setAllowTwin(event.target.checked)} />允许我的小知引用这条内容，别人问到时可以说。</label><p className="cq-note">{allowTwin ? visibility === "public" ? "这条手记会展示在公开预览中，也可以被小知引用。" : "这条手记不直接展示，但小知回答别人时可以引用；它并非完全私密。" : visibility === "public" ? "这条手记只展示，小知不会用它来回答。" : "这条手记仅自己可见，不进入小知的授权资料。"}</p><div className="cq-actions"><button type="submit" className="cq-button cq-primary" disabled={!text.trim()}>保存手记</button><button type="button" className="cq-button cq-quiet" onClick={reset}>取消编辑</button></div></form><FollowupBox dimension="note" text={text} /></section>}
      {notice && <p className="cq-note" role="status">{notice}</p>}
      {!demo.journal.length && !composer && <div className="cq-empty"><span aria-hidden="true">✧</span><h3>画像讲“我是谁”，手记讲“最近的我”。</h3><p className="cq-sub">先写一条。之后你可以随时修改展示和小知引用范围。</p></div>}
      {demo.journal.map((entry) => <article className="cq-card" key={entry.id}><div className="cq-row cq-between"><span className="cq-chip">{entry.kind}</span><time className="cq-sub" dateTime={entry.createdAt}>{entry.createdAt.slice(0, 10)}</time></div><p className="cq-preserve">{entry.text}</p><div className="cq-row">{entry.tags.map((tag) => <span className="cq-sub" key={tag}>#{tag}</span>)}</div><div className="cq-note">{entry.visibility === "public" ? "公开展示" : "不直接展示"} · {entry.allowTwin ? "小知可以引用" : "不供小知引用"}</div><div className="cq-actions"><button className="cq-button" onClick={() => edit(entry)}>编辑内容与范围</button>{(entry.allowTwin || entry.visibility === "public") && <button className="cq-button cq-quiet" onClick={() => { updateDemo((data) => ({ ...data, journal: data.journal.map((item) => item.id === entry.id ? { ...item, visibility: "private", allowTwin: false, updatedAt: new Date().toISOString() } : item) })); setNotice("撤回已加入保存队列。顶部显示“已保存到云端”后生效；已经被他人看到的内容无法收回。"); }}>撤回展示与授权</button>}<button className="cq-button cq-quiet" onClick={() => setDeleteId(deleteId === entry.id ? null : entry.id)}>删除</button></div>{deleteId === entry.id && <div className="cq-note warm">删除后，这条手记也会从小知的授权资料中移除。<div className="cq-actions"><button className="cq-button" onClick={() => { updateDemo((data) => ({ ...data, journal: data.journal.filter((item) => item.id !== entry.id) })); setDeleteId(null); if (editing?.id === entry.id) reset(); }}>确认删除这条</button><button className="cq-button cq-quiet" onClick={() => setDeleteId(null)}>保留</button></div></div>}</article>)}<div className="cq-actions"><Link className="cq-button" href="/people/self/journal">看看别人能看到什么</Link></div></>}
    {tab === "examples" && people.map((person) => <section className="cq-connected" key={person.id}><Link className="cq-text-link" href={`/people/${person.id}`}>{person.name} · 示例人物 →</Link><PublicJournal entries={exampleJournal(person.id)} ownerId={person.id} compact /></section>)}
  </main>;
}
