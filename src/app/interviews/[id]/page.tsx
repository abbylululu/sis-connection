import { Suspense } from "react";
import { InterviewPanel } from "../interview-panel";

export const metadata = { title: "SIS Connection · 访谈", description: "保存回答，继续访谈，回看自己的经历与想法。" };

export default function InterviewPage({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<p style={{ padding: 32 }}>正在打开访谈…</p>}><Interview params={params} /></Suspense>;
}

async function Interview({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <InterviewPanel key={id} id={id} />;
}
