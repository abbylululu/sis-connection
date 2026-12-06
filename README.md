# SIS Connection

基于 Next.js、Supabase 和 Vercel，逐步实现多会话 AI 访谈、分层记忆与用户批准的画像。首页保留数据库连接测试入口。

## MVP 第 1 步：身份与私人空间

本步骤提供 `/identity` 验收页、可恢复的匿名身份、服务端身份验证，以及六张按用户隔离的业务表。后续步骤再接入多会话访谈、分层记忆和画像。原有首页和 `test_messages` 继续用于连接测试。

配置顺序：

1. 在本项目 Supabase Dashboard → Authentication → Sign In / Providers 中确认允许新用户注册，并开启 Anonymous sign-ins。匿名登录后的数据库角色为 `authenticated`。
2. 在 SQL Editor 执行 `supabase/migrations/202612060001_identity_memory_schema.sql` 一次。迁移使用事务，创建六张新业务表，不修改连接测试表；重复执行会报表已存在，整次事务回滚。
3. 在 SQL Editor 执行 `supabase/tests/001_identity_rls.sql`。测试使用合成记录检查六表隔离、受限写入、父子归属及唯一约束，最后回滚所有测试数据。
4. 启动 `npm run dev:compat`，打开 http://127.0.0.1:3000/identity。点击“建立我的身份”，确认私人空间已准备好。
5. 刷新、关闭并重新打开本页，确认身份编号保持一致。无痕窗口建立的身份应有不同编号。
6. 保持本地服务运行，执行 `npm run check:identity`，检查真实 Cookie 恢复、重复初始化、两个用户的数据库隔离、伪造所有者与直接写入拒绝。脚本会创建两个匿名测试身份和各自的空记忆空间。自定义端口可设置 `IDENTITY_TEST_ORIGIN=http://127.0.0.1:3001`。

身份记录保存在 Supabase 的 `auth.users` 中，恢复匿名身份的会话凭证通过 Cookie 保存在当前浏览器。清除浏览器数据、退出登录或换设备后，数据库中的记录仍在，但当前匿名登录流程无法找回该身份。服务端每次通过 Supabase 验证身份，不信任请求体或查询参数中的用户 ID。所有身份接口返回 `private, no-store`。业务表仅向本人开放读取，系统字段的修改通过受限事务函数开放；第 1 步提供幂等初始化本人空记忆空间的 `initialize_user_memory()`。

代码检查：`npm run lint`、`npx tsc --noEmit`、`npm run build`。完成本步骤验收后再实施第 2 步。

当前验收状态（2026-12-06）：六表迁移已应用到 `sis-connect`，事务回滚的 SQL 权限测试已通过。经用户确认，匿名登录已开启；使用两个真实匿名测试身份完成 Cookie 恢复、重复初始化、双用户隔离、伪造所有者及直接写入拒绝检查，全部通过。用户已验收第 1 步，并授权实施第 2 步。独立验收服务地址为 http://127.0.0.1:3001/identity。

本机访问 Google Fonts 需要代理，Turbopack 的 CSS 处理还遇到了端口权限限制。本次生产构建使用 `HTTPS_PROXY=http://127.0.0.1:7897 HTTP_PROXY=http://127.0.0.1:7897 npm run build -- --webpack` 验证通过。该代理用于构建下载字体；验收服务通过 `NODE_USE_ENV_PROXY=0 npm run start -- --hostname 127.0.0.1 --port 3001` 直连 Supabase，避免运行时继承不稳定的本机代理连接。其他环境按实际网络配置启动。

身份服务将网络不可达、匿名登录关闭、限流和上游故障分别返回明确错误码；服务端 Supabase 客户端为单次请求设置 12 秒总预算，页面请求设置 20 秒超时。网络故障不会替换已有身份，也不会自动重试创建匿名账号。`npm run test:auth` 覆盖错误分类、取消与超时处理；需要支持直接运行 TypeScript 的 Node.js 版本（本机为 Node.js 26）。

