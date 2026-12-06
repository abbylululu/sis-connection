"use client";

import Link from "next/link";
import { useState } from "react";
import { answerText, coverage, fieldKeys, interestTree, portraitFragments, profileQuestions, standardPortraitForSharing, suggestedPreferences, type FieldKey, type Portrait, type ProfileAnswer, type Sharing } from "@/lib/portrait";
import { authorizedFragments, publicFragments } from "@/lib/curious-demo";
import { useDemo, updateDemo } from "./demo-store";
import { PortraitSummary, ScopeSelect } from "./portrait-ui";
import { FollowupBox } from "./followup-box";

const steps = ["基本信息", "兴趣地图", "人生阶段", "活动与相处", "确认画像"];
function ChoiceQuestion({ name, answer, extra = [], onChange }: { name: FieldKey; answer: ProfileAnswer; extra?: string[]; onChange: (answer: ProfileAnswer) => void }) {
  const config = profileQuestions[name];
  const options = [...new Set([...extra, ...config.options])];
  return <section className="cq-question-block"><h2>{config.prompt}</h2><p className="cq-sub">{config.hint} {config.multiple ? "可多选。" : "单选，也可跳过。"}</p><div className="cq-choice-grid" aria-label={config.label}>{options.map((option) => <button type="button" key={option} className="cq-button" aria-pressed={answer.values.includes(option)} onClick={() => onChange({ ...answer, values: answer.values.includes(option) ? answer.values.filter((value) => value !== option) : config.multiple ? [...answer.values, option].slice(0, 12) : [option] })}>{option}</button>)}</div><label className="cq-field"><span>自己补充{answer.values.length > 0 ? "一点细节" : "或输入其他答案"}</span><textarea aria-label={`${config.label}补充`} rows={2} value={answer.custom} onChange={(event) => onChange({ ...answer, custom: event.target.value })} maxLength={1200} placeholder={name === "city" ? "例如：苏州；请勿填写具体住址" : "没有合适选项？用自己的话说。"} /></label>{["lifeStage", "activities", "topics", "socialStyle"].includes(name) && <FollowupBox dimension={name as "lifeStage" | "activities" | "topics" | "socialStyle"} text={answer.custom} />}</section>;
}

