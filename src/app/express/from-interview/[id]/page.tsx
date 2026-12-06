import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ImportInterviewPage } from "@/components/curious/pages";
async function Content({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  return <ImportInterviewPage key={id} id={id} />;
}
export default function Page({ params }: { params: Promise<{ id: string }> }) { return <Suspense fallback={<main className="cq-content"><p>正在准备你的故事…</p></main>}><Content params={params} /></Suspense>; }