## MVP 第 2 步：多场访谈与原始问答保存

`/identity` 的私人空间提供“进入我的访谈”入口，也可直接打开 http://127.0.0.1:3001/interviews。每场访谈有独立链接、标题、状态和问答记录，列表展示最近 50 场。当前使用三道固定问题，AI 追问在第 3 步接入。已保存的问答是分层记忆中的情节记忆；本步骤不生成语义记忆或画像。

数据库配置：在第 1 步之后执行 `supabase/migrations/202612060002_interview_persistence.sql` 一次。它增加访谈创建请求编号和四个限定本人访问的函数：`create_interview`、`read_interview`、`append_interview_answer`、`complete_interview`。不开放直接表写入，也不改变已有业务记录。

创建和回答保存使用请求 UUID 防重，重试同一请求不会多建访谈或多存回答；同一个请求编号换内容会报冲突。回答与会话版本在同一事务内保存，行锁和预期版本防止多页面覆盖。服务端从已保存的问题链确定当前题目，请求体不能指定 owner、问题或下一题。至少保存一条回答后可结束访谈；已结束的访谈只供回看，重复结束保持原结果。保存超时后可重试相同内容或重新读取确认，未保存的文字只保留在当前页面。

接口均验证 Cookie 身份并返回 `private, no-store`：

- `GET /api/interviews`：本人最近 50 场访谈。
- `POST /api/interviews`：`{ requestId, title }` 创建访谈。
- `GET /api/interviews/:id`：读取本人的访谈和有序问答。
- `POST /api/interviews/:id/answers`：`{ requestId, expectedVersion, answer }` 保存回答。
- `POST /api/interviews/:id/complete`：`{ expectedVersion }` 结束访谈。

验收步骤：

1. 新建一场访谈，保存第一条回答，刷新页面，确认回答和下一题都恢复。
2. 返回列表再新建一场访谈，确认两场访谈分别保存，没有混入彼此的回答。
3. 回到第一场继续回答，点击“结束本次访谈”，确认列表标记为已结束，重新打开仍可回看。
4. 两个页面打开同一场进行中的访谈，一个页面保存后，另一个页面保存应提示重新读取，避免旧版本覆盖。

验证：SQL Editor 运行 `supabase/tests/002_interview_persistence.sql`，覆盖多场恢复、防重、版本冲突、结束后锁定、越权读写与未登录拒绝，全部合成数据在事务结束时回滚。`npm run check:interview-api` 检查未登录、跨站、伪造字段和无效参数，不创建账号或数据；可用 `INTERVIEW_TEST_ORIGIN` 指定服务地址。代码检查使用 `npm run lint`、`npx tsc --noEmit`、`npm run test:auth` 和生产构建。

第 2 步已完成验收，用户已授权实施第 3 步。此前的 SQL 测试 `002_interview_persistence.sql` 适用于第 2 步迁移后的固定问题流程；应用第 3 步后，使用下面的 `003_ai_followups.sql` 验证新流程。

## MVP 第 3 步：工作记忆与 DeepSeek 追问

