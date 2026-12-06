"use client";
import { useEffect } from "react";
import Link from "next/link";
import { connectCloud, downloadDraft, enableCloud, importLocalDraft, reloadCloud, retryCloud, useCloud } from "./demo-store";

export function CloudStatus() {
  const cloud = useCloud();
  useEffect(() => { void connectCloud(); }, []);
  return <aside className="cq-cloud-status" aria-live="polite" data-cloud-state={cloud.phase}>
    <span>{cloud.message}</span>
    {cloud.phase === "local" && <button className="cq-button cq-quiet" onClick={() => void enableCloud()}>启用云端保存</button>}
    {cloud.phase === "import" && <><p>检测到旧版本的本机资料。导入后先作为私人草稿，重新确认展示范围再公开。</p><button className="cq-button" onClick={() => importLocalDraft()}>导入本机画像和手记</button><button className="cq-button cq-quiet" onClick={() => void reloadCloud()}>使用云端空白画像</button></>}
    {cloud.phase === "error" && <button className="cq-button" onClick={() => void retryCloud()}>重试保存 / 连接</button>}
    {cloud.phase === "conflict" && <button className="cq-button" onClick={() => { downloadDraft(); void reloadCloud(); }}>备份此页草稿并读取云端版本</button>}
    {["error", "conflict"].includes(cloud.phase) && <button className="cq-button cq-quiet" onClick={() => downloadDraft()}>下载草稿备份</button>}
    {cloud.ownerId && <Link className="cq-text-link" href={`/people/${cloud.ownerId}`}>我的公开名片 ↗</Link>}
    {cloud.phase === "local" && <p>暂存于此浏览器。启用后，画像与手记会保存到你的私人空间，只有授权内容可被他人查看。</p>}
  </aside>;
}
