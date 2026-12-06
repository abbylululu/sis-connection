"use client";
import { useMemo, useSyncExternalStore } from "react";
import { demoSchema, initialDemo, type DemoData } from "@/lib/curious-demo";
import { blankCloudProfile, profileContent, saveProfileSchema, type CloudSnapshot, type SaveProfile } from "@/lib/cloud-profile";

const legacyKey = "curious-sis-demo-v1";
const empty = JSON.stringify(initialDemo);
let memory: string | null = null;
type Phase = "loading" | "local" | "import" | "ready" | "saving" | "error" | "conflict";
let cloud = { phase: "loading" as Phase, message: "正在读取云端资料…", ownerId: "", revision: 0 };
const initialCloud = cloud;
let dirty = false;
let pending: SaveProfile | null = null;
let connecting: Promise<void> | null = null;
let saving: Promise<void> | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let tabId = "";
let started = false;
const listeners = new Set<() => void>();
function emit() { for (const listener of listeners) listener(); }
function status(phase: Phase, message: string) { cloud = { ...cloud, phase, message }; emit(); }
function stored(key: string) { try { return localStorage.getItem(key); } catch { return null; } }
function parse(raw: string): DemoData { try { return demoSchema.parse(JSON.parse(raw)); } catch { return structuredClone(initialDemo); } }
function snapshot() { return memory ?? stored(legacyKey) ?? empty; }
function cacheKey() {
  if (!tabId) {
    try { tabId = sessionStorage.getItem("curious-tab-id") || crypto.randomUUID(); sessionStorage.setItem("curious-tab-id", tabId); }
    catch { tabId = crypto.randomUUID(); }
  }
  return `curious-cloud-draft:${cloud.ownerId}:${tabId}`;
}
function saveCache() {
  try {
    if (cloud.ownerId) localStorage.setItem(cacheKey(), JSON.stringify({ data: profileContent(parse(snapshot())), revision: cloud.revision, dirty, pending }));
    else localStorage.setItem(legacyKey, snapshot());
    return true;
  } catch { return false; }
}
function setData(data: CloudSnapshot["data"]) { memory = JSON.stringify({ ...parse(snapshot()), ...data }); }
function startListeners() {
  if (started || typeof window === "undefined") return;
  started = true;
  window.addEventListener("storage", (event) => {
    if (!cloud.ownerId && event.key === legacyKey) { memory = null; emit(); }
    if (cloud.ownerId && event.key === "curious-cloud-saved" && event.newValue) {
      try { const signal = JSON.parse(event.newValue); if (signal.ownerId === cloud.ownerId && signal.revision > cloud.revision && !dirty && !saving) void reloadCloud(); } catch { /* Ignore unrelated storage. */ }
    }
  });
  window.addEventListener("focus", () => { if (cloud.ownerId && !dirty && !saving && cloud.phase === "ready") void reloadCloud(); });
  window.addEventListener("beforeunload", (event) => { if (dirty) { saveCache(); event.preventDefault(); } });
}
function subscribe(callback: () => void) { startListeners(); listeners.add(callback); return () => { listeners.delete(callback); }; }
export function useDemo() { const raw = useSyncExternalStore(subscribe, snapshot, () => empty); return useMemo(() => parse(raw), [raw]); }
export function useCloud() { return useSyncExternalStore(subscribe, () => cloud, () => initialCloud); }