模型通过 `@ai-sdk/deepseek` **直连** `https://api.deepseek.com/v1`，不使用 Vercel AI Gateway。默认模型为 `deepseek-flash`，关闭思考模式，使用 JSON 输出及 Zod 校验。可通过服务端 `INTERVIEW_MODEL_ID` 指定兼容的 DeepSeek chat 模型；当前模型名及 JSON 能力见 [DeepSeek 官方文档](https://api-docs.deepseek.com/) 和 [JSON Output](https://api-docs.deepseek.com/guides/json_mode/)。

本地 `.env.local` 需要 `DEEPSEEK_API_KEY` 和 `SUPABASE_SECRET_KEY`；它们只供服务端使用，不得加 `NEXT_PUBLIC_` 前缀、返回浏览器、写入日志或提交 Git。Supabase secret key 可绕过 RLS，因此仅在身份和会话归属已验证后调用两个专用 AI 事务函数，不附带浏览器 Cookie。部署到 Vercel 时也需要单独配置这两个服务端环境变量；本地配置不会随 Git 推送上传。

按顺序应用 `supabase/migrations/202612060003_ai_followups.sql` 一次，然后在 SQL Editor 执行 `supabase/tests/003_ai_followups.sql`。测试用合成用户和数据检查任务恢复及权限，最后全部回滚，不创建真实匿名账号。

三层记忆在本步骤中的分工：

- **情节记忆**：`interview_turns` 完整保存每次原始问题、回答和生成的下一题，裁剪上下文不会改动原始问答。
- **工作记忆**：从当前用户、当前访谈最近最多 6 轮问答构建，每条较早回答最多 2000 字符，最新回答完整保留；序列化上下文最多 24000 字符，超出时丢弃最早上下文。截断会显式标记；不把其他用户或其他访谈混入提示。每个生成任务在 `ai_jobs.input_snapshot` 保存不可变的输入快照，重试复用同一快照、提示版本和模型。
- **语义记忆**：本步骤不改写 `user_memory_state`，长期事实提炼在第 4 步接入。AI 问题也不作为关于用户的事实或批准画像。

保存回答的事务同时创建 pending 任务，立即返回，随后页面调用 `POST /api/interviews/:id/followup`，请求体只有 `{ expectedVersion }`。模型调用最长 25 秒，不自动重试；每项任务最多尝试 3 次，每个身份每小时最多 30 次生成尝试。数据库先锁定会话，再用 60 秒租约防止重复执行；服务停止或网络中断后可重新读取并显式重试。任务重试可能再次产生模型费用，但不会重复保存回答或覆盖已生成的问题。

只有 `service_role` 可以领取和提交生成结果，普通用户不能通过 RPC 伪造下一题。提交检查租约、会话状态和版本；访谈已结束、租约过期或版本变化时丢弃迟到结果。成功保存追问也会增加会话版本；结束访谈会取消未完成任务。生成失败保留原始回答并显示可恢复状态，不用固定问题冒充 AI 输出。页面在任务运行时查询状态，读取请求不会触发模型费用；没有后台定时执行器，pending 任务在页面保存后或用户点击继续时执行。

每场最多 12 轮，可在保存一条回答后随时结束。第 2 步已结束的访谈保持原状；旧访谈尚未回答的固定问题仍可继续回答，之后进入 AI 追问流程。旧流程中已答完三题、没有待回答问题的访谈可以结束，再新建 AI 访谈。

验收：

1. 新建访谈，输入一段具体故事，保存后确认追问承接回答，而非固定题目。
2. 继续回答一轮，确认 AI 参考最近问答；刷新或重新打开后，回答与追问保持不变。
3. 模型不可用时确认“回答已保存”，并可单独重试追问；重试不增加重复回答。
4. 结束访谈后回看，确认不会继续生成或写入追问。

验证命令：`npm run lint`、`npx tsc --noEmit`、`npm run test:auth`、`npm run test:memory`、`npm run check:interview-api` 和生产构建。`test:memory` 覆盖上下文隔离、预算、原始数据不变和无效/重复输出；SQL 测试覆盖回答持久化、重试输入不变、过期租约、最后一次尝试超时、迟到结果、12 轮上限及普通用户不能写 AI 结果。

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

`test_messages` 启用了 RLS，仅为 `anon` 角色增加 SELECT / INSERT 策略。这是允许公开读取和插入的连接测试表，不要存放敏感信息。业务身份与私有表使用上文第 1 步的独立客户端及权限。测试结束后可在 Supabase 中删除该测试表或收紧策略。

如果 macOS 文件监听报错 `unable to start FSEvent stream`，可以运行 `npm run dev:compat`，使用 webpack 和轮询启动本地开发服务。
