import type { Metadata } from "next";
import "./globals.css";
import { Geist } from "next/font/google";
import { cn } from "@/lib/utils";

const geist = Geist({subsets:['latin'],variable:'--font-sans'});

export const metadata: Metadata = {
  title: "SIS Connection · 连接测试",
  description: "Next.js、Supabase 与 Vercel 的数据库读写验证。",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="zh-CN" className={cn("font-sans", geist.variable)}><body>{children}</body></html>;
}