export function PortraitEditor() {
  const demo = useDemo();
  const [editing, setEditing] = useState(false);
  const [confirmedSnapshot, setConfirmedSnapshot] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [category, setCategory] = useState("运动");
  const [subCategory, setSubCategory] = useState("跑步");
  const [specialty, setSpecialty] = useState("");
  const [experience, setExperience] = useState("正在入门");
  const [customPath, setCustomPath] = useState("");
  const [interestStory, setInterestStory] = useState("");
  const portrait = demo.portrait;
  const confirmationSnapshot = JSON.stringify({ nickname: demo.nickname, portrait, fragments: demo.fragments });
  const confirmed = confirmedSnapshot === confirmationSnapshot;
  function setConfirmed(value: boolean) { setConfirmedSnapshot(value ? confirmationSnapshot : null); }
  const step = portrait.step;
  const sharingPortrait = standardPortraitForSharing(portrait);
  const selectedFragments = portraitFragments(sharingPortrait);
  const hasLegacyPrivateAnswers = demo.published && (fieldKeys.some((key) => answerText(portrait.fields[key]) && portrait.fields[key].scope !== "public") || portrait.interests.some((interest) => interest.scope !== "public"));
  const suggestions = suggestedPreferences(portrait.interests);
  const showCard = demo.published && !editing;
  function save(change: Parameters<typeof updateDemo>[0]) { if (!updateDemo(change)) setNotice("浏览器暂时无法长期保存，内容仅保留在当前页面会话中。"); }
  function changePortrait(change: (portrait: Portrait) => Portrait) { setConfirmed(false); save((data) => ({ ...data, published: false, portrait: change(data.portrait) })); }
  function changeField(key: FieldKey, answer: ProfileAnswer) { changePortrait((value) => ({ ...value, fields: { ...value.fields, [key]: answer } })); }
  function move(index: number) { save((data) => ({ ...data, portrait: { ...data.portrait, step: index } })); setNotice(""); }
  function addInterest(custom = false) {
    if (portrait.interests.length >= 8) { setNotice("先选 8 个最想介绍的兴趣，之后可以再调整。"); return; }
    const path = custom ? customPath.split(/[/>→]/).map((value) => value.trim()).filter(Boolean).slice(0, 3) : [category, subCategory, specialty].filter(Boolean);
    if (!path.length || path.some((value) => value.length > 40)) { setNotice("每层兴趣请用 1–40 个字描述。"); return; }
    if (portrait.interests.some((interest) => interest.path.join("/") === path.join("/"))) { setNotice("这个兴趣已经在你的地图里了。"); return; }
    changePortrait((value) => ({ ...value, interests: [...value.interests, { id: crypto.randomUUID(), path, experience, scope: "private" }] }));
    setCustomPath(""); setNotice("");
  }
  function publish() {
    if (!confirmed || !selectedFragments.length && !demo.fragments.some((fragment) => fragment.text.trim())) return;
    save((data) => ({ ...data, published: true, portrait: standardPortraitForSharing(data.portrait) })); setEditing(false); setConfirmed(false); setNotice("画像已提交保存。顶部显示“已保存”后，你填写的标准信息会展示在好奇画像中，也可以由小知介绍。");
  }
  return <main className="cq-content cq-narrow"><p className="cq-demo-note">固定 10 个维度，选几项就能介绍自己。统一发布后，已填写的信息会进入好奇画像和小知。</p>
    {showCard ? <><p className="cq-eyebrow">A MORE COMPLETE PICTURE OF ME</p><h1>{demo.nickname}的好奇画像</h1><p className="cq-sub">画像就是我的自我介绍。小知 · 我的 AI 分身，也从这里认识我。</p><div className="cq-note">已填写 {coverage(portrait)} / 10 个画像维度 · 标准信息统一展示，也供小知介绍。</div>{hasLegacyPrivateAnswers && <p className="cq-note warm">这份旧画像里还有未公开的标准信息。点击“补充或修改画像”，在最后一步统一发布后，它们才会加入画像和小知。</p>}<PortraitSummary portrait={portrait} />{publicFragments(demo.fragments).map((fragment) => <section className="cq-card" key={fragment.id}><p className="cq-eyebrow">{fragment.label}</p><p className="cq-preserve">{fragment.text}</p></section>)}<div className="cq-actions"><button className="cq-button cq-primary" onClick={() => { setEditing(true); move(0); }}>补充或修改画像</button><Link className="cq-button" href="/people/self/twin">问问我的小知</Link><Link className="cq-button" href="/journal">写一条好奇手记</Link></div><button className="cq-button cq-quiet cq-gap" onClick={() => { save((data) => ({ ...data, published: false, portrait: { ...data.portrait, step: 4 } })); setNotice("已提交撤下请求，顶部显示“已保存”后生效。手记对小知的授权可在好奇手记页单独管理。"); }}>撤下画像展示</button></>
    : <><p className="cq-eyebrow">LET YOURSELF BE KNOWN</p><h1>几个选择，<br />认识完整一点的你。</h1><p className="cq-sub">10 个固定维度，不用逐项确认范围。每题都可跳过；最后统一发布，已填内容就会展示在画像中，并由小知介绍。</p><div className="cq-step-tabs" aria-label="画像步骤">{steps.map((label, index) => <button type="button" key={label} aria-current={step === index ? "step" : undefined} onClick={() => move(index)}><span>{index + 1}</span>{label}</button>)}</div><div className="cq-progress"><span style={{ width: `${(step + 1) / 5 * 100}%` }} /></div><p className="cq-sub cq-gap">第 {step + 1} / 5 步 · 已填写 {coverage(portrait)} / 10 个维度</p>
      {step === 0 && <><label className="cq-field">怎么称呼你？<input aria-label="昵称" value={demo.nickname} maxLength={24} onChange={(event) => save((data) => ({ ...data, nickname: event.target.value }))} /></label>{(["age", "gender", "occupation", "city"] as const).map((key) => <ChoiceQuestion key={key} name={key} answer={portrait.fields[key]} onChange={(answer) => changeField(key, answer)} />)}</>}
      {step === 1 && <><h2 className="cq-gap">兴趣可以说得更具体一点。</h2><p className="cq-sub">从领域走到细分，也可以只停在某一层。最多保留 8 个兴趣。</p><section className="cq-card"><div className="cq-interest-picker"><label className="cq-field">一级 · 领域<select aria-label="兴趣一级" value={category} onChange={(event) => { setCategory(event.target.value); setSubCategory(Object.keys(interestTree[event.target.value])[0]); setSpecialty(""); }}>{Object.keys(interestTree).map((value) => <option key={value}>{value}</option>)}</select></label><label className="cq-field">二级 · 兴趣<select aria-label="兴趣二级" value={subCategory} onChange={(event) => { setSubCategory(event.target.value); setSpecialty(""); }}>{Object.keys(interestTree[category]).map((value) => <option key={value}>{value}</option>)}</select></label><label className="cq-field">三级 · 细分<select aria-label="兴趣三级" value={specialty} onChange={(event) => setSpecialty(event.target.value)}><option value="">暂不细分</option>{interestTree[category][subCategory].map((value) => <option key={value}>{value}</option>)}</select></label></div><label className="cq-field">我和这个兴趣的关系<select aria-label="兴趣熟悉度" value={experience} onChange={(event) => setExperience(event.target.value)}>{["正在入门", "偶尔体验", "长期喜欢", "愿意带新朋友一起", "还没尝试，想找人入门"].map((value) => <option key={value}>{value}</option>)}</select></label><div className="cq-actions"><button className="cq-button cq-primary" onClick={() => addInterest()}>加入我的兴趣地图</button></div><details className="cq-gap"><summary>没有我的兴趣？自己填写</summary><label className="cq-field">用 / 分隔层级<input aria-label="自定义兴趣" value={customPath} onChange={(event) => setCustomPath(event.target.value)} maxLength={122} placeholder="例如：运动 / 水上运动 / 桨板" /></label><button className="cq-button cq-gap" disabled={!customPath.trim()} onClick={() => addInterest(true)}>加入自定义兴趣</button></details></section>{portrait.interests.map((interest) => <div className="cq-selected-interest" key={interest.id}><div><strong>{interest.path.join(" → ")}</strong><span className="cq-sub">{interest.experience}</span></div><button className="cq-button cq-quiet" aria-label={`移除${interest.path.join("→")}`} onClick={() => changePortrait((value) => ({ ...value, interests: value.interests.filter((item) => item.id !== interest.id) }))}>移除</button></div>)}<label className="cq-field cq-gap">一个与兴趣有关的具体经历<textarea aria-label="兴趣故事" value={interestStory} onChange={(event) => setInterestStory(event.target.value)} maxLength={1200} placeholder="例如：上周第一次越野跑，我发现自己最享受的是沿途观察植物…" /></label><p className="cq-sub">这段文字可用于追问；想保留原话，也可以直接存为私人草稿。</p><button className="cq-button" disabled={!interestStory.trim() || demo.fragments.length >= 100} onClick={() => { save((data) => ({ ...data, published: false, fragments: [...data.fragments, { id: crypto.randomUUID(), label: "一个兴趣故事", text: interestStory.trim(), scope: "private" }] })); setInterestStory(""); setNotice("兴趣故事已存为私人草稿，可在第 5 步确认范围。"); }}>保留这个故事</button><FollowupBox dimension="interests" text={interestStory} /></>}
      {step === 2 && <ChoiceQuestion name="lifeStage" answer={portrait.fields.lifeStage} onChange={(answer) => changeField("lifeStage", answer)} />}
      {step === 3 && <>{portrait.interests.length > 0 && <p className="cq-note">我们根据你选的兴趣提供了一些活动和话题候选；不会自动把候选写进画像。</p>}{(["activities", "topics", "socialStyle", "availability"] as const).map((key) => <ChoiceQuestion key={key} name={key} answer={portrait.fields[key]} extra={key === "activities" ? suggestions.activities : key === "topics" ? suggestions.topics : []} onChange={(answer) => changeField(key, answer)} />)}</>}
      {step === 4 && <>
        <h2 className="cq-gap">这是你的好奇画像。</h2>
        <p className="cq-note">年龄段、性别、职业领域、所在地、兴趣地图、人生阶段、想参加的活动、想聊的话题、相处方式、活动节奏，共 10 个固定维度。发布后，已填写的内容会统一展示，也供小知介绍。没有填写的内容会留白。</p>
        <PortraitSummary portrait={sharingPortrait} />
        {demo.fragments.length > 0 && <><h3 className="cq-gap">额外的故事，由你决定分享范围。</h3><p className="cq-sub">这些故事和追问回答不属于上面的标准问题，可以保留私密。“仅供小知引用”意味着别人问到时也可能听到。</p></>}
        {demo.fragments.map((fragment) => <section className="cq-card" key={fragment.id}>
          <label className="cq-field">{fragment.label}<textarea value={fragment.text} maxLength={8000} onChange={(event) => { setConfirmed(false); save((data) => ({ ...data, published: false, fragments: data.fragments.map((item) => item.id === fragment.id ? { ...item, text: event.target.value } : item) })); }} /></label>
          <ScopeSelect value={fragment.scope} label={`${fragment.label}的分享范围`} onChange={(scope: Sharing) => { setConfirmed(false); save((data) => ({ ...data, published: false, fragments: data.fragments.map((item) => item.id === fragment.id ? { ...item, scope } : item) })); }} />
        </section>)}
        <p className="cq-sub cq-gap">标准画像已填写 {coverage(portrait)} / 10 个维度 · 共展示 {publicFragments([...selectedFragments, ...demo.fragments]).length} 条信息 · 小知可介绍 {authorizedFragments([...selectedFragments, ...demo.fragments]).length} 条信息。</p>
        <label className="cq-check"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />我愿意公开已填写的标准画像，让小知向别人介绍；额外故事按各自范围分享。</label>
        <div className="cq-actions"><button className="cq-button cq-primary" onClick={publish} disabled={!confirmed || !selectedFragments.length && !demo.fragments.some((fragment) => fragment.text.trim())}>发布画像，让小知认识我</button></div>
      </>}
      <div className="cq-wizard-actions">{step > 0 && <button className="cq-button" onClick={() => move(step - 1)}>上一步</button>}{step < 4 && <button className="cq-button cq-primary" onClick={() => move(step + 1)}>下一步 · {steps[step + 1]}</button>}</div>
    </>}{notice && <p className="cq-note" role="status">{notice}</p>}<aside className="cq-connected"><h3>自我介绍之外，还有日常里的你。</h3><p className="cq-sub">写一条好奇手记，或和小知轻松聊几句，让它通过你愿意分享的日常与想法更了解你。</p><div className="cq-actions"><Link className="cq-button" href="/journal">进入好奇手记</Link><Link className="cq-button cq-quiet" href="/interviews">和小知「聊聊我」 →</Link></div></aside></main>;
}
