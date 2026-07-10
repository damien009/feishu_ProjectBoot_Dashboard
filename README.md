# 飞书同步控制台

一站式管理飞书应用授权、通讯录同步、双维度报表同步到多维表格（Base）的运维工作台。

把飞书应用接入、通讯录完整缓存、用户/部门维度使用数据报表这几件繁琐的事收敛到一个控制台里，强调「零手动填凭证、强状态反馈、可追踪、可重试」。

## 功能

- **一键创建飞书应用**：基于 `@larksuiteoapi/node-sdk` 的设备授权码流程，扫码授权后自动回收 `client_id` / `client_secret` 并持久化，预填默认 Scope。
- **通讯录同步**：递归拉取部门树与成员，处理分页、递归上限与限频，落库供部门树 / 成员选择器复用。
- **模板 Base 复制**：从固定模板多维表格复制副本到用户云空间，自动发现数据表并绑定。
- **双维度报表同步**：用户维度（`admin_user_stats`）、部门维度（`admin_dept_stats`）各自独立任务，支持每日定时与手动「立即同步」，以 upsert 写入 Base（唯一键 = 统计日期 + 维度 + 对象 ID）。
- **执行记录**：统一查看通讯录 / 报表同步历史、状态、耗时与错误详情。

## 技术栈

- 后端：NestJS + TypeScript
- 前端：React 19 + Vite + Tailwind CSS + shadcn/ui
- 存储：Postgres（Drizzle ORM）
- 平台：基于飞书妙搭（Miaoda / Lark aPaaS）全栈模板

## 快速开始

> 依赖 Node 18+ 与一个可用的 Postgres 实例。

```bash
# 1. 安装依赖
npm install

# 2. 配置环境变量
#    .env       —— 日志等基础开关
#    .env.local —— 本地机密（数据库连接、平台会话等），不提交到 git
cp .env.local.example .env.local   # 按需填写

# 3. 生成数据库 schema（首次或表结构变更后）
npm run gen:db-schema

# 4. 启动（前后端并行）
npm run dev
```

单独启动：`npm run dev:server` / `npm run dev:client`。类型检查：`npm run type:check`。测试：`npm run test`。

## 环境变量

| 变量 | 说明 |
| --- | --- |
| `FEISHU_APP_ID` / `FEISHU_APP_SECRET` | 飞书自建应用凭证；留空时可通过「一键创建飞书应用」扫码获取 |
| `FEISHU_BASE_URL` | 开放平台域名（飞书 `https://open.feishu.cn` / Lark `https://open.larksuite.com`） |
| `SUDA_DATABASE_URL` | Postgres 连接串（放 `.env.local`，勿提交） |
| `LOG_DIR` / `LOG_REQUEST_BODY` / `LOG_RESPONSE_BODY` | 日志目录与请求/响应体记录开关 |

机密变量统一放 `.env.local`（已在 `.gitignore` 中忽略），请勿写入 `.env` 或提交到仓库。

## 页面

- `/` 同步控制台：初始化引导、报表任务总览、执行记录预览。
- `/contacts` 通讯录管理：部门树 + 成员表 + 立即同步。
- `/execution-logs` 执行记录：筛选 + 详情。

## 关键约束

- 统一使用 `open_id` / `open_department_id` 作为主键。
- 报表遵循 T+1：只同步昨天及更早的数据，当天数据需 10:30（CST）后产出。
- 用户维度按部门时需后端递归展开子部门（接口无 `contains_child_dept`）。
- Base 写入使用 upsert，禁止先删后插。
