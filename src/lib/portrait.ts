import { z } from "zod";

export const sharingSchema = z.enum(["public", "agent", "private"]);
export type Sharing = z.infer<typeof sharingSchema>;
export const fieldKeys = ["age", "gender", "occupation", "city", "lifeStage", "activities", "topics", "socialStyle", "availability"] as const;
export type FieldKey = typeof fieldKeys[number];
const answerSchema = z.object({ values: z.array(z.string().max(80)).max(12), custom: z.string().max(1200), scope: sharingSchema });
export type ProfileAnswer = z.infer<typeof answerSchema>;
export const interestSchema = z.object({ id: z.string(), path: z.array(z.string().trim().min(1).max(40)).min(1).max(3), experience: z.string().max(60), scope: sharingSchema });
export type Interest = z.infer<typeof interestSchema>;
export const portraitSchema = z.object({ step: z.number().int().min(0).max(4), fields: z.record(z.enum(fieldKeys), answerSchema), interests: z.array(interestSchema).max(8) });
export type Portrait = z.infer<typeof portraitSchema>;
export function emptyPortrait(): Portrait {
  const blank = (): ProfileAnswer => ({ values: [], custom: "", scope: "private" });
  return { step: 0, fields: { age: blank(), gender: blank(), occupation: blank(), city: blank(), lifeStage: blank(), activities: blank(), topics: blank(), socialStyle: blank(), availability: blank() }, interests: [] };
}
// Only call after the owner confirms the complete standard profile. Keeping this
// separate from parsing protects older private answers from silent publication.
export function standardPortraitForSharing(portrait: Portrait): Portrait {
  return {
    ...portrait,
    fields: Object.fromEntries(fieldKeys.map((key) => [key, { ...portrait.fields[key], scope: "public" as const }])) as Portrait["fields"],
    interests: portrait.interests.map((interest) => ({ ...interest, scope: "public" })),
  };
}
export const journalEntrySchema = z.object({ id: z.string(), kind: z.enum(["日常碎片", "一个念头", "最近在做"]), text: z.string().trim().min(1).max(2000), tags: z.array(z.string().max(24)).max(5), visibility: z.enum(["public", "private"]), allowTwin: z.boolean(), createdAt: z.string().datetime(), updatedAt: z.string().datetime() });
export type JournalEntry = z.infer<typeof journalEntrySchema>;
type Question = { label: string; prompt: string; hint: string; options: string[]; multiple?: boolean };
export const profileQuestions: Record<FieldKey, Question> = {
  age: { label: "年龄段", prompt: "你正在哪个年龄段？", hint: "只选年龄段，不需要出生日期。", options: ["18 岁以下", "18–24 岁", "25–29 岁", "30–39 岁", "40–49 岁", "50 岁及以上"] },
  gender: { label: "性别", prompt: "你希望怎样介绍自己的性别？", hint: "可以自己描述，也可以不填写。", options: ["女性", "男性", "非二元"] },
  occupation: { label: "职业领域", prompt: "你平时主要在做什么？", hint: "描述领域就好，不需要具体单位。", options: ["在校学生", "互联网 / 科技", "设计 / 创意", "教育 / 研究", "医疗 / 健康", "商业 / 运营", "自由职业", "正在探索新方向"] },
  city: { label: "所在地", prompt: "你通常在哪座城市活动？", hint: "只到城市，不需要详细地址。", options: ["上海", "北京", "杭州", "深圳", "广州", "成都", "南京", "武汉"] },
  lifeStage: { label: "人生阶段", prompt: "现在的你，处在哪些阶段？", hint: "可以同时选择几项。只记录你认可的描述。", multiple: true, options: ["在校园里探索", "刚开始工作", "在一个领域深耕", "来到一座新城市", "探索职业转向", "照顾家庭，也想留时间给自己", "给生活留白", "尝试新的生活节奏"] },
  activities: { label: "想参加的活动", prompt: "你希望和新朋友一起做什么？", hint: "这些只是候选活动，选中后才会加入画像。", multiple: true, options: ["轻松散步", "一起运动", "看展 / 看演出", "书店 / 阅读交流", "咖啡闲聊", "桌游 / 合作游戏", "动手做点东西", "短途户外"] },
  topics: { label: "想聊的话题", prompt: "哪些话题会让你想多聊一会儿？", hint: "兴趣和想聊的话题不必完全一致。", multiple: true, options: ["日常里的小发现", "书影音", "运动与户外", "城市生活", "职业探索", "创作与表达", "学习新技能", "人生选择"] },
  socialStyle: { label: "相处方式", prompt: "怎样的相处方式让你舒服？", hint: "帮助别人理解你的节奏，不给你贴性格标签。", multiple: true, options: ["一对一慢慢聊", "三四人的小聚", "先一起做事再熟悉", "可以安静待着", "热闹一点也喜欢", "欢迎新手", "不赶行程"] },
  availability: { label: "活动节奏", prompt: "什么时间与活动长度通常比较合适？", hint: "这是一般偏好，具体邀约仍要本人确认。", multiple: true, options: ["工作日下班后", "周末白天", "周末晚上", "时间比较灵活", "先从一小时开始", "愿意留出半天"] },
};
export const interestTree: Record<string, Record<string, string[]>> = {
  "运动": { "跑步": ["城市慢跑", "越野跑", "马拉松"], "球类": ["羽毛球", "篮球", "网球", "飞盘"], "骑行": ["城市骑行", "公路骑行", "山地骑行"], "身心练习": ["瑜伽", "普拉提", "力量训练"] },
  "户外": { "徒步": ["城市周边徒步", "轻装长线", "登山"], "露营": ["轻松露营", "星空观察", "自然观察"] },
  "文化艺术": { "阅读": ["生活随笔", "文学小说", "非虚构", "科幻"], "摄影": ["街头摄影", "胶片摄影", "自然摄影"], "音乐": ["现场演出", "古典音乐", "独立音乐", "乐器练习"], "观影": ["艺术电影", "纪录片", "科幻电影"] },
  "游戏": { "桌游": ["合作桌游", "策略桌游", "轻松聚会"], "电子游戏": ["独立游戏", "合作冒险", "解谜"] },
  "生活方式": { "美食": ["烘焙", "家常烹饪", "探店"], "咖啡与茶": ["手冲咖啡", "咖啡馆漫游", "品茶"], "城市漫游": ["老街散步", "建筑观察", "逛小店"] },
  "创作": { "手作": ["陶艺", "编织", "木工"], "表达": ["写作", "绘画", "播客"] },
  "学习探索": { "科技": ["AI 应用", "编程", "科学话题"], "语言": ["口语交流", "读原版书", "文化交流"] },
};
export function answerText(answer: ProfileAnswer) { return [...answer.values, answer.custom.trim()].filter(Boolean).join("；"); }
export function portraitFragments(portrait: Portrait) {
  return [...fieldKeys.map((key) => ({ id: `portrait-${key}`, label: profileQuestions[key].label, text: answerText(portrait.fields[key]), scope: portrait.fields[key].scope })), ...portrait.interests.map((interest) => ({ id: `interest-${interest.id}`, label: "兴趣地图", text: `${interest.path.join(" → ")}${interest.experience ? ` · ${interest.experience}` : ""}`, scope: interest.scope }))].filter((fragment) => fragment.text);
}
export function publicJournal(entries: JournalEntry[]) { return entries.filter((entry) => entry.visibility === "public"); }
export function journalContext(entries: JournalEntry[]) { return entries.filter((entry) => entry.allowTwin).map((entry) => ({ id: `journal-${entry.id}`, label: `好奇手记 · ${entry.kind} · ${entry.createdAt.slice(0, 10)}`, text: entry.text, scope: "agent" as const })); }
export function coverage(portrait: Portrait) { return fieldKeys.filter((key) => answerText(portrait.fields[key])).length + Number(portrait.interests.length > 0); }
export function suggestedPreferences(interests: Interest[]) {
  const text = interests.flatMap((interest) => interest.path).join(" ");
  const activities: string[] = [], topics: string[] = [];
  if (/跑步|越野/.test(text)) { activities.push("公园轻松跑", "短距离越野体验"); topics.push("跑步路线与训练感受", "越野装备与山野见闻"); }
  if (/阅读/.test(text)) { activities.push("逛一家书店", "带一本书交换发现"); topics.push("最近读到的一句话"); }
  if (/摄影/.test(text)) { activities.push("摄影散步"); topics.push("照片背后的小故事"); }
  if (/桌游/.test(text)) { activities.push("新手友好桌游局"); topics.push("一起合作的有趣瞬间"); }
  if (/徒步|户外/.test(text)) { activities.push("周边轻徒步"); topics.push("喜欢的自然路线"); }
  if (/创作|手作/.test(text)) { activities.push("一起做一次手作"); topics.push("最近的创作灵感"); }
  return { activities, topics };
}
export const followupInputSchema = z.object({ dimension: z.enum(["interests", "lifeStage", "activities", "topics", "socialStyle", "story", "note"]), text: z.string().trim().min(12).max(1200), useModel: z.boolean() }).strict();
export type FollowupInput = z.infer<typeof followupInputSchema>;
export function localFollowup(input: Pick<FollowupInput, "dimension" | "text">) {
  if (/越野|跑步/.test(input.text)) return { question: "这段跑步经历里，最想和新朋友一起体验的是什么？", options: ["一起发现新的路线", "按舒服的节奏慢慢跑", "交换一路上的观察"] };
  if (/书|读/.test(input.text)) return { question: "这段阅读经历中，哪一个细节最想讲给别人听？", options: ["一个让我停下来的句子", "它让我换了一个观察角度", "我想听听别人的不同理解"] };
  if (input.dimension === "lifeStage") return { question: "在这个阶段，你最希望通过认识新朋友获得怎样的体验？", options: ["一起探索新的生活", "交换相似经历", "给自己一点轻松的陪伴"] };
  return { question: "你提到的这件事，哪一个具体瞬间最能让新朋友理解你？", options: ["让我愿意反复做的一个细节", "一次和别人一起的经历", "我希望下次尝试的新方式"] };
}

