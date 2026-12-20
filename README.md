# X1M Chat 2.0

> 让每一次对话，都有回声。

**X1M Chat** 是一个从零重构的现代实时聊天空间：React 19 + TypeScript 前端、Express 5 + Socket.IO 后端、SQLite 持久化，附带六套主题皮肤、PWA 离线外壳与离线消息队列。

原来的单文件 HTML 演示已完整升级为可构建、可测试、可部署的全栈应用。

<p>
  <img alt="Node" src="https://img.shields.io/badge/Node-%E2%89%A522.5-3c873a?style=flat-square" />
  <img alt="React" src="https://img.shields.io/badge/React-19-149eca?style=flat-square" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.9-3178c6?style=flat-square" />
  <img alt="Socket.IO" src="https://img.shields.io/badge/Socket.IO-4.8-010101?style=flat-square" />
  <img alt="SQLite" src="https://img.shields.io/badge/SQLite-WAL-0f80cc?style=flat-square" />
  <img alt="PWA" src="https://img.shields.io/badge/PWA-ready-5a0fc8?style=flat-square" />
</p>

## 界面预览

| 极光 · 登录页 | 极光 · 工作台 |
| --- | --- |
| ![登录页](docs/screenshots/auth.png) | ![极光主题工作台](docs/screenshots/workspace-aurora.png) |

| 午夜 · 深色模式 | 主题皮肤 |
| --- | --- |
| ![午夜主题工作台](docs/screenshots/workspace-midnight.png) | ![主题皮肤](docs/screenshots/theme-gallery.png) |

| 樱花 · 暖色模式 | 移动端 |
| --- | --- |
| ![樱花主题工作台](docs/screenshots/workspace-sakura.png) | ![移动端](docs/screenshots/mobile.png) |

更多截图见 [docs/screenshots](docs/screenshots)。

## 功能一览

### 实时交流

- **频道与私信**：默认频道、公开频道、私密频道、成员私信；新消息、新成员、个人资料变更实时同步。
- **消息能力**：文本、图片、文件、表情符号、表情包图片选择器、回复引用、编辑、2 分钟内撤回、8 种表情回应、复制。
- **已读与未读**：频道显示「X 人已读」、私信显示「已送达 / 已读」，侧边栏未读角标、离线新消息计数、浏览器标题未读数。
- **在线状态**：在线 / 暂离 / 请勿打扰 / 离线、最后在线时间、自定义状态文案；输入中提示实时出现并自动过期。
- **历史与搜索**：消息分页加载、SQLite 持久化、服务端历史搜索、`Ctrl / ⌘ + K` 命令面板跳转频道、成员与消息；内置「更新日志」弹窗，完整保留 2.0、旧站 0.x 与原版 1.x 的版本记录。
- **媒体体验**：点击图片全屏 Lightbox 与下载、文件卡片与下载、拖拽 / 粘贴上传、上传进度预览、共享文件缩略图。
- **离线体验**：PWA 应用外壳缓存；断网时消息进入本地待发队列，恢复网络自动重连并幂等重发。

### 频道与账号

- 注册 / 登录 / 游客快速体验 / 安全退出。
- 个人资料：昵称、简介、状态文案、头像表情、头像底色、在线状态、通知与提示音偏好。
- 创建公开或私密频道、邀请成员、编辑频道资料、删除频道、退出频道。
- 角色权限：创建者 / 管理员 / 成员；只有创建者可删除频道，创建者或管理员可编辑资料。
- 探索公开频道并一键加入；私密频道不出现在发现列表且无法直接加入。

### 外观与响应式

- **六套完整主题**：极光 Aurora、午夜 Midnight、樱花 Sakura、松林 Moss、霓虹 Neon、陶土 Clay。
- **两档界面密度**：舒适 / 紧凑；主题和密度保存到账号并跨设备同步，登录前也能本地切换预览。
- **响应式三栏布局**：桌面侧边栏 + 主对话 + 详情面板；平板 / 手机使用抽屉式侧边栏与详情面板。
- **细节交互**：玻璃拟态面板、环境光背景、消息入场动画、高亮定位、跨端键盘快捷键、Toast 提示、减少动态效果偏好支持。

### 安全与可靠性

