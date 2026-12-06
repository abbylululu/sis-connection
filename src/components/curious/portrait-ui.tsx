"use client";

import Link from "next/link";
import { answerText, fieldKeys, profileQuestions, publicJournal, type JournalEntry, type Portrait, type Sharing } from "@/lib/portrait";

export function ScopeSelect({ value, onChange, label }: { value: Sharing; onChange: (value: Sharing) => void; label: string }) {
  return <label className="cq-field cq-scope"><span>{label}</span><select value={value} onChange={(event) => onChange(event.target.value as Sharing)}><option value="private">仅自己可见</option><option value="public">展示在画像，也允许小知引用</option><option value="agent">仅供小知引用（问到时可说）</option></select></label>;
}
export function PortraitSummary({ portrait }: { portrait: Portrait }) {
  const basics = (["age", "gender", "occupation", "city"] as const).filter((key) => portrait.fields[key].scope === "public" && answerText(portrait.fields[key]));
  const interests = portrait.interests.filter((interest) => interest.scope === "public");
  const more = fieldKeys.filter((key) => !["age", "gender", "occupation", "city"].includes(key) && portrait.fields[key].scope === "public" && answerText(portrait.fields[key]));
  return <div className="cq-portrait-summary">{basics.length > 0 && <section className="cq-card"><p className="cq-eyebrow">认识我的起点</p><dl className="cq-facts">{basics.map((key) => <div key={key}><dt>{profileQuestions[key].label}</dt><dd>{answerText(portrait.fields[key])}</dd></div>)}</dl></section>}{interests.length > 0 && <section className="cq-card"><p className="cq-eyebrow">我的兴趣地图</p>{interests.map((interest) => <div key={interest.id} className="cq-interest-line"><strong>{interest.path.join(" → ")}</strong><span className="cq-sub">{interest.experience || "愿意聊聊这个兴趣"}</span></div>)}</section>}{more.map((key) => <section className="cq-card" key={key}><p className="cq-eyebrow">{profileQuestions[key].label}</p><p className="cq-preserve">{answerText(portrait.fields[key])}</p></section>)}{!basics.length && !interests.length && !more.length && <p className="cq-note">还没有可展示的画像信息。没有填写的维度会留白，小知不会替你猜。</p>}</div>;
}
export function PublicJournal({ entries, ownerId, compact = false }: { entries: JournalEntry[]; ownerId: string; compact?: boolean }) {
  const visible = publicJournal(entries).slice(0, compact ? 2 : 100);
  return <section className="cq-connected"><div className="cq-row cq-between"><h3>好奇手记</h3>{compact && <Link className="cq-text-link" href={`/people/${ownerId}/journal`}>看看更多 →</Link>}</div><p className="cq-sub">日常里的小片段，让认识再具体一点。</p>{visible.length ? visible.map((entry) => <article className="cq-card" key={entry.id}><div className="cq-row cq-between"><span className="cq-chip">{entry.kind}</span><time className="cq-sub" dateTime={entry.createdAt}>{entry.createdAt.slice(0, 10)}</time></div><p className="cq-preserve">{entry.text}</p>{entry.tags.length > 0 && <div className="cq-row">{entry.tags.map((tag) => <span className="cq-sub" key={tag}>#{tag}</span>)}</div>}<p className="cq-sub cq-gap">{entry.allowTwin ? "本人允许小知引用这条手记" : "这条手记仅展示，不作为小知的回答依据"}</p></article>) : <p className="cq-sub cq-gap">还没有公开的手记。</p>}</section>;
}
