import { hasSupabaseConfig } from "@/lib/supabase/config";
import { ConnectionRequired } from "@/components/curious/connection-required";
import type { Metadata } from "next";
import { IdentityPanel } from "./identity-panel";

export const metadata: Metadata = {
  title: "有点好奇 · 我的私人空间",
  description: "建立可以恢复的身份，为访谈和记忆准备自己的私人空间。",
};

export default function IdentityPage() {
  return hasSupabaseConfig() ? <IdentityPanel /> : <ConnectionRequired />;
}
