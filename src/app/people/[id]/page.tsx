import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ProfilePage } from "@/components/curious/pages";
import { people } from "@/lib/curious-demo";
import { z } from "zod";
import { CloudPersonPage } from "@/components/curious/cloud-person";
export function generateStaticParams() { return [...people.map((person) => ({ id: person.id })), { id: "self" }]; }
export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<main className="cq-content cq-narrow"><p>正在打开这张好奇名片…</p></main>}><Content params={params} /></Suspense>;
}
async function Content({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (z.uuid().safeParse(id).success) return <CloudPersonPage id={id} />;
  if (id !== "self" && !people.some((person) => person.id === id)) notFound();
  return <ProfilePage id={id} />;
}
