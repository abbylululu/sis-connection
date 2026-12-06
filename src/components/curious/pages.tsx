"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { people, publicFragments, topic, twinReply, type Invitation, type Person } from "@/lib/curious-demo";
import { interviewMessage, interviewRequest } from "@/app/interviews/client-api";
import type { InterviewDetail } from "@/lib/interview-schema";
import { updateDemo, useDemo, useCloud } from "./demo-store";
import { CloudPersonPage } from "./cloud-person";
import { profileFromGuidedTurns } from "@/lib/guided-chat";
import { Recommendations } from "./recommendations";
import { CloudEditor } from "./cloud-editor";
import { PortraitEditor } from "./portrait-editor";
import { emptyPortrait, portraitFragments, journalContext } from "@/lib/portrait";
import { PortraitSummary, PublicJournal } from "./portrait-ui";

function DemoNote() { return <p className="cq-demo-note">示例人物用于体验。你的画像与手记可云端保存；示例邀约和聊天仍仅保存在此浏览器。</p>; }
function Back({ href = "/", children = "返回发现" }: { href?: string; children?: React.ReactNode }) { return <Link className="cq-button cq-quiet" href={href}>← {children}</Link>; }
function Heading({ eyebrow, children, description }: { eyebrow: string; children: React.ReactNode; description: string }) { return <header className="cq-heading"><p className="cq-eyebrow">{eyebrow}</p><h1>{children}</h1><p className="cq-sub">{description}</p></header>; }
function Tags({ person }: { person: Person }) { return <div className="cq-row">{person.tags.map((tag) => <span key={tag} className="cq-chip">{tag}</span>)}</div>; }
function PersonTitle({ person, twin = false }: { person: Person; twin?: boolean }) { return <div className="cq-row cq-gap"><span className={`cq-avatar cq-avatar-${person.id}`}>{person.initial}</span><div><h2>{person.name}{twin ? "的小知" : ""}</h2><p className="cq-sub">{twin ? "小知 · AI 分身，示例资料问答" : person.id === "self" ? "我的好奇画像预览" : "示例人物 · 只展示已确认的片段"}</p></div></div>; }
function usePerson(id: string): Person {
  const demo = useDemo();
  if (id !== "self") return people.find((person) => person.id === id)!;
  const visible = demo.published ? [...demo.fragments, ...portraitFragments(demo.portrait)] : [];
  return { id, name: demo.nickname || "我", initial: (demo.nickname || "我").slice(0, 1), tags: ["我的好奇画像"], hook: "你愿意介绍自己什么？", interest: topic(publicFragments(visible).map((fragment) => fragment.text).join(" ")), fragments: [...visible, ...journalContext(demo.journal)], portrait: demo.published ? demo.portrait : emptyPortrait(), journal: demo.journal };
}

export function DiscoverPage() {
  const demo = useDemo();
  const [filter, setFilter] = useState("全部");
  const interest = demo.published ? topic(publicFragments([...demo.fragments, ...portraitFragments(demo.portrait)]).map((f) => f.text).join(" ")) : "";
  const ordered = [...people].filter((p) => filter === "全部" || p.interest === filter).sort((a, b) => Number(b.interest === interest) - Number(a.interest === interest));
  return <main className="cq-content"><DemoNote /><div className="cq-discover-intro"><Heading eyebrow="A LITTLE CURIOSITY" description="先从一个小故事开始。下一次见面，就有了一个想聊的话题。">遇见一个<br />让你好奇的人。</Heading><Link className="cq-intro-link" href="/express"><span aria-hidden="true">✧</span><strong>你也有值得被好奇的一面。</strong><span>从几个选择开始，让别人认识完整一点的你。</span><b>完善我的好奇画像 ↗</b></Link></div>
    <Recommendations />
    <h2 className="cq-gap">先看看这些示例小伙伴</h2><p className="cq-sub">以下是用于体验的虚构人物，与上方的真实用户推荐分开展示。</p>
    <div className="cq-filter" aria-label="按兴趣筛选">{["全部", "摄影散步", "书店阅读", "轻松桌游"].map((value) => <button key={value} type="button" className="cq-button" aria-pressed={filter === value} onClick={() => setFilter(value)}>{value}</button>)}</div>
    <p className="cq-sub cq-gap">{interest ? `从你确认展示的「${interest}」开始寻找共同话题。` : "先发现一个有意思的小片段，也许就会想认识一个人。"}</p>
    <div className="cq-people">{ordered.map((person) => <article key={person.id} className="cq-card cq-person"><div className="cq-row cq-between"><div className="cq-row"><span className={`cq-avatar cq-avatar-${person.id}`}>{person.initial}</span><div><h2 className="cq-name">{person.name}</h2><span className="cq-sub">一个愿意分享的小片段</span></div></div><span className="cq-sub">示例人物</span></div><p className="cq-story">“{publicFragments(person.fragments)[0].text}”</p><Tags person={person} /><div className="cq-match">{interest === person.interest ? `共同话题：你们都想聊聊${interest}。` : `新的好奇：${person.interest}，也许值得了解。`}<br />{person.fragments.find((f) => f.label === "相处的节奏")?.text}</div><Link className="cq-hook" href={`/people/${person.id}/twin`}>问问 TA 的小知：{person.hook} ↗</Link><Link className="cq-text-link" href={`/people/${person.id}`}>看看完整名片 →</Link></article>)}</div>
    <p className="cq-sub cq-gap">从公开片段寻找共同话题；城市、时间和参与意愿，都留给双方确认。</p></main>;
}

