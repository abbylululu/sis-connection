import "server-only";
import { createHash } from "node:crypto";
import { ApiError } from "@/lib/auth";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { blankCloudProfile, cloudProfileSchema, type CloudSnapshot, type SaveProfile } from "@/lib/cloud-profile";

// A manual structured draft in the existing owner-only profile_drafts table.
// Distinct discriminator and deterministic ID avoid touching interview/AI drafts.
export const PROFILE_EDITOR = "curious-profile-editor-v1";
function documentId(ownerId: string) {
  const hex = createHash("sha256").update(`${PROFILE_EDITOR}:${ownerId}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
type Row = { owner_id: string; revision: number; updated_at: string; items: unknown };
function decode(row: Row): CloudSnapshot {
  const item = Array.isArray(row.items) ? row.items[0] : undefined;
  const parsed = cloudProfileSchema.safeParse(item?.data);
  if (!parsed.success || item?.kind !== PROFILE_EDITOR || typeof item?.mutationId !== "string") throw new ApiError(503, "STORAGE_FORMAT", "云端资料格式暂时无法读取，已停止覆盖保存。");
  return { ownerId: row.owner_id, revision: row.revision, updatedAt: row.updated_at, mutationId: item.mutationId, data: parsed.data };
}
function storageFailure() { return new ApiError(503, "STORAGE_UNAVAILABLE", "暂时无法连接资料库，本地草稿仍保留，请稍后重试。"); }
export async function readProfile(ownerId: string): Promise<CloudSnapshot> {
  const { data, error } = await createAdminSupabase().from("profile_drafts").select("owner_id,revision,updated_at,items").eq("id", documentId(ownerId)).eq("owner_id", ownerId).eq("prompt_version", PROFILE_EDITOR).maybeSingle();
  if (error) throw storageFailure();
  return data ? decode(data) : { ownerId, revision: 0, updatedAt: null, mutationId: null, data: blankCloudProfile() };
}
export async function saveProfile(ownerId: string, input: SaveProfile): Promise<CloudSnapshot> {
  const current = await readProfile(ownerId);
  if (current.mutationId === input.mutationId) {
    if (JSON.stringify(current.data) === JSON.stringify(input.data)) return current;
    throw new ApiError(409, "MUTATION_REUSED", "保存请求已被使用，请重新读取云端版本。");
  }
  if (current.revision !== input.expectedRevision) throw new ApiError(409, "REVISION_CONFLICT", "另一个页面更新了资料。请保留本地草稿后读取云端版本，避免覆盖最新授权。");
  const client = createAdminSupabase();
  const values = { items: [{ kind: PROFILE_EDITOR, mutationId: input.mutationId, data: input.data }], revision: current.revision + 1, updated_at: new Date().toISOString() };
  const query = current.revision === 0
    ? client.from("profile_drafts").insert({ ...values, id: documentId(ownerId), owner_id: ownerId, status: "ready", memory_version: 0, memory_snapshot: [], prompt_version: PROFILE_EDITOR, model_id: null })
    : client.from("profile_drafts").update(values).eq("id", documentId(ownerId)).eq("owner_id", ownerId).eq("prompt_version", PROFILE_EDITOR).eq("revision", input.expectedRevision);
  const { data, error } = await query.select("owner_id,revision,updated_at,items").maybeSingle();
  if (error && error.code !== "23505") throw storageFailure();
  if (!data) {
    const latest = await readProfile(ownerId);
    if (latest.mutationId === input.mutationId && JSON.stringify(latest.data) === JSON.stringify(input.data)) return latest;
    throw new ApiError(409, "REVISION_CONFLICT", "资料刚被另一个页面修改，请读取云端版本后继续。");
  }
  return decode(data);
}
