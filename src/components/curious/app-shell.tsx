"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { CloudStatus } from "./cloud-status";

function Navigation() {
  const path = usePathname();
  const active = path.startsWith("/express") || path.startsWith("/interviews") || path.startsWith("/identity") ? "/express" : path === "/journal" ? "/journal" : path === "/inbox" ? "/inbox" : "/";
  return <nav className="cq-nav" aria-label="主导航">{[{ href: "/", label: "发现小伙伴", icon: "◌" }, { href: "/express", label: "表达自己", icon: "✧" }, { href: "/journal", label: "好奇手记", icon: "✎" }, { href: "/inbox", label: "消息与邀约", icon: "↗" }].map((item) => <Link key={item.href} href={item.href} aria-current={active === item.href ? "page" : undefined}><span aria-hidden="true">{item.icon}</span>{item.label}</Link>)}</nav>;
}
export function AppShell({ children }: { children: React.ReactNode }) {
  return <div id="curious-together"><div className="cq-stage"><div className="cq-app">
    <header className="cq-header"><Link href="/" className="cq-brand-link" aria-label="有点好奇首页"><span className="cq-logo" aria-hidden="true">?</span><span className="cq-brand">有点好奇</span></Link><Link href="/identity" className="cq-space-link">我的私人空间 ↗</Link></header>
    <CloudStatus />
    {children}
    <Suspense fallback={<nav className="cq-nav"><Link href="/">发现小伙伴</Link><Link href="/express">表达自己</Link><Link href="/journal">好奇手记</Link><Link href="/inbox">消息与邀约</Link></nav>}><Navigation /></Suspense>
  </div><p className="cq-foot">先有话聊，再一起出发。</p></div></div>;
}