export function ExpressPage() { return <CloudEditor><PortraitEditor /></CloudEditor>; }

export function ProfilePage({ id }: { id: string }) {
  const person = usePerson(id);
  const stories = publicFragments(person.fragments).filter((fragment) => !fragment.id.startsWith("portrait-") && !fragment.id.startsWith("interest-"));
  return <main className="cq-content cq-narrow"><DemoNote /><Back /><PersonTitle person={person} /><Tags person={person} />
    {person.portrait && <PortraitSummary portrait={person.portrait} />}
    {stories.map((fragment) => <section className="cq-card" key={fragment.id}><span className="cq-eyebrow">{fragment.label}</span><p className="cq-story">{fragment.text}</p></section>)}
    <h3 className="cq-gap">从一个好奇开始</h3><Link className="cq-hook" href={`/people/${id}/twin`}>{person.hook} ↗</Link><div className="cq-actions"><Link className="cq-button cq-primary" href={`/people/${id}/twin`}>问问 TA 的小知</Link>{id !== "self" && <Link className="cq-button" href={`/people/${id}/hello`}>向本人打招呼</Link>}</div><p className="cq-sub cq-gap">分身还可以引用本人另外授权的手记；没有依据的内容留给本人回答。</p>
    <PublicJournal entries={person.journal ?? []} ownerId={id} compact />
  </main>;
}

export function TwinPage({ id }: { id: string }) {
  const cloud = useCloud();
  const person = usePerson(id);
  const [question, setQuestion] = useState(person.hook);
  const [questions, setQuestions] = useState<string[]>([]);
  function ask(value: string) { if (!value.trim()) return; setQuestions((items) => [...items, value.trim()].slice(-12)); setQuestion(""); }
  // Recompute answers against the current permissions, including after revocation in another tab.
  const turns = questions.map((q) => ({ question: q, ...twinReply(person, q) }));
  if (id === "self" && cloud.ownerId) return <CloudPersonPage id="self" action="twin" />;
  return <main className="cq-content cq-narrow"><DemoNote /><Back href={id === "self" ? "/express" : `/people/${id}`}>{id === "self" ? "我的名片" : "TA 的名片"}</Back><PersonTitle person={person} twin /><div className="cq-note">可以了解 TA 的兴趣和相处方式。没有分享的内容，留给本人回答。</div><div className="cq-chat-log" aria-live="polite">{turns.length ? turns.map((turn, i) => <div key={i}><div className="cq-bubble user"><p>{turn.question}</p></div><div className="cq-bubble"><p className="cq-preserve">{turn.text}</p><div className="cq-source">{turn.source}</div>{turn.boundary && id !== "self" && <Link className="cq-text-link" href={`/people/${id}/hello`}>向本人打个招呼 →</Link>}</div></div>) : <div className="cq-bubble"><p>想先了解哪一点？点一个小问题，或说说你的好奇。</p><div className="cq-source">示例问答，不会替本人作决定。</div></div>}</div><div className="cq-prompts">{[person.hook, "TA 最近有什么想法？", "和新朋友相处的节奏？", "你在哪家公司工作？"].map((q) => <button className="cq-button" key={q} onClick={() => ask(q)}>{q}</button>)}</div><form className="cq-compose" onSubmit={(e) => { e.preventDefault(); ask(question); }}><label htmlFor="twin-question">你对 TA 有什么好奇？</label><input id="twin-question" value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={240} placeholder="问一个与兴趣有关的小问题" /><button className="cq-button cq-primary" disabled={!question.trim()} type="submit">发送</button></form>{id !== "self" && <section className="cq-connected"><h3>把好奇带到线下</h3><p className="cq-sub">从{person.interest}开始，先约一件轻松的小事。</p><div className="cq-actions"><Link className="cq-button cq-primary" href={`/people/${id}/invite`}>一起做点什么</Link><Link className="cq-button" href={`/people/${id}/hello`}>向本人打招呼</Link></div></section>}</main>;
}