export function examplePortrait(id: string): Portrait {
  const portrait = emptyPortrait();
  const values: Record<string, Partial<Record<FieldKey, string[]>>> = {
    alan: { age: ["25–29 岁"], gender: ["女性"], occupation: ["设计 / 创意"], city: ["上海"], lifeStage: ["来到一座新城市"], activities: ["摄影散步", "咖啡闲聊"], topics: ["老街与城市故事"], socialStyle: ["三四人的小聚", "不赶行程"], availability: ["周末白天"] },
    xiaoman: { age: ["25–29 岁"], occupation: ["教育 / 研究"], city: ["上海"], lifeStage: ["在一个领域深耕"], activities: ["书店 / 阅读交流"], topics: ["生活随笔", "人生选择"], socialStyle: ["可以安静待着"], availability: ["周末白天"] },
    mumu: { age: ["30–39 岁"], occupation: ["互联网 / 科技"], city: ["上海"], lifeStage: ["尝试新的生活节奏"], activities: ["桌游 / 合作游戏"], topics: ["合作游戏中的有趣瞬间"], socialStyle: ["欢迎新手", "三四人的小聚"], availability: ["周末晚上"] },
  };
  for (const key of fieldKeys) if (values[id]?.[key]) portrait.fields[key] = { values: values[id][key]!, custom: "", scope: "public" };
  const paths: Record<string, string[]> = { alan: ["文化艺术", "摄影", "街头摄影"], xiaoman: ["文化艺术", "阅读", "生活随笔"], mumu: ["游戏", "桌游", "合作桌游"] };
  if (paths[id]) portrait.interests = [{ id: `${id}-interest`, path: paths[id], experience: "长期喜欢", scope: "public" }];
  return portrait;
}
export function exampleJournal(id: string): JournalEntry[] {
  const texts: Record<string, string> = { alan: "今天在老街看见一块手写招牌，漆已经掉了一半。我站在那里看了好久，想知道这家店以前是什么样子。", xiaoman: "读到一句话，忽然想起以前租住的小房间。下次逛书店，想和朋友交换一本与某段生活有关的书。", mumu: "今天教朋友玩合作桌游，大家为了一个离谱的计划笑了好久。喜欢这种一起想办法的感觉。" };
  return texts[id] ? [{ id: `${id}-note`, kind: "日常碎片", text: texts[id], tags: [], visibility: "public", allowTwin: true, createdAt: "2026-12-06T03:00:00.000Z", updatedAt: "2026-12-06T03:00:00.000Z" }] : [];
}
