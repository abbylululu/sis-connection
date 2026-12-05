import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) {
  console.error('尚未配置：请填写 .env.local 中的 URL 和 publishable key。');
  process.exit(1);
}
if (!key.startsWith('sb_publishable_')) {
  console.error('密钥类型不正确：仅接受 publishable key。');
  process.exit(1);
}
function explain(error, phase) {
  const code = error?.code;
  if (code === 'PGRST205' || code === '42P01') {
    return `${phase}失败：找不到 public.test_messages。请在对应 Supabase 项目的 SQL Editor 执行 supabase/setup.sql。`;
  }
  if (code === '42501') return `${phase}失败：权限不足。请确认已执行 setup.sql 中的 GRANT 和 RLS 策略。`;
  return `${phase}失败：请检查网络、publishable key 和建表脚本。未输出连接信息。`;
}
let phase = '写入';
try {
  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const content = `Connection check ${new Date().toISOString()} ${crypto.randomUUID()}`;
  const { data: inserted, error: insertError } = await client.from('test_messages')
    .insert({ content }).select('id, content').single().abortSignal(AbortSignal.timeout(15000));
  if (insertError || !inserted) {
    console.error(explain(insertError, phase));
    process.exitCode = 1;
  } else {
    console.log('PASS：写入一条独立测试记录。');
    phase = '读取（记录已写入，请勿重复提交）';
    const { data, error } = await client.from('test_messages').select('id, content')
      .eq('id', inserted.id).single().abortSignal(AbortSignal.timeout(15000));
    if (error || data?.content !== content) {
      console.error(explain(error, phase));
      process.exitCode = 1;
    } else {
      console.log('PASS：重新读取该记录，内容一致。');
      console.log('数据库真实读写验证完成（保留一条测试记录供页面确认）。');
    }
  }
} catch {
  console.error(`${phase}验证失败：检查 URL 格式或网络连接；未输出连接信息。`);
  process.exitCode = 1;
}
