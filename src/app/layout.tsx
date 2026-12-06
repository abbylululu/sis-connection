import type { Metadata } from "next";
import "./globals.css";
import "./curious.css";
import { AppShell } from "@/components/curious/app-shell";

export const metadata: Metadata = {
  title: "curious · 有点好奇 · 先有话聊，再一起出发",
  description: "从一个小故事开始认识彼此。轻松表达自己，带着好奇去见面。",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="zh-CN"><body><AppShell>{children}</AppShell></body></html>;
}
