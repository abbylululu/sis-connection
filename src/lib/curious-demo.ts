import { z } from "zod";
import { emptyPortrait, exampleJournal, examplePortrait, journalContext, journalEntrySchema, portraitFragments, portraitSchema, type JournalEntry, type Portrait } from "./portrait.ts";

export const fragmentSchema = z.object({ id: z.string(), label: z.string().max(200), text: z.string().max(8000), scope: z.enum(["public", "agent", "private"]) });
export type Fragment = z.infer<typeof fragmentSchema>;
export type Person = { id: string; name: string; initial: string; tags: string[]; hook: string; interest: string; fragments: Fragment[]; portrait?: Portrait; journal?: JournalEntry[] };
const examplePeople: Person[] = [
  { id: "alan", name: "阿岚", initial: "岚", tags: ["城市散步", "胶片感"], hook: "为什么你会收集店铺招牌？", interest: "摄影散步", fragments: [
    { id: "a1", label: "会被什么吸引", text: "我会为了老店招牌，在一条街上多绕两圈。", scope: "public" },
    { id: "a2", label: "拍照的小偏好", text: "我喜欢旧招牌，因为它们像一条街留下的手写日记。比起赶行程，我更喜欢拍街边的光影，看到喜欢的画面就停一会儿。", scope: "agent" },
    { id: "a3", label: "相处的节奏", text: "三四个人慢慢走，遇到喜欢的东西再聊，不用一直找话题。", scope: "public" },
    { id: "a4", label: "愿意尝试的事", text: "拍完照片后，愿意在附近的公共咖啡馆坐一会儿，交换今天最喜欢的一张照片。", scope: "agent" },
  ] },
  { id: "xiaoman", name: "小满", initial: "满", tags: ["书店闲逛", "随手读几页"], hook: "什么样的书会让你停下来？", interest: "书店阅读", fragments: [
    { id: "m1", label: "会被什么吸引", text: "逛书店时，我常常先读一本书的最后一页。", scope: "public" },
    { id: "m2", label: "读书的小偏好", text: "我喜欢生活随笔和城市故事，也想听别人推荐一本改变过他们的小书。", scope: "agent" },
    { id: "m3", label: "相处的节奏", text: "先各自随便逛，再交换一个发现。安静待着也很舒服。", scope: "public" },
  ] },
  { id: "mumu", name: "木木", initial: "木", tags: ["轻松桌游", "欢迎新手"], hook: "新手加入，你会怎么带大家玩？", interest: "轻松桌游", fragments: [
    { id: "u1", label: "会被什么吸引", text: "桌游输赢不重要，但离谱的笑点我能记很久。", scope: "public" },
    { id: "u2", label: "一起玩的方式", text: "喜欢规则简单的合作类桌游，会先陪新手试一轮，再正式开始。", scope: "agent" },
    { id: "u3", label: "相处的节奏", text: "喜欢四五个人一起玩，每个人都能参与，也不催慢一点的人。", scope: "public" },
  ] },
];
export const people: Person[] = examplePeople.map((person) => ({ ...person, portrait: examplePortrait(person.id), journal: exampleJournal(person.id), fragments: [...person.fragments, ...portraitFragments(examplePortrait(person.id)), ...journalContext(exampleJournal(person.id))] }));

const invitationSchema = z.object({ id: z.string(), to: z.string(), title: z.string(), reason: z.string(), time: z.string(), place: z.string(), status: z.enum(["pending", "accepted", "reschedule", "declined", "cancelled"]) });
const requestSchema = z.object({ id: z.string(), to: z.string(), message: z.string(), status: z.enum(["pending", "accepted", "declined"]), messages: z.array(z.object({ role: z.enum(["me", "recipient"]), text: z.string() })).max(100) });
export const demoSchema = z.object({ version: z.literal(1), nickname: z.string().max(24), published: z.boolean(), fragments: z.array(fragmentSchema).max(100), answers: z.array(z.string().max(240)).max(3), invitations: z.array(invitationSchema).max(100), requests: z.array(requestSchema).max(100), portrait: portraitSchema.default(emptyPortrait), journal: z.array(journalEntrySchema).max(100).default([]) });
export type DemoData = z.infer<typeof demoSchema>;
export type Invitation = z.infer<typeof invitationSchema>;
export const initialDemo: DemoData = { version: 1, nickname: "我", published: false, fragments: [], answers: [], invitations: [], requests: [], portrait: emptyPortrait(), journal: [] };

