# 本地打开

项目当前位于 `E:\Codex\2026-12-05\archive-x20\outputs\sis-connection`，源代码、依赖、私有配置与构建文件均在 E 盘。

在 PowerShell 执行：

```powershell
cd E:\Codex\2026-12-05\archive-x20\outputs\sis-connection
npm.cmd run dev
```

打开 http://127.0.0.1:3000 。也可以双击本项目内的 `start-local.cmd`。当前机器已有依赖；别人拿到不含依赖的源码包后，先执行 `npm.cmd ci`。

需要稳定演示时，先停止开发服务，再执行：

```powershell
npm.cmd run build
npm.cmd run start -- --hostname 127.0.0.1
```

`.env.local` 需包含 `NEXT_PUBLIC_SUPABASE_URL`、`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`、`SUPABASE_SECRET_KEY` 和 `DEEPSEEK_API_KEY`。Secret 与模型密钥只能在服务器使用，不能加 `NEXT_PUBLIC_` 前缀。你的本机配置已迁移；分享包不会包含它。

同一 Supabase 项目的既有两份迁移已应用，不需要重复运行。新建 Supabase 项目时，按 README 的原始建表与匿名登录步骤配置。

先在页面顶部启用云端保存。检测到旧本机草稿时，选择导入；导入后默认不公开。顶部明确显示保存中、已保存、失败或版本冲突。匿名身份依靠当前浏览器 Cookie，暂未实现跨设备找回。

主要入口：首页“发现小伙伴”；`/express` 固定十维画像；`/journal` 好奇手记；`/interviews` 聊聊我；`/people/self/twin` 我的小知；`/identity` 私人空间。真实模型推荐使用已公开的真实用户，虚构示例仍单独标注。详见 [云端与 AI 功能说明](CLOUD-AND-AI.md)。

验证命令：`npm.cmd run lint`、`node --test tests/*.test.mjs`、`npm.cmd run build`。服务启动后执行 `node --env-file=.env.local scripts/check-profile-api.mjs` 可真实验证数据库及三处模型调用；该脚本会创建并删除临时测试账号，并产生少量模型调用费用。

源码最初来自 GitHub 的 ZIP 快照，分享包不包含 `.git` 目录。当前改动未推送 GitHub，也未更新原 Vercel 站点。