- 密码使用 Node.js `scrypt` 加随机盐哈希，不保存明文。
- 服务端不透明 Session（仅存 SHA-256 摘要），`HttpOnly` + `SameSite=Lax` Cookie，30 天有效，支持主动失效。
- Socket.IO 与 REST 共用 Session 校验；消息发送者、时间、ID 全部由服务端生成，不信任客户端提交的身份。
- 所有用户输入经 Zod 校验；前端全程使用 React 文本节点 / DOM 属性渲染，不使用 `dangerouslySetInnerHTML`。
- Helmet 安全响应头与严格 CSP；同源 / 白名单 Origin 校验；基于 IP 的接口、登录与上传限流。
- 撤回 / 编辑 / 回应 / 已读均校验会话成员关系与消息归属；私信、私密频道、附件下载严格隔离。
- 附件上传大小限制（默认 20 MB），图片通过魔数检测真实格式，拒绝 SVG / 可执行文件与伪造扩展名；下载附带 `nosniff` 与隔离 CSP。
- SQLite 外键约束、WAL 模式、索引与幂等 `clientNonce` 去重；损坏或重复请求不会产生重复消息。

## 技术栈

| 层 | 选型 |
| --- | --- |
| 前端 | React 19、TypeScript、Vite 8、Socket.IO Client、Lucide Icons、Manrope Variable Font、原生 CSS 设计令牌 |
| 后端 | Node.js 22.5+ / 24、Express 5、Socket.IO 4.8、Zod 4、Multer 2、file-type、Helmet、express-rate-limit |
| 数据 | better-sqlite3（SQLite WAL）、本地附件目录 `data/uploads` |
| 测试 | Vitest + Supertest + Socket.IO Client（协议与集成）、Playwright（真实浏览器 E2E） |
| 工程 | ESLint 9、TypeScript strict、Docker 多阶段构建、GitHub Actions CI、PWA Service Worker |

## 快速开始

要求：**Node.js ≥ 22.5**（推荐 24 LTS）与 npm。

```bash
npm install

# 开发模式：后端 3001 + Vite 5173（热更新）
npm run dev
# 打开 http://localhost:5173

# 生产模式
npm run build
npm start
# 打开 http://localhost:3001
```

Windows 也可以直接双击 [start.cmd](start.cmd)。首次启动会在 `data/` 下创建 SQLite 数据库，并写入示例用户、四个默认频道与欢迎消息。登录页点击「以游客身份快速体验」即可立即进入。

> 旧版记录保存在浏览器 `localStorage` 中，2.0 不兼容也不导入旧版本地历史；新版本所有记录都持久化在服务端 SQLite。

## 环境变量

复制 [.env.example](.env.example) 为 `.env` 或直接注入进程环境变量：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `3001` | HTTP / Socket.IO 监听端口 |
| `HOST` | `0.0.0.0` | 监听地址 |
| `DATA_DIR` | `./data` | SQLite 与上传文件目录 |
| `COOKIE_SECURE` | `false` | 生产 HTTPS 环境设为 `true` |
| `TRUST_PROXY` | `0` | 位于可信反向代理后设为 `1`，用于正确识别客户端 IP 与限流 |
| `APP_ORIGINS` | 空 | 额外允许的前端 Origin，逗号分隔；同源访问无需设置 |
| `MAX_UPLOAD_MB` | `20` | 单文件上传上限（MB） |

## 常用脚本

| 命令 | 作用 |
| --- | --- |
| `npm run dev` | 同时启动后端 watch 与 Vite 开发服务器 |
| `npm run build` | 类型检查并构建生产前端到 `dist/` |
| `npm start` | 以生产模式启动 Express + Socket.IO，并托管 `dist/` |
| `npm run lint` | ESLint 检查 |
| `npm run typecheck` | TypeScript 严格类型检查 |
| `npm test` | 运行后端 / 协议集成测试（Vitest） |
| `npm run test:e2e` | 构建后启动临时测试服务器并运行 Playwright E2E（使用本机 Chrome） |
| `npm run check` | 依次执行 lint、typecheck、单元 / 集成测试与生产构建 |

## 项目结构

