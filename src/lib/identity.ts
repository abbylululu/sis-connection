import "server-only";

import { createServerSupabase } from "@/lib/supabase/server";
import { z } from "zod";

type Client = Awaited<ReturnType<typeof createServerSupabase>>;

const memorySpaceSchema = z.object({
  owner_id: z.uuid(),
  version: z.number().int().nonnegative(),
  created_at: z.string(),
});

const businessTables = [
  ["interview_sessions", "id"],
  ["interview_turns", "id"],
  ["ai_jobs", "id"],
  ["user_memory_state", "owner_id"],
  ["profile_drafts", "id"],
  ["profile_snapshots", "id"],
] as const;

export type SpaceStatus = "ready" | "needs_initialization" | "needs_migration" | "unavailable";

export type PrivateSpace = {
  status: SpaceStatus;
  memoryVersion: number | null;
  createdAt: string | null;
};

export async function readPrivateSpace(supabase: Client, ownerId: string): Promise<PrivateSpace> {
  // Head-only probes never return another user's rows or aggregate counts.
  const probes = await Promise.all(
    businessTables.map(([table, key]) => supabase.from(table).select(key, { head: true }).limit(0)),
  );
  const errors = probes.flatMap(({ error }) => (error ? [error] : []));
  if (errors.length) {
    const needsMigration = errors.some(({ code }) => code === "PGRST205" || code === "42P01");
    return { status: needsMigration ? "needs_migration" : "unavailable", memoryVersion: null, createdAt: null };
  }

  const { data, error } = await supabase
    .from("user_memory_state")
    .select("version, created_at")
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (error) return { status: "unavailable", memoryVersion: null, createdAt: null };
  if (!data) return { status: "needs_initialization", memoryVersion: null, createdAt: null };

  return { status: "ready", memoryVersion: data.version, createdAt: data.created_at };
}

export async function initializePrivateSpace(supabase: Client, ownerId: string): Promise<PrivateSpace> {
  const space = await readPrivateSpace(supabase, ownerId);
  if (space.status !== "needs_initialization") return space;

  const { data, error } = await supabase.rpc("initialize_user_memory").single();
  if (error) return { status: "unavailable", memoryVersion: null, createdAt: null };
  const result = memorySpaceSchema.safeParse(data);
  if (!result.success || result.data.owner_id !== ownerId) {
    return { status: "unavailable", memoryVersion: null, createdAt: null };
  }
  return { status: "ready", memoryVersion: result.data.version, createdAt: result.data.created_at };
}
