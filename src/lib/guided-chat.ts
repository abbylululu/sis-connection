import { z } from "zod";
import { answerText, emptyPortrait, fieldKeys, profileQuestions, type FieldKey, type Portrait } from "./portrait.ts";
import type { InterviewDetail, InterviewTurn } from "./interview-schema.ts";

export type ChatDimension = FieldKey | "interests";
const dimensions = ["interests", ...fieldKeys] as const;
export const guidedPromptSchema = z.object({ id: z.string().min(1).max(100), dimension: z.enum(dimensions), label: z.string().min(1).max(80), question: z.string().min(1).max(500), options: z.array(z.string().min(1).max(100)).min(1).max(12), multiple: z.boolean(), hint: z.string().max(300), source: z.enum(["model", "rule"]).optional() }).strict();
export type GuidedPrompt = z.infer<typeof guidedPromptSchema>;
export const guidedEnvelopeSchema = z.object({ kind: z.literal("curious-guided-answer-v1"), promptId: z.string().max(100), dimension: z.enum(dimensions), question: z.string().min(1).max(500), selected: z.array(z.string().max(100)).max(6), note: z.string().max(120), skipped: z.boolean(), modelConsent: z.boolean().optional(), nextPrompt: guidedPromptSchema.optional(), modelOutcome: z.enum(["model", "rule", "fallback", "complete"]).optional() }).strict();
const envelopeSchema = guidedEnvelopeSchema;
export type GuidedAnswer = z.infer<typeof envelopeSchema>;
export const guidedInputSchema = z.object({ promptId: z.string().min(1).max(100), selected: z.array(z.string().max(100)).max(6), note: z.string().trim().max(120), skipped: z.boolean(), modelConsent: z.boolean().optional() }).strict();
export type GuidedInput = z.infer<typeof guidedInputSchema>;
export function decodeGuidedAnswer(raw: string): GuidedAnswer | null {
  try { const value = envelopeSchema.safeParse(JSON.parse(raw)); return value.success ? value.data : null; } catch { return null; }
}
export function guidedAnswerText(answer: GuidedAnswer) { return answer.skipped ? "这次先跳过" : [...answer.selected, answer.note].filter(Boolean).join("；"); }
const preferred: ChatDimension[] = ["interests", "activities", "topics", "socialStyle", "lifeStage", "availability", "city", "occupation", "age", "gender"];
function fixedPrompt(dimension: ChatDimension): GuidedPrompt {
  if (dimension === "interests") return { id: "interests", dimension, label: "兴趣地图", question: "最近哪件事，让你有点想投入其中？", options: ["跑步 / 越野", "阅读 / 逛书店", "摄影 / 城市漫游", "桌游 / 合作游戏", "手作 / 创作", "音乐 / 看演出"], multiple: true, hint: "选 1–6 项即可；也可以用几个字说说其他兴趣。" };
  const source = profileQuestions[dimension];
  return { id: dimension, dimension, label: source.label, question: source.prompt, options: source.options, multiple: Boolean(source.multiple), hint: `${source.hint} 不想回答可跳过。` };
}
function keywordPrompt(text: string, used: Set<ChatDimension>): GuidedPrompt | null {
  const branches: { test: RegExp; dimension: ChatDimension; id: string; question: string; options: string[] }[] = [
    { test: /越野|跑步|运动/, dimension: "activities", id: "running-activities", question: "说到跑步，你更想和新朋友一起体验哪一种？", options: ["公园轻松跑", "短距离越野体验", "按自己的节奏边跑边聊", "先散步认识一下"] },
    { test: /书|阅读/, dimension: "topics", id: "reading-topics", question: "说到阅读，你最想和新朋友交换哪一种发现？", options: ["最近读到的一句话", "一本书和我的生活", "城市与生活随笔", "听听不同的理解"] },
    { test: /摄影|照片|拍|漫游|散步/, dimension: "topics", id: "walking-topics", question: "沿途的哪些发现，会让你想和别人聊一聊？", options: ["街头的光影", "老店与招牌的故事", "一张照片背后的经历", "城市里喜欢的小地方"] },
    { test: /桌游|合作|游戏/, dimension: "socialStyle", id: "games-social", question: "一起玩的时候，怎样的氛围会让你自在？", options: ["欢迎新手，慢慢讲规则", "三四个人的小聚", "一起合作比输赢重要", "热闹一点也喜欢"] },
    { test: /创作|手作|画|写/, dimension: "activities", id: "creative-activities", question: "围绕创作，你想和新朋友一起做哪件小事？", options: ["一起体验手作", "带一件作品交换灵感", "找个地方安静创作", "互相分享最近的小尝试"] },
    { test: /新城市|刚开始|探索|转向/, dimension: "topics", id: "new-stage-topics", question: "在这个新阶段，哪类话题会让你愿意多聊一点？", options: ["适应一座新城市", "职业探索", "学习新技能", "给生活找到新节奏"] },
    { test: /跑|书|漫游|散步|创作|音乐|演出/, dimension: "socialStyle", id: "interest-social", question: "一起做喜欢的事时，你希望怎样慢慢熟起来？", options: ["先一起做事再聊天", "一对一慢慢聊", "三四人的小聚", "可以安静待着，不必一直说话"] },
  ];
  const branch = branches.find((entry) => !used.has(entry.dimension) && entry.test.test(text));
  return branch ? { id: branch.id, dimension: branch.dimension, question: branch.question, options: branch.options, label: fixedPrompt(branch.dimension).label, multiple: true, hint: "顺着你刚才提到的关键词继续聊；选项只是建议，由你决定。" } : null;
}
export function nextGuidedPrompt(detail: InterviewDetail, portrait: Portrait = emptyPortrait()): GuidedPrompt | null {
  if (detail.session.status === "completed" || detail.turns.length >= 3) return null;
  const previous = detail.turns.map((turn) => decodeGuidedAnswer(turn.answer));
  const used = new Set(previous.flatMap((entry) => entry ? [entry.dimension] : []));
  const last = previous.at(-1);
  // Persisted prompts take precedence over recomputing from a changed profile.
  // Refreshes and replays must show the same question and validate the same choices.
  if (last?.nextPrompt) return last.nextPrompt;
  const lastText = last ? last.skipped ? "" : guidedAnswerText(last) : detail.turns.at(-1)?.answer ?? "";
  const branched = keywordPrompt(lastText, used);
  const missing = preferred.filter((dimension) => !used.has(dimension) && (dimension === "interests" ? portrait.interests.length === 0 : !answerText(portrait.fields[dimension])));
  const prompt = branched ?? fixedPrompt(missing[0] ?? preferred.find((dimension) => !used.has(dimension)) ?? "socialStyle");
  return { ...prompt, id: `${detail.turns.length + 1}:${prompt.id}` };
}
export function encodeGuidedAnswer(prompt: GuidedPrompt, input: GuidedInput): string {
  if (input.promptId !== prompt.id) throw new Error("问题已经更新，请重新读取后选择。");
  if (new Set(input.selected).size !== input.selected.length || input.selected.some((value) => !prompt.options.includes(value))) throw new Error("请选择当前问题提供的选项。");
  if (!prompt.multiple && input.selected.length > 1) throw new Error("这道题请选择一个选项。");
  if (input.skipped && (input.selected.length || input.note)) throw new Error("跳过的问题不能同时提交回答。");
  if (!input.skipped && !input.selected.length && !input.note) throw new Error("选一项或补充几个字，也可以先跳过。");
  return JSON.stringify({ kind: "curious-guided-answer-v1", promptId: prompt.id, dimension: prompt.dimension, question: prompt.question, selected: input.selected, note: input.note, skipped: input.skipped, modelConsent: Boolean(input.modelConsent) } satisfies GuidedAnswer);
}
export function sameGuidedInput(saved: GuidedAnswer, input: GuidedInput) {
  return saved.promptId === input.promptId && JSON.stringify(saved.selected) === JSON.stringify(input.selected) && saved.note === input.note && saved.skipped === input.skipped && Boolean(saved.modelConsent) === Boolean(input.modelConsent);
}
export function missingProfileDimensions(portrait: Portrait): ChatDimension[] {
  return preferred.filter((dimension) => dimension === "interests" ? portrait.interests.length === 0 : !answerText(portrait.fields[dimension]));
}
export function presentTurn(turn: InterviewTurn): InterviewTurn {
  const value = decodeGuidedAnswer(turn.answer);
  return value ? { ...turn, question: value.question, answer: guidedAnswerText(value), guided: value } : turn;
}
export function presentInterview(detail: InterviewDetail, portrait: Portrait = emptyPortrait()): InterviewDetail {
  return { ...detail, turns: detail.turns.map(presentTurn), prompt: nextGuidedPrompt(detail, portrait) };
}