```text
.
├─ server/                 后端源码
│  ├─ index.ts             启动入口、优雅关闭
│  ├─ app.ts               Express 路由、安全中间件、静态资源
│  ├─ realtime.ts          Socket.IO 鉴权、房间、消息与在线状态
│  ├─ store.ts             查询、序列化、未读数与权限辅助
│  ├─ db.ts                SQLite 表结构与连接
│  ├─ seed.ts              首次启动示例数据
│  ├─ auth.ts / users.ts   密码、Session、注册与游客
│  ├─ uploads.ts           上传类型 / 魔数校验
│  └─ validation.ts        Zod 校验模式
├─ shared/                 前后端共享类型与常量
├─ src/                    React 前端
│  ├─ App.tsx              工作台状态编排、Socket 同步、离线队列
│  ├─ components/          登录、侧栏、消息流、编辑器、弹层等组件
│  ├─ lib/                 API、Socket、主题、存储、工具
│  └─ styles.css           设计令牌、六套主题、响应式布局
├─ public/                 PWA manifest、Service Worker、图标
├─ tests/                  Vitest 集成测试、Playwright E2E
├─ docs/screenshots/       README 使用的真实界面截图
├─ scripts/run-e2e.mjs     E2E 临时服务器与测试调度
├─ Dockerfile / docker-compose.yml
└─ .github/workflows/ci.yml
```

## 数据与接口概览

主要数据表：`users`、`sessions`、`conversations`、`conversation_members`、`messages`、`attachments`、`reactions`。删除频道时级联清理成员关系、消息与回应；已撤回消息保留占位且附件链接失效（410）。

主要 REST 接口（均位于 `/api`）：

- `POST /auth/register`、`POST /auth/login`、`POST /auth/guest`、`POST /auth/logout`
- `GET /session`、`GET /me`、`PATCH /me`、`GET /bootstrap`
- `GET|POST /conversations`、`PATCH|DELETE /conversations/:id`
- `POST /conversations/:id/join`、`POST /conversations/:id/leave`
- `GET /conversations/:id/messages`、`GET /search`、`GET /discover`、`GET /users`
- `POST /uploads`、`GET /attachments/:id`、`GET /health`

主要 Socket.IO 事件：`message:send` / `message:new` / `message:edit` / `message:recall` / `message:updated`、`reaction:toggle`、`conversation:read`、`conversation:sync`、`typing:start` / `typing:stop`、`presence:set`、`user:updated`。所有写操作返回统一 ACK：`{ ok: true, data }` 或 `{ ok: false, error: { code, message } }`。

## 测试与验收

```bash
npm run check       # lint + typecheck + 10 项后端集成测试 + 生产构建
npm run test:e2e    # 3 条完整浏览器端到端用例（使用本机 Chrome）
```

集成测试覆盖：认证与会话、游客、资料校验、Socket 鉴权、群聊广播、幂等重试、编辑 / 回应 / 撤回权限与过期、私信隔离、已读、输入中、在线状态、公开 / 私密频道生命周期、上传魔数 / 大小 / 权限与撤回后附件失效、全局搜索隔离等。

E2E 覆盖：双用户注册、实时消息、已读、表情回应、编辑、回复、私信、图片上传、创建并加入频道、主题持久化、资料更新广播、命令面板历史跳转、撤回、断网待发队列与恢复送达、HTML 注入惰性化、移动端抽屉布局，以及应用内更新日志对 2.0 / 旧站 0.x / 原版 1.x 的完整展示。

## Docker 部署

```bash
docker compose up -d --build
# http://localhost:3001
```

数据卷 `x1m-data` 挂载到 `/app/data`。生产环境建议：

1. 使用 Nginx / Caddy 反向代理并启用 HTTPS（同时代理 WebSocket Upgrade）。
2. 设置 `COOKIE_SECURE=true`、`TRUST_PROXY=1`；如前端与 API 不同源，配置 `APP_ORIGINS`。
3. 备份 `/app/data`（SQLite 数据库与上传文件）。
4. PWA 安装与 Service Worker 需要 HTTPS 或 `localhost` 安全上下文。

## 2.0 重构说明

本次重构保留了原项目的核心产品愿景——频道、私聊、文件、表情与主题，同时替换了不可维护的单文件结构，并补全账号体系、服务端持久化、权限边界、上传安全、离线队列与自动化验证。旧版的 `404.html` 部署聊天记录、`.user.ini`、`.htaccess`、硬编码公网 IP 与过时脚本均已移除。

完整变更见 [CHANGELOG.md](CHANGELOG.md)。旧版历史日志也已恢复保留：[1.x 原始更新日志](CHANGELOG.1.x.md)、[0.x 旧服务器更新日志](CHANGELOG.0.x-server.md)。

---

如果这个项目对你有帮助，欢迎点一个 Star ⭐