export function InvitePage({ id }: { id: string }) {
  const person = usePerson(id);
  const demo = useDemo();
  const router = useRouter();
  const [error, setError] = useState("");
  const pending = demo.invitations.find((item) => item.to === id && item.status === "pending");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (name: string) => String(data.get(name) ?? "").trim();
    if (!["title", "reason", "time", "place"].every((name) => text(name))) { setError("请补充活动、理由、时间和集合区域。"); return; }
    if (demo.invitations.length >= 100) { setError("演示记录已满，请先在消息页清空本机体验数据。"); return; }
    const invitation: Invitation = { id: crypto.randomUUID(), to: id, title: text("title"), reason: text("reason"), time: text("time"), place: text("place"), status: "pending" };
    updateDemo((current) => current.invitations.some((item) => item.to === id && item.status === "pending") ? current : { ...current, invitations: [...current.invitations, invitation] });
    router.push("/inbox");
  }
  return <main className="cq-content cq-narrow"><DemoNote /><Back href={`/people/${id}/twin`}>分身聊天</Back><Heading eyebrow="TURN CURIOSITY INTO A PLAN" description={`邀请 ${person.name} · 从一个具体的共同话题开始`}>有个小计划，<br />想和你一起。</Heading><div className="cq-note">以对方公开的{person.interest}片段为起点。时间、地点与参与意愿都由本人确认。</div>{pending ? <div className="cq-card"><h3>已经有一份待回应的演示邀约</h3><Link className="cq-text-link" href="/inbox">去消息页查看 →</Link></div> : <form onSubmit={submit}><label className="cq-field">一起做什么<input name="title" defaultValue={id === "alan" ? "一小时，慢慢拍一条街" : id === "xiaoman" ? "逛一家书店，交换一个发现" : "一起试一局轻松桌游"} maxLength={60} required /></label><label className="cq-field">为什么想邀请 TA<textarea name="reason" defaultValue={`看到你分享的${person.interest}片段，我有点好奇，想邀请你一起体验。`} maxLength={240} required /></label><div className="cq-fields"><label className="cq-field">提议时间<select name="time"><option>一起商量</option><option>周六下午，具体日期待确认</option><option>周日下午，具体日期待确认</option></select></label><label className="cq-field">集合区域<input name="place" defaultValue="市区公共场所，具体地点一起确认" maxLength={100} required /></label></div><p className="cq-sub cq-gap">预计两人 · 约 1 小时 · 这是演示邀约，不会发送给真实用户。</p><div className="cq-actions"><button type="submit" className="cq-button cq-primary">确认，保存演示邀约</button></div></form>}{error && <p className="cq-note warm" role="alert">{error}</p>}</main>;
}

