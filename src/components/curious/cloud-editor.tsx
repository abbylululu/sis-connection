"use client";
import Link from "next/link";
import { useCloud } from "./demo-store";

// Only owner editing waits for an authoritative snapshot. Navigation, public
// profiles and conversations remain usable while storage is connecting.
export function CloudEditor({ children }: { children: React.ReactNode }) {
  const cloud = useCloud();
  const blocked = ["loading", "import", "conflict"].includes(cloud.phase);
  return <>{blocked && <main className="cq-content cq-narrow"><h1>你的资料，先安全接上。</h1><p className="cq-note" role="status">{cloud.phase === "loading" ? "正在读取资料，连接完成后就能继续编辑。你也可以先去发现小伙伴。" : cloud.phase === "import" ? "发现了旧版草稿，请先在上方选择导入，或使用云端画像。" : "另一页面更新了资料，请先在上方备份草稿并读取最新版本，避免覆盖你的内容。"}</p><div className="cq-actions"><Link className="cq-button" href="/">先去发现小伙伴</Link><Link className="cq-button" href="/interviews">和小知聊聊我</Link></div></main>}<div hidden={blocked}>{children}</div></>;
}