class CloudError extends Error { constructor(public status: number, message: string) { super(message); } }
async function request<T>(url: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try { response = await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(25000), headers: { "Content-Type": "application/json", ...init.headers } }); }
  catch { throw new CloudError(0, "连接中断，尚未确认云端保存。草稿已留在此浏览器，可重试。"); }
  const body = await response.json();
  if (!response.ok) throw new CloudError(response.status, body.error?.message || "云端保存失败，请重试。");
  return body as T;
}
function onError(error: unknown) {
  status(error instanceof CloudError && error.status === 409 ? "conflict" : "error", error instanceof Error ? error.message : "保存失败，草稿仍保留。");
}
function scheduleSave() {
  if (timer) clearTimeout(timer);
  if (!cloud.ownerId || ["import", "conflict", "loading"].includes(cloud.phase)) return;
  status("saving", "正在保存到云端…");
  timer = setTimeout(() => void flush(), 500);
}
export function updateDemo(update: (data: DemoData) => DemoData): boolean {
  const before = parse(snapshot());
  const next = demoSchema.parse(update(before));
  const contentChanged = JSON.stringify(profileContent(before)) !== JSON.stringify(profileContent(next));
  if (contentChanged && ["loading", "import", "conflict"].includes(cloud.phase)) return false;
  memory = JSON.stringify(next);
  if (cloud.ownerId && contentChanged) dirty = true;
  const persisted = saveCache();
  // Demo interactions remain local, independent from the private profile document.
  try { const legacy = parse(stored(legacyKey) ?? empty); localStorage.setItem(legacyKey, JSON.stringify(cloud.ownerId ? { ...legacy, invitations: next.invitations, requests: next.requests } : next)); } catch { /* In-memory fallback. */ }
  emit();
  if (cloud.ownerId && contentChanged) scheduleSave();
  return persisted;
}
async function flush(): Promise<void> {
  if (saving) return saving;
  if (!cloud.ownerId || !dirty || cloud.phase === "conflict") return;
  saving = (async () => {
    try {
      while (dirty) {
        status("saving", "正在保存到云端…");
        pending ??= { expectedOwnerId: cloud.ownerId, expectedRevision: cloud.revision, mutationId: crypto.randomUUID(), data: profileContent(parse(snapshot())) };
        saveCache();
        const sent = pending;
        const saved = await request<CloudSnapshot>("/api/profile", { method: "PUT", body: JSON.stringify(sent) });
        if (saved.ownerId !== cloud.ownerId) throw new CloudError(409, "登录身份已变化，请重新读取资料后继续。");
        cloud = { ...cloud, revision: saved.revision };
        dirty = JSON.stringify(profileContent(parse(snapshot()))) !== JSON.stringify(sent.data);
        pending = null;
        saveCache();
        try { localStorage.setItem("curious-cloud-saved", JSON.stringify({ ownerId: saved.ownerId, revision: saved.revision, at: Date.now() })); } catch { /* Optional tab notification. */ }
        if (!dirty) status("ready", `已保存到云端 · 版本 ${saved.revision}`);
      }
    } catch (error) { saveCache(); onError(error); }
  })();
  try { await saving; } finally { saving = null; }
}
async function loadCloud(restoreDraft: boolean, offerImport: boolean) {
  const saved = await request<CloudSnapshot>("/api/profile");
  cloud = { ...cloud, ownerId: saved.ownerId, revision: saved.revision };
  if (restoreDraft) {
    try {
      const cache = JSON.parse(stored(cacheKey()) || "null");
      if (cache?.dirty) {
        const data = profileContent(cache.data);
        const attempt = cache.pending ? saveProfileSchema.parse(cache.pending) : null;
        setData(data); dirty = true; pending = attempt;
        if (attempt?.mutationId === saved.mutationId && JSON.stringify(attempt.data) === JSON.stringify(saved.data)) {
          pending = null; dirty = JSON.stringify(data) !== JSON.stringify(saved.data);
        } else if (cache.revision !== saved.revision) {
          cloud = { ...cloud, revision: cache.revision };
          status("conflict", "云端已有更新，你未保存的草稿仍保留。请备份后读取最新版本。"); return;
        }
        if (dirty) { status("ready", "正在恢复未保存的草稿…"); scheduleSave(); return; }
      }
    } catch { /* Ignore corrupt cache, never upload it. */ }
  }
  if (offerImport && saved.revision === 0 && JSON.stringify(profileContent(parse(stored(legacyKey) || empty))) !== JSON.stringify(blankCloudProfile())) {
    status("import", "云端空间已连接，等待导入本机草稿。"); return;
  }
  setData(saved.data); dirty = false; pending = null; saveCache();
  status("ready", saved.revision ? `已保存到云端 · 版本 ${saved.revision}` : "云端已连接，填写后自动保存。");
}
export async function connectCloud(): Promise<void> {
  if (connecting) return connecting;
  if (cloud.ownerId) return;
  connecting = (async () => {
    try { await loadCloud(true, true); }
    catch (error) { if (error instanceof CloudError && error.status === 401) status("local", "尚未启用云端保存"); else onError(error); }
  })();
  try { await connecting; } finally { connecting = null; }
}
export async function enableCloud() {
  status("loading", "正在建立你的私人空间…");
  try { await request("/api/auth/anonymous", { method: "POST", body: "{}" }); await loadCloud(true, true); }
  catch (error) { onError(error); }
}
export async function reloadCloud() {
  if (saving) await saving;
  status("loading", "正在读取云端版本…");
  try { await loadCloud(false, false); } catch (error) { onError(error); }
}
export async function retryCloud() { if (cloud.ownerId && dirty) { status("saving", "正在重试保存…"); await flush(); } else if (cloud.ownerId) await reloadCloud(); else await connectCloud(); }
export function importLocalDraft() {
  if (cloud.phase !== "import") return;
  const legacy = profileContent(parse(stored(legacyKey) || empty));
  setData({ ...legacy, published: false, journal: legacy.journal.map((entry) => ({ ...entry, visibility: "private", allowTwin: false })) });
  dirty = true; pending = null; saveCache(); status("ready", "已导入为私人草稿，正在保存…"); scheduleSave();
}
export function downloadDraft() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(profileContent(parse(snapshot())), null, 2)], { type: "application/json" }));
  const a = document.createElement("a"); a.href = url; a.download = "好奇画像-草稿备份.json"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