export function HelloPage({ id }: { id: string }) {
  const person = usePerson(id);
  const demo = useDemo();
  const [text, setText] = useState("");
  const [role, setRole] = useState<"me" | "recipient">("me");
  const request = demo.requests.find((r) => r.to === id);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = String(new FormData(event.currentTarget).get("message") ?? "").trim();
    if (!message) return;
    updateDemo((data) => {
      const existing = data.requests.find((r) => r.to === id);
      if (!existing) return data.requests.length >= 100 ? data : { ...data, requests: [...data.requests, { id: crypto.randomUUID(), to: id, message, status: "pending", messages: [] }] };
      if (existing.status !== "accepted" || existing.messages.length >= 100) return data;
      return { ...data, requests: data.requests.map((r) => r.id === existing.id ? { ...r, messages: [...r.messages, { role, text: message }] } : r) };
    });
    setText("");
  }
  return <main className="cq-content cq-narrow"><DemoNote /><Back href="/inbox">消息与邀约</Back><Heading eyebrow="SAY HELLO, YOURSELF" description="对方接受聊天请求后，你们就能继续聊。">向 {person.name}<br />打个招呼。</Heading>{!request ? <form onSubmit={submit}><label className="cq-field">开场消息<textarea name="message" defaultValue={`看到你分享的${person.interest}，我有点好奇，想认识一下。`} maxLength={240} required /></label><p className="cq-sub cq-gap">只保存这条开场消息，不转发你和分身的对话。</p><div className="cq-actions"><button type="submit" className="cq-button cq-primary" disabled={demo.requests.length >= 100}>保存演示聊天请求</button></div></form> : <><div className="cq-note">{request.status === "pending" ? "演示请求待回应。可以到消息页切换接收方视角体验。" : request.status === "declined" ? "演示状态：对方暂时不想开启会话。" : "演示会话已接受，下方消息都由体验者手动输入。"}</div><div className="cq-bubble user"><p>{request.message}</p><div className="cq-source">发起者的开场消息</div></div>{request.messages.map((message, i) => <div key={i} className={`cq-bubble ${message.role === role ? "user" : ""}`}><p>{message.text}</p><div className="cq-source">{message.role === "me" ? "发起者" : `${person.name} · 接收方演示`}</div></div>)}{request.status === "accepted" && <><label className="cq-field">当前演示身份<select value={role} onChange={(e) => setRole(e.target.value as "me" | "recipient")}><option value="me">发起者（我）</option><option value="recipient">接收方（{person.name}）</option></select></label><form className="cq-compose" onSubmit={submit}><label htmlFor="direct-message">手动输入演示消息</label><input id="direct-message" name="message" value={text} onChange={(e) => setText(e.target.value)} maxLength={240} required /><button type="submit" className="cq-button cq-primary" disabled={!text.trim() || request.messages.length >= 100}>发送</button></form>{request.messages.length >= 100 && <p className="cq-sub">本次演示会话已达到 100 条消息上限。</p>}</>}</>}</main>;
}

const invitationStatus: Record<Invitation["status"], string> = { pending: "等待本人回应", accepted: "双方有参与意愿 · 时间地点待确认", reschedule: "对方提议换个时间", declined: "对方暂时不参加", cancelled: "发起者已取消" };
export function InboxPage() {
  const demo = useDemo();
  const [receiving, setReceiving] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  function respond(id: string, status: Invitation["status"]) { updateDemo((data) => ({ ...data, invitations: data.invitations.map((item) => item.id === id && item.status === "pending" ? { ...item, status } : item) })); }
  return <main className="cq-content cq-narrow"><DemoNote /><Heading eyebrow="FROM CURIOSITY TO CONNECTION" description="用一个具体话题开始，让见面有期待。">把好奇，<br />变成见面。</Heading><div className="cq-row cq-between cq-gap"><span className="cq-chip">{receiving ? "接收方演示视角" : "我的视角"}</span><button className="cq-button cq-quiet" onClick={() => setReceiving(!receiving)}>{receiving ? "切回发起者" : "体验接收方回应"} ↗</button></div>{receiving && <p className="cq-note warm">你正在手动模拟接收方。这些回应不会来自真实用户。</p>}{!demo.invitations.length && !demo.requests.length && <section className="cq-card cq-empty"><span aria-hidden="true">↗</span><h2>还没有新的连接</h2><p className="cq-sub">先发现一个想认识的人，<br />再用一个具体话题打招呼。</p><Link className="cq-button cq-primary" href="/">发现小伙伴</Link></section>}
    {demo.invitations.map((item) => <article className="cq-card" key={item.id}><div className="cq-row cq-between"><span className="cq-chip">{receiving ? "接收身份：" : "邀请 "}{people.find((p) => p.id === item.to)?.name}</span><span className="cq-sub">演示活动邀约</span></div><h2 className="cq-gap">{item.title}</h2><p>{item.reason}</p><p className="cq-sub">{item.time}<br />{item.place}<br />预计两人 · 约 1 小时</p><div className="cq-note">{invitationStatus[item.status]}</div>{item.status === "pending" && <div className="cq-actions">{receiving ? <><button className="cq-button cq-primary" onClick={() => respond(item.id, "accepted")}>愿意一起去</button><button className="cq-button" onClick={() => respond(item.id, "reschedule")}>提议改期</button><button className="cq-button cq-quiet" onClick={() => respond(item.id, "declined")}>暂时不参加</button></> : <button className="cq-button cq-quiet" onClick={() => respond(item.id, "cancelled")}>取消邀约</button>}</div>}</article>)}
    {demo.requests.map((request) => <article className="cq-card" key={request.id}><span className="cq-chip">{receiving ? "接收身份：" : "发给 "}{people.find((p) => p.id === request.to)?.name}</span><h3 className="cq-gap">本人聊天请求 · 演示</h3><p>{request.message}</p><p className="cq-sub">{request.status === "pending" ? "等待本人接受" : request.status === "accepted" ? "已接受，可以继续交流" : "暂未接受"}</p>{request.status === "pending" && receiving && <div className="cq-actions">{(["accepted", "declined"] as const).map((status) => <button className={`cq-button ${status === "accepted" ? "cq-primary" : ""}`} key={status} onClick={() => updateDemo((data) => ({ ...data, requests: data.requests.map((r) => r.id === request.id && r.status === "pending" ? { ...r, status } : r) }))}>{status === "accepted" ? "接受聊天" : "暂不接受"}</button>)}</div>}{request.status === "accepted" && <Link className="cq-text-link" href={`/people/${request.to}/hello`}>打开本人会话 →</Link>}</article>)}
    <details className="cq-connected"><summary>本机体验数据</summary><p className="cq-sub">清空只移除此浏览器里的演示邀约和聊天。画像、手记与私人对话仍保留。</p>{confirmReset ? <div className="cq-actions"><button className="cq-button" onClick={() => { updateDemo((data) => ({ ...data, invitations: [], requests: [] })); setConfirmReset(false); setReceiving(false); }}>确认清空本机演示</button><button className="cq-button cq-quiet" onClick={() => setConfirmReset(false)}>保留</button></div> : <button className="cq-button cq-quiet" onClick={() => setConfirmReset(true)}>清空演示数据</button>}</details></main>;
}