// Called only after the owner selects answers to add. Copy stated facts; never
// infer a profession, city or personality from a keyword in an unrelated answer.
export function profileFromGuidedTurns(portrait: Portrait, turns: InterviewTurn[]): Portrait {
  const next = structuredClone(portrait);
  next.step = 4;
  const interestPaths: Record<string, string[]> = {
    "跑步 / 越野": ["运动", "跑步"], "阅读 / 逛书店": ["文化艺术", "阅读"],
    "摄影 / 城市漫游": ["文化艺术", "摄影"], "桌游 / 合作游戏": ["游戏", "桌游"],
    "手作 / 创作": ["创作", "手作"], "音乐 / 看演出": ["文化艺术", "音乐"],
  };
  for (const turn of turns) {
    const answer = turn.guided;
    if (!answer || answer.skipped) continue;
    if (answer.dimension === "interests") {
      answer.selected.forEach((value, index) => {
        const path = interestPaths[value];
        if (!path || next.interests.length >= 8 || next.interests.some((entry) => entry.path.join("/") === path.join("/"))) return;
        next.interests.push({ id: `chat-${turn.id}-${index}`, path, experience: "", scope: "private" });
      });
      // Free text about interests remains in the selected story fragment. It is
      // not coerced into an invented hierarchy or experience level.
      continue;
    }
    const field = next.fields[answer.dimension];
    if (answer.selected.length) field.values = profileQuestions[answer.dimension].multiple ? [...new Set([...field.values, ...answer.selected])].slice(0, 12) : [...answer.selected];
    if (answer.note) field.custom = [field.custom, answer.note].filter(Boolean).join("；").slice(0, 1200);
  }
  return next;
}
