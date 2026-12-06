import { JournalPage } from "@/components/curious/journal-page";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { HelloPage, InvitePage, TwinPage } from "@/components/curious/pages";
import { people } from "@/lib/curious-demo";
import { z } from "zod";
import { CloudPersonPage } from "@/components/curious/cloud-person";
export function generateStaticParams() { return [...people.flatMap((person) => ["twin", "invite", "hello", "journal"].map((action) => ({ id: person.id, action }))), { id: "self", action: "twin" }, { id: "self", action: "journal" }]; }
export default function Page({ params }: { params: Promise<{ id: string; action: string }> }) {
  return <Suspense fallback={<main className="cq-content cq-narrow"><p>正在打开这段连接…</p></main>}><Content params={params} /></Suspense>;
}
async function Content({ params }: { params: Promise<{ id: string; action: string }> }) {
  const { id, action } = await params;
  if (z.uuid().safeParse(id).success && ["twin", "journal"].includes(action)) return <CloudPersonPage key={id} id={id} action={action as "twin" | "journal"} />;
  if (!people.some((person) => person.id === id) && !(id === "self" && ["twin", "journal"].includes(action))) notFound();
  if (action === "journal") return <JournalPage key={id} ownerId={id} />;
  if (action === "twin") return <TwinPage key={id} id={id} />;
  if (action === "invite") return <InvitePage key={id} id={id} />;
  if (action === "hello") return <HelloPage key={id} id={id} />;
  notFound();
}