export function ImportInterviewPage({ id }: { id: string }) {
  const router = useRouter();
  const [detail, setDetail] = useState<InterviewDetail | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [replace, setReplace] = useState(false);
  const demo = useDemo();
  async function read() {
    if (busy) return;
    setBusy(true); setError("");
    try { setDetail(await interviewRequest<InterviewDetail>(`/api/interviews/${encodeURIComponent(id)}`)); }
    catch (error) { setError(interviewMessage(error)); }
    finally { setBusy(false); }
  }
  return <main className="cq-content cq-narrow"><Back href={`/interviews/${id}`}>聊聊我</Back><Heading eyebrow="YOUR WORDS, YOUR CHOICE" description="聊天记录始终属于你的私人空间。只挑选愿意加入画像的回答。">把一个故事，<br />变成认识的起点。</Heading><div className="cq-note warm">你选中的回答会复制到你的私人画像草稿中，默认“不分享”。这一步不会公开原始聊天记录。</div>{!detail ? <button className="cq-button cq-primary" disabled={busy} onClick={read}>{busy ? "正在读取…" : "读取这次聊天的回答"}</button> : <><h2>{detail.session.title}</h2>{detail.turns.some((turn) => !turn.guided?.skipped) ? detail.turns.filter((turn) => !turn.guided?.skipped).map((turn) => <label className="cq-card cq-import-option" key={turn.id}><input type="checkbox" checked={selected.includes(turn.id)} onChange={(e) => setSelected((values) => e.target.checked ? [...values, turn.id] : values.filter((value) => value !== turn.id))} /><span><span className="cq-sub">{turn.question}</span><span className="cq-preserve">{turn.answer}</span></span></label>) : <p className="cq-sub">这次聊天还没有可整理的回答。</p>}{demo.fragments.length > 0 && <label className="cq-check"><input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />用所选回答替换当前画像故事草稿；原始聊天记录仍保留。</label>}<div className="cq-actions"><button className="cq-button cq-primary" disabled={!selected.length || (demo.fragments.length > 0 && !replace)} onClick={() => { updateDemo((data) => ({ ...data, published: false, answers: [], portrait: profileFromGuidedTurns(data.portrait, detail.turns.filter((turn) => selected.includes(turn.id) && !turn.guided?.skipped)), fragments: detail.turns.filter((turn) => selected.includes(turn.id) && !turn.guided?.skipped).map((turn) => ({ id: turn.id, label: turn.question.slice(0, 200), text: turn.answer, scope: "private" })) })); router.push("/express"); }}>整理所选 {selected.length} 条，逐条确认范围</button></div></>}{error && <p role="alert" className="cq-note warm">{error} <Link href="/identity">查看我的身份</Link></p>}</main>;
}
