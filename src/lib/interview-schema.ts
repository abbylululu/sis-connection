import { z } from "zod";

export const MAX_INTERVIEW_TURNS = 12;

export const createInterviewSchema = z.object({
  requestId: z.uuid(),
  title: z.string().trim().min(1).max(120),
}).strict();

export const answerSchema = z.object({
  requestId: z.uuid(),
  expectedVersion: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  answer: z.string().trim().min(1).max(8000),
}).strict();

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
};
export type FollowupJob = {
  id: string;
  status: "pending" | "running" | "succeeded" | "failed" | "cancelled";
  attempts: number;
  errorCode: string | null;
  retryable: boolean;
};
export type InterviewDetail = { session: InterviewSession; turns: InterviewTurn[]; followup: FollowupJob | null };
