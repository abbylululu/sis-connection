# SIS Connection

用于验证 Next.js TypeScript → Supabase 数据库 → GitHub → Vercel 部署的通用测试项目。

## 项目地址

- 线上测试页：https://sis-connection.vercel.app
- GitHub：https://github.com/abbylululu/sis-connection
- Vercel：https://vercel.com/lululumi/sis-connection

Vercel 已连接 GitHub 仓库，推送 `main` 分支会触发生产部署。Production 和 Preview 的 Supabase 公开连接配置已在 Vercel 单独设置。

## 本地配置

1. `npm install`。
2. 复制 `.env.example` 为 `.env.local`（已有文件不要覆盖）。
3. 在 Supabase 项目 Connect / API Keys 中复制 Project URL 和 publishable key，填入 `.env.local`。
4. 在该项目的 SQL Editor 中执行 `supabase/setup.sql`。
5. `npm run check:db`：真实插入一条测试消息并按 ID 重新读取，验证内容一致。
6. `npm run dev`，打开 http://localhost:3000，写入消息并刷新页面验证持久化。

环境变量：

```env
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
```

只使用 `sb_publishable_` 开头的 publishable key。不要填写 secret、service_role 或数据库密码。
`.env.local` 被 Git 忽略；`.env.example` 只包含变量名，可以提交。

## 验证

```bash
npm run lint
npm run build
npm run check:db
```

构建成功只说明代码可部署，不代表数据库已连接。`check:db` 需要真实配置和已创建的数据表。

## GitHub 和 Vercel

1. 在 GitHub 创建空仓库，连接本地仓库并推送。
2. Vercel Dashboard → Add New → Project，导入该仓库。
3. 在部署前添加上述两项环境变量（Production 和 Preview 按需勾选）。
4. 保持 Next.js 默认构建设置并部署。后续修改环境变量需要重新部署。
5. 打开线上地址，写入唯一消息，刷新确认仍存在；本地点击“重新读取”，确认出现同一条消息。

若命令行直连 Vercel 超时，而系统代理端口确认为 7897，可仅对单次命令指定：

```bash
HTTPS_PROXY=http://127.0.0.1:7897 HTTP_PROXY=http://127.0.0.1:7897 vercel login
```

也可以直接用已登录的 Vercel Dashboard 完成部署。

## 测试表的范围

`test_messages` 启用了 RLS，仅为 `anon` 角色增加 SELECT / INSERT 策略。这是允许公开读取和插入的连接测试表，不要存放敏感信息。项目不包含用户登录或参赛业务。测试结束后可在 Supabase 中删除该测试表或收紧策略。

如果 macOS 文件监听报错 `unable to start FSEvent stream`，可以运行 `npm run dev:compat`，使用 webpack 和轮询启动本地开发服务。
