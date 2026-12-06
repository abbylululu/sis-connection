import { z } from "zod";
import { guidedInputSchema, type GuidedAnswer, type GuidedPrompt } from "./guided-chat.ts";

export const createInterviewSchema = z.object({
  requestId: z.uuid(),
  title: z.string().trim().min(1).max(120).default("聊聊我"),
}).strict();

export const answerSchema = z.object({
  requestId: z.uuid(),
  expectedVersion: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  answer: z.string().trim().min(1).max(8000).optional(),
  guided: guidedInputSchema.optional(),
}).strict().refine((value) => Boolean(value.answer) !== Boolean(value.guided), "只提交一种回答格式");

export const completeSchema = z.object({
  expectedVersion: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
}).strict();

export type InterviewSession = {
  id: string;
  title: string;
  initial_question: string;
  status: "active" | "completed";
  version: number;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
};
export type InterviewTurn = {
  id: string;
  client_request_id: string;
  turn_no: number;
  question: string;
  answer: string;
  next_question: string | null;
  created_at: string;
  guided?: GuidedAnswer;
};
export type InterviewDetail = { session: InterviewSession; turns: InterviewTurn[]; prompt?: GuidedPrompt | null };