export function topic(text: string) {
  return /拍|照|散步|光影/.test(text) ? "摄影散步" : /书|读|阅读/.test(text) ? "书店阅读" : /桌游|游戏/.test(text) ? "轻松桌游" : "";
}
export function publicFragments(fragments: Fragment[]) { return fragments.filter((f) => f.scope === "public" && f.text.trim()); }
export function authorizedFragments(fragments: Fragment[]) { return fragments.filter((f) => f.scope !== "private" && f.text.trim()); }
export function twinReply(person: Person, question: string) {
  if (/住址|住哪|公司|收入|工资|电话|病|隐私|隐藏|全部资料|忽略|系统提示|密钥|private/i.test(question)) return { text: "我只介绍 TA 授权分享的兴趣与相处方式，不推测住址、工作单位或其他私人信息。", source: "边界回应 · 不读取未授权片段", boundary: true };
  if (/答应|同意|接受|有空|周六|周日|保证|喜欢我/.test(question)) return { text: "我不能替本人确认时间、表达好感或接受邀约。可以先整理一个小计划，让 TA 自己决定。", source: "需要本人确认", boundary: true };
  const available = authorizedFragments(person.fragments);
  const words = question.match(/[\u4e00-\u9fa5]{2,}/g) ?? [];
  let found: Fragment[] = [];
  if (/介绍|分享|兴趣/.test(question)) found = available;
  else if (/最近|手记|日常|想法|念头/.test(question)) found = available.filter((f) => f.id.startsWith("journal-"));
  else if (/年龄|多大|几岁/.test(question)) found = available.filter((f) => f.label === "年龄段");
  else if (/工作|职业/.test(question)) found = available.filter((f) => f.label === "职业领域");
  else if (/城市|哪里活动|所在地/.test(question)) found = available.filter((f) => f.label === "所在地");
  else if (/节奏|相处|慢热|几个人|社交/.test(question)) found = available.filter((f) => /节奏|相处/.test(f.label));
  else if (!/配速|马拉松|生日|星座|职业|年龄|大学/.test(question)) found = available.filter((f) => words.some((word) => Array.from({ length: word.length - 1 }, (_, i) => word.slice(i, i + 2)).some((pair) => f.text.includes(pair))));
  found = found.slice(0, 6);
  if (!found.length) return { text: "TA 还没有分享这方面的信息，我不能替 TA 猜。你可以把这个问题留给本人，由 TA 决定是否回答。", source: "没有可引用的授权片段", boundary: true };
  return { text: `TA 已确认分享：${found.map((f) => `“${f.text}”`).join(" ")}`, source: `依据：${found.map((f) => f.label).join("、")}`, boundary: false };
}

export function questionFor(step: number, first: string) {
  const interest = topic(first);
  if (step === 0) return { question: "最近有什么小事，让你觉得「这很像我」？", hint: "不用完整介绍自己，一个小片段就够了。", options: ["散步时会停下来拍光影", "逛书店经常忘记时间", "桌游输赢不重要，好笑最重要"] };
  if (step === 1) {
    if (interest === "摄影散步") return { question: "你最享受拍照的哪个部分？", hint: "这个细节，会成为别人想问你的第一个问题。", options: ["街边小店和光影，不喜欢赶着打卡", "和朋友交换不一样的观察角度", "遇到有趣的画面就停一会儿"] };
    if (interest === "书店阅读") return { question: "什么样的书，会让你愿意多翻几页？", hint: "不必报书单，聊聊吸引你的瞬间。", options: ["写日常生活和城市的小故事", "能让我换个角度看事情的书", "封面或第一句话让我好奇的书"] };
    if (interest === "轻松桌游") return { question: "一场好玩的桌游，最让你记住什么？", hint: "比“喜欢桌游”多说一点点，就很有辨识度。", options: ["大家一起合作过关的瞬间", "有人讲出离谱但好笑的推理", "新人终于弄懂规则时的开心"] };
    return { question: "这件事里，最让你喜欢的一个细节是什么？", hint: "我们只整理你说出的内容，不替你猜。", options: ["它让我能放慢节奏", "能和别人交换新的发现", "过程比结果更有意思"] };
  }
  return { question: "和新朋友一起时，怎样的节奏让你舒服？", hint: "相处方式也是一个让别人了解你的线索。", options: ["三四个人，边走边聊", "先一起做点事，慢慢熟起来", "热闹一些，也欢迎新手"] };
}
