import { hasSupabaseConfig } from "@/lib/supabase/config";
import { ConnectionRequired } from "@/components/curious/connection-required";
import { InterviewList } from "./interview-list";

export const metadata = { title: "有点好奇 · 聊聊我", description: "选几个答案，让小知多认识你一点。" };

export default function InterviewsPage() {
  return hasSupabaseConfig() ? <InterviewList /> : <ConnectionRequired />;
}
