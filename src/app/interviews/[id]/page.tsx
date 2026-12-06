import { Suspense } from "react";
import { InterviewPanel } from "../interview-panel";

export const metadata = { title: "有点好奇 · 和小知聊聊我", description: "轻松选择，顺着关键词补充自己的画像。" };

export default function InterviewPage({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<p style={{ padding: 32 }}>正在打开这次聊天…</p>}><Interview params={params} /></Suspense>;
}

async function Interview({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <InterviewPanel key={id} id={id} />;
}
