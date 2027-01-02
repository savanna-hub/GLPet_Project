# CLAUDE.md

本文件是 Claude Code 在本仓库工作的上下文指引，只做导航与红线提炼；完整规范以 `docs/` 下文档为准。若本文件与 `docs/` 冲突，以 `docs/` 为准，并同步修正本文件。

## 项目简介

**「咕噜」（Gulu）** —— 住在 Windows 桌面上的 AI 情绪陪伴桌宠（面试作品，MVP 4 周 W1–W4）。一套 TypeScript 代码库，三端复用：

- `apps/desktop`：Electron 透明置顶桌宠（主）：桌宠主窗、全屏浮层窗（共练/睡前）、设置窗、托盘
- `apps/web-demo`：浏览器可体验的 Web 演示版（复用同一套 `packages/ui` 与 `packages/core`；纯内存、刷新重置；最小演示控制台 4 按钮）
- `apps/server`：无状态轻量代理（Hono，部署 Vercel），所有 AI / 外部数据 API key 只存在服务端
- 记忆、设置、埋点全部本地优先，数据目录固定为 `%APPDATA%\gulu\`

**当前状态**：W1 完成（2027-01-02，`main a9beedd`）；**W2 进行中（分支 `feat/w2`）**：代理服务与契约已完成（`apps/server` 全部 `/api` 路由 + 后置校验流水线 + Provider 适配层 + 契约测试）。下一步继续 W2 剩余（客户端 ApiClient 与语音链路 F2、危机协议客户端、记忆 F3、设置 F11、夜览 F10、主动引擎基座、存储与日志），详见 `docs/w2-进展与交接.md`（W1 记录见 `docs/w1-进展与交接.md`）。

## 权威文档（冲突时以此为准）

| 文档 | 版本 | 作用 |
|---|---|---|
| [docs/gulu_PRD-v0.1.md](docs/gulu_PRD-v0.1.md) | v0.1.9 确认版（内容冻结） | **唯一产品口径**：做什么、验收标准。任何冲突以 PRD 为准 |
| [docs/gulu_实现方案-v0.1.md](docs/gulu_实现方案-v0.1.md) | v0.1.7 | 技术方案：怎么搭 / 怎么写 / 怎么发。§1.4 是实现口径细化表（PRD 有张力处的统一口径） |
| [docs/gulu_PRD-v0.2.md](docs/gulu_PRD-v0.2.md) | v0.2 | 对外展示精简版，非开发依据 |

- 改动前先查实现方案对应章节：§3 架构规范、§4 API 契约、§5 目录结构、§6 配置、§7 实现步骤与测试策略；PRD 常用条款：F1–F14 验收标准、§4.6 咕噜状态机、§7.2 本地数据模型、§7.4 大模型输出契约、§8.2 本地埋点事件。
- 调整技术方案时同步更新实现方案版本号与变更记录；PRD 中的数字（阈值/时限/字数）必须集中在 `packages/shared/src/constants.ts` 并附 PRD 条款注释，测试直接断言这些常量；禁止散落魔法数。

## 约定命令（骨架落地后以根 package.json 为准）

```bash
pnpm dev:server      # 本地代理 http://localhost:8787（可 LLM_PROVIDER=mock）
pnpm dev:web         # Web 演示 http://localhost:5173
pnpm dev:desktop     # Electron 桌面端，指向 localhost 代理
pnpm dev             # 根开发脚本
pnpm lint            # ESLint
pnpm typecheck       # tsc --noEmit
pnpm test            # Vitest（core / server / ui）
pnpm check:content   # scripts/check-content.ts，CI 必跑
pnpm check:bundle-size # 构建产物体积预算（CI 必跑）
pnpm check:secrets   # 密钥泄露 grep（跟踪文件 + 构建产物，CI 必跑）
pnpm build           # 构建 desktop / web-demo / server
pnpm --filter @gulu/server build
pnpm --filter @gulu/web-demo build
pnpm --filter @gulu/desktop build
```

服务端环境变量模板在仓库根 `.env.example`（复制为 `apps/server/.env`）；本地开发可设 `LLM_PROVIDER=mock` / `ASR_PROVIDER=mock` / `TTS_PROVIDER=mock`（天气用免 key 的 Open-Meteo）无 key 跑通。测试/调试用环境变量：`GULU_API_BASE`（覆盖代理地址）、`GULU_USER_DATA`（覆盖数据目录）、`VITE_API_BASE_URL`（构建期，开发指向 `http://localhost:8787`，生产默认写入 `.env.production`）；桌面端调试：`GULU_W1_SELFTEST=1`（W1 自检）、`GULU_UI_DEMO=1`（设计系统演示页，配 `GULU_SPIKE_SCREENSHOT` 截图）、`GULU_FF_RECT_FALLBACK=1`。

## 技术栈（实现方案 §2）

| 层 | 选型 |
|---|---|
| 语言 / 工程 | TypeScript 5 `strict`；Node.js 20 LTS（或 22 LTS，`.nvmrc` + `engines` + `packageManager` 锁定）；pnpm workspace monorepo；ESLint flat + Prettier；Vitest + Playwright + MSW |
| 桌面端 | Electron（透明窗 / 托盘 / 自启动 / powerMonitor）+ electron-vite + electron-builder（NSIS）；React 18+ + Vite；Zustand；motion（framer-motion）+ SVG + CSS 变量；Web Audio API + AudioWorklet |
| 核心包 | XState v5（状态机）；Zod（全链路校验）；Node `fs` 封装（JSON 文件原子写 + JSONL 埋点） |
| 服务端 | Hono（Web 标准 Request/Response）+ Vercel Functions（Node runtime，可平迁阿里云函数计算，契约不变）；限流 `@upstash/ratelimit`（无配置时内存兜底） |
| AI / 外部能力 | 百炼 DashScope 为主（Qwen + Paraformer/SenseVoice ASR + CosyVoice TTS），Provider 适配层可切 DeepSeek / 火山；Open-Meteo / 和风天气；B 站热门公开接口；IP 定位；`active-win` 前台窗口 |
| 明确不用 | SQLite / better-sqlite3（数据量千条级，`StorageAdapter` 预留替换）、Live2D、需编译的原生模块、账号体系；模型名 / 音色 ID / 价格全部配置化（`LLM_MODEL` / `TTS_VOICE` 等），不写死代码 |

## 目录结构与模块归属

```
apps/desktop/src/{main,preload,renderer}   # main 含 CoreRuntime 宿主、窗口、IPC、适配器；renderer 三入口 pet / overlay / settings
apps/web-demo/src/                         # DemoShell / DemoConsole / LocalBridge / 内存适配器
apps/server/src/{app.ts,handlers,providers,guard,cache,lib}
packages/shared/    # 跨端类型、Zod Schema、Bridge/API 契约、constants.ts
packages/content/   # 台词库 lines/ · prompts/ · 规则 rules/（纯数据，版本化）
packages/core/      # 平台无关核心：runtime / stateMachine / proactive / dialogue / memory / ...
packages/ui/        # React 共享视图：PetSprite / BubbleQueue / SignBoard / 各浮层 / Settings
tests/{e2e,fixtures}  scripts/
```

- 新增一个主动触发 = `content/rules/proactive-rules.json` 加配置 + `core/src/proactive/triggers/` 加纯函数 + 单测，**不改状态机**。
- 新增一句台词 = 只改 `packages/content/lines/*.json`，过 `check:content`，**不碰代码**。
- 文案/规则全部放 `packages/content/`（独立于逻辑，改文案不改代码 — NFR-9）；用户可见台词一律从内容包读取，**禁止硬编码在组件/逻辑中**（调试日志除外）。
- 内容包关键文件：`lines/fallbacks.zh-CN.json`（8 类兜底：疲惫 / 低落 / 焦虑 / 烦躁 / 开心 / 平静 / 离线 / 听不清，每类 ≥3 条）、`lines/greetings.zh-CN.json`、`lines/pet-lines.zh-CN.json`、`lines/high-frequency.json`；`prompts/persona.v1.md` + `prompts/chat.v1.md`（`PROMPT_VERSION` 版本化，变更需过回归测试）；`rules/{banned-phrases,crisis-keywords,hotlines,actions,enums.zh-CN,proactive-rules,foreground-rules,bilibili-filter}.json`。`check:content` 校验 Schema / 8 类兜底数量 / 字数三档 / 禁忌词 / 动作映射 / 热线字段 / Prompt 版本号。

## 分层与依赖硬约束（CI 用 ESLint 边界规则检查）

- `packages/core` 零平台依赖：不 import `electron` / `react` / `fs` / `window`；平台能力一律经 `ports.ts` 注入的接口：`StoragePort / ClockPort / ApiPort / ForegroundPort / SystemPort / AudioPort / RandomPort`。
- `packages/ui` 零 Electron 依赖：不 import `packages/core` 内部实现；只接收 React Context 注入的 `Bridge` 与纯展示 props。
- `packages/content` 纯数据：只有 JSON / Prompt 文本 + 导出，不含逻辑。
- `apps/server` 不依赖客户端包：只复用 `packages/shared` 与 `packages/content`。
- **所有跨边界数据必须经过 Zod 校验**（IPC、HTTP、存储读写、LLM 输出）。

## 架构关键约定

- **单向状态流**：UI 发 `UiIntent` → `CoreRuntime` 处理 → 发出 `Snapshot / CoreEffect` → UI 渲染或执行音频副作用。`HostEvent`（`app/resume`、`app/unlock`、`user/active`）仅主进程/宿主产生，不走 renderer IPC。
- **CoreRuntime 归属**：桌面端跑在 main 进程（权威状态、定时器、主动引擎）；Web 演示跑在页面内（`LocalBridge`），逻辑 100% 一致。
- **IPC**：`gulu:intent`（invoke）、`gulu:effect`（send）、`gulu:sync`（全量快照）；preload 只经 `contextBridge` 暴露 `invoke / on / off`，并校验 channel 白名单；`contextIsolation: true, sandbox: true, nodeIntegration: false`；main 侧 `handlers.ts` 用 Zod 校验 intent，失败只记 warn；每次 `Snapshot` 带递增 `rev`，UI 丢弃旧版本。
- **状态机**：XState v5 `petMachine`；`behaviorState`（idle/dozing/listening/thinking/speaking/petted/dragged/ignored/remind/breathing/watching/bedtime/sleeping）与 `overlayState`（none/breathing/bedtime/settings/onboarding）、`online` 正交；优先级与打断规则硬编码进 guard。
- **窗口模型**：主窗常驻 360×420 透明置顶（`transparent, frame: false, alwaysOnTop: true, skipTaskbar: true, hasShadow: false, resizable: false`，默认右下角距右/下 24px，`showInactive()` 不抢焦点）；共练 / 睡前全屏浮层窗按需创建、用完 `destroy()`；设置窗按需 720×560（最小 640×480）；位置持久化 `{ displayId, x, y }` 并 `clampToWorkArea`，监听显示器变化；托盘左键显隐、右键菜单（显示/隐藏咕噜、设置、今日陪伴、退出）。
- **定时器**：CoreRuntime 只有 1 个 1s tick + 1 个 5s 采样 tick，复用同一调度器，不散落 `setInterval`；每次 tick 用绝对时间戳重算（不累加）；测试用假时钟。
- **超时**：所有外部调用用 `AbortSignal.timeout(ms)`；降级原因分 `timeout / network / http / invalid` 四类；常量集中在 `packages/shared/src/constants.ts`。
- **枚举口径**：统一**英文枚举 code + 中文展示映射**；唯一契约是 `packages/shared/src/schemas/chat.ts`，中文映射在 `packages/content/rules/enums.zh-CN.json`（如 `emotion`: calm/happy/tired/low/anxious/irritable/unknown；`severity`: normal/concern/crisis；`follow_up_result`: better/still_low/ignored/timeout）；LLM 响应字段 `emotion / confidence / bubbles / action / invite / memory_write / severity / meta{degraded, repaired}`。
- **LLM 调用与输出校验**：上游参数 temperature=0.7、max_tokens=150、JSON 输出；请求带 `scene`（`emotion_reply | guide | briefing`）与 `client_version`，前台信息只发 `foreground_category`（不含窗口标题）。服务端 `apps/server/src/guard/` 后置流水线（取平衡 JSON → 修复一次 → Zod → 低置信度约束 → 气泡字数 → 禁忌词 → 危机保持 → `meta{degraded,repaired}`），**绝不二次调用模型**；`/api/chat` 任何上游异常一律返回 **HTTP 200 + 合法兜底 JSON + `meta.degraded=true`**；客户端 `responseValidator` 再兜底一次。
- **TTS 接口分开**：`GET /api/tts/preset?presetId=&rate=&v=` 只认白名单 `presetId`（不接受客户端 text），`v` 仅作缓存失效参数不做严格相等校验；`POST /api/tts` 动态文本 ≤60 字、`Cache-Control: private, no-store`，客户端按 `sha256(text|音色配置|rate)` 写本地 `audio_cache/`。**变更 `TTS_MODEL` / `TTS_VOICE` 必须递增 `high-frequency.json` 的 `version`**（使 `CONTENT_VERSION` 变化；`CONTENT_VERSION = sha256(version + items)` 前 8 位）。
- **天气/热门**：`/api/weather` 按城市缓存 10 分钟、响应 `private, no-store`，失败返回 `{ weather: null }`；`/api/briefing` 走 CDN `s-maxage=900`，客户端用 `shown_videos` 排除 7 天内展示过的。
- **代理契约通用**：路由 `POST /api/chat`、`POST /api/asr`、`POST /api/tts`、`GET /api/tts/preset`、`GET /api/weather`、`GET /api/briefing`、`GET /api/health`；统一错误体 `{ error: { code, message, requestId } }`（`BAD_REQUEST / RATE_LIMITED / UNSUPPORTED_MEDIA / PAYLOAD_TOO_LARGE / UPSTREAM_TIMEOUT / UPSTREAM_ERROR / INTERNAL`）；所有响应带 `X-Request-Id`，所有请求带 `X-Gulu-Client: desktop | web` 与 `X-Gulu-Session`（仅限流分桶，**不是鉴权凭据**）；输入上限 chat `input` ≤2000 字、asr ≤2MB/≤30s、tts `text` ≤60 字、weather `city` ≤20 字；分路由限流见实现方案 §4.1，超限 429。桌面端经主进程 Node `fetch` 发起（无浏览器 CORS），Web 端走浏览器 fetch，CORS 只放行 `ALLOWED_ORIGINS` 白名单。
- **本地存储**：目录 `%APPDATA%\gulu\{data,events,audio_cache,logs,backups}`；`data/` 下 9 个 JSON（settings / facts / mood_events / relationship / conversation / proactive_log / shown_videos / corrections / runtime-state），每个顶层带 `schemaVersion`，文件名与字段按实现方案 §3.10（与 PRD §7.2 对齐），不要自创字段。原子写（写 tmp → fsync → 备份 `.bak` → rename，EPERM/EBUSY 重试 3 次 × 50ms）；per-file Promise 队列串行；读取失败依次回退 `.bak` → 另存 `.corrupt-<ts>` 并默认值重建；迁移只向前（`core/src/storage/migrations.ts`），迁移前备份到 `backups/`；Web 演示纯内存不迁移。
- **桌面打包**：`active-win` 保持外部依赖并 `asarUnpack`（不能打进 main bundle）；可执行文件名 `gulu`；`%APPDATA%\gulu` 在 `ready` 前用 `setPath('userData', ...)` 固定；透明窗点击穿透见实现方案 §3.8（`setIgnoreMouseEvents(true, { forward: true })` + renderer 命中测试）；NSIS 安装包 ≤150MB、免管理员、卸载时询问是否删除本地记忆数据；开机自启动默认开（`setLoginItemSettings({ openAtLogin, path: process.execPath, args: ['--autostart'] })` 与设置同步，开发态 `!app.isPackaged` 跳过，`--autostart` 仅用于埋点区分启动来源）。
- **设置默认值**：`packages/core/src/settings/defaults.ts` 与 PRD F11 逐项一致（中号 140px、始终置顶开、开机自启动开、语音开、音量 80、语速 0.9×、音效 60%、主动标准、勿扰 23:30–08:00、睡前 23:30 等）；改默认值需同步 PRD / 实现方案并考虑 `settings.json` 迁移。

## 安全与隐私红线（不可违反）

- **API key 只存在服务端环境变量**：不得进入客户端、Git、安装包、前端 bundle；`.env.example` 只含键名；CI 用 grep 检查 `DASHSCOPE_API_KEY|sk-` 不入库。
- **危机协议（P0 不可裁剪）**：本地关键词（`packages/content/rules/crisis-keywords.json`，离线可用）→ 服务端同词表短路 → 模型 `severity=crisis` 三重触发；命中即停普通回应与 TTS，弹危机卡片（热线在 `rules/hotlines.json`，上线前人工核实）；不追问细节、不诊断、不承诺保密；`source` ∈ `local_keyword | server_keyword | model`。**任何用户测试前必须先跑通“触发 → 热线卡片 → 可关闭”。**
- **不存原文**：不保存原始录音；转写原文 `raw_text_optional` 默认关；窗口标题原文不落盘、不发给模型（只发 `foreground_category`）；日志/埋点/代理日志只写字段白名单（事件名、耗时、成功失败、降级原因、匿名计数），禁止写入语音原文、转写文本、窗口标题、模型输出、IP（限流计数除外）。
- **隐私开关落点**：`allow_memory=false` 不写 `facts / mood_events / conversation`（conversation 仅内存）；`allow_sense=false` 立即停止 `ForegroundWatcher` 并清空内存快照；`raw_text_optional=false` 不存转写原文；麦克风权限只在首次真正进入倾听时申请（不在引导中申请），仅「竖起耳朵」时开启并显示状态。
- **Electron 基线**：生产 CSP 见实现方案 §3.11；`will-navigate` 拦截、`setWindowOpenHandler` 一律 deny；外链只经 `SystemPort.openExternal`，白名单 `*.bilibili.com`、热线官网/`tel:`（仅展示不自动拨号）、`ms-settings:privacy-microphone`。
- **用户可见错误一律从台词库取人设化文案**，不出现堆栈、英文报错或 HTTP 状态码。
- 内容红线：禁忌表达（假共情、说教、自我指认、医疗词、情感绑架、排他话术、假装感知）在 `rules/banned-phrases.json`，由服务端后置校验 + `check-content` CI 双重把关；Prompt 明确不诊断、不治疗、不推荐药物。
- 文案遵循 PRD §1.6 / §3.2：中文口语短句、先 attention 后 advice、不确定就邀请、不说教不评判、不用愧疚感做留存、不假装拥有没有的感知、不喊“主人”（默认叫“你”，可用专属称呼）。

## 易错产品规则（改动前必读）

- **超时分层**（客户端 deadline > 服务端总预算 > 上游）：
  - `/api/asr` 6s / 5.5s / 4.5s，仅网络错/超时/5xx 重试 1 次（4xx 不重试）；录音 <0.8s 判误触不调 AI，最长 30s
  - `/api/chat` **7.8s** / 7.7s / 7.2s，不重试（4 + 7.8 + 0.2 = 12.0s，保证“最坏 ≤12s”）
  - `/api/tts`（含 preset）8s / 7.8s / 7.5s，不重试，失败静默退回纯文字
  - `/api/weather` 客户端硬截止 5s（首气泡只等 1.5s，1.5–5s 到达并入第二气泡，超时省略）/ 服务端 1.2s / 上游 1s；`/api/briefing` 5s / 4s / 3s
- **气泡与举牌**：气泡字数含标点（`Intl.Segmenter` 按字素计）：情绪回应 ≤20 字/条；引导/分享与小报 ≤30 字/条；单次 1–2 条、总长 ≤40 字；同一时刻只显示 1 个气泡；停留 4s + 0.15s/字（上限 10s）。举牌文案 ≤20 字，默认 8s 放下（深夜数数 1…10 每 2s 原地更新、约 20s），不语音、不出气泡、不抢焦点。
- **手势与交互区域**：单击 <0.4s 且位移 <8px；长按 ≥0.4s 进入倾听（<0.8s 判误触）；位移 >8px 进入拖动（拖动期间禁止录音）；双击打字；右键快捷菜单。仅宠物身体、气泡按钮区、举牌牌面接收鼠标，其余透明区域一律穿透。
- **语音播报**：先出文字气泡再播 TTS；播报前去除动作描写/颜文字/emoji，只读台词；新语音先停旧语音；点击咕噜、新对话、进陪看/睡前/共练即停 TTS；陪看默认无语音；勿扰不主动播报（睡前仪式例外）；TTS 连续失败 2 次本次会话静音。
- **对话编排与低置信度**：保留最近 5 轮上下文；同一时刻一个会话，连发消息加锁防重复提交；每次回应最多 1 个邀请（仅疲惫/低落/焦虑，拒绝后不追问）；连续倾诉最多 2 次追问邀请；用户说“没事了/好点了”温和收尾不纠缠；`confidence=low ⇒ emotion=unknown`，气泡为邀请式（问句/开放式、无断言式情绪词）且 `invite=null`——不硬猜。语音请求带声学四元组 `{rate, volume, pitch_variance, pause}`（各三档）与可选 `emotion_hint`（仅作模型参考，可为 null）。
- **主动引擎评估顺序**（`core/src/proactive/`，纯函数 + 单一 tick）：
  0. 前置守卫：同一触发当天不重复；**安静 1 小时（`quietUntil > now`）压制全部主动**（含开机小报、睡前仪式、深夜举牌，优先级最高）
  1. 互斥：`listening/thinking/speaking/breathing/watching/bedtime/sleeping`，或 overlay 为 `breathing/bedtime/onboarding` → 全部不派发（打开设置窗不阻止）
  2. 固定仪式：开机小报（每日 1 次，不占额度）、睡前仪式（每晚 1 次 + 贪睡 1 次，不占额度；到点不在电脑前则 30 分钟内首次活跃补发）
  3. 深夜刷视频举牌：不受勿扰阻止（仅牌面文字、无语音无气泡），计为可选主动（每晚 ≤2 次、间隔 ≥90 分钟）
  4. 可选主动（回访 / 久坐）：勿扰 → 会议/游戏 → 额度与最小间隔 → 触发自身频率
  5. 开机小报与回访撞车：先小报，回访顺延 60 分钟（`pendingFollowUpDelayUntil`）
  6. 展示期内点击即 `responded`；无回应 `ignored=true` → `ignored` 2s（垂耳后自己蹲到一边，**绝不发第二条**）；**连续 2 次忽略自动降一档节奏**，再次互动恢复
- **额度**：少 2 次/120 分钟；标准 4 次/60 分钟；多 6 次/45 分钟（只统计可选主动）。勿扰默认 23:30–08:00，例外：睡前仪式照常（更慢更轻语音）、深夜举牌仅牌面、开机小报仅文字气泡。
- **跨午夜键**：`nightKey = localHour < 2 ? 前一日 : 当日`，深夜刷视频（23:00–02:00）与睡前（含贪睡）计数挂在 `nightKey`；`dailyOptionalSent`、`firstActiveTrigger`、`briefing.sentToday` 按本地自然日。
- **首次活跃**：当天首次启动（`trigger=launch`）或常驻跨天后 tick 首次观测到 `userActive`（`idle<120s`，`trigger=resume`）；派发后写 `lastFirstActiveDate`；不依赖全局键鼠钩子。
- **开机小报**：首次引导未完成不播（完成后当天可补播一次）；第一气泡 1.5s 内本地时段问候模板必出（weather 1.5s 内到达则并入问候，并行请求 briefing）；第二气泡 = 热门分享 + 可选昨日事实记忆（不含回访），默认模板拼接，预算内可选模型润色（`scene=briefing`，取剩余预算且 ≤2.5s），超时即模板；任一数据 5s 未返回即省略；点 [等会儿] 或无操作自然消失，不写“被忽略”。
- **未闭环回访**：`closed=false && follow_up_sent=false`，`follow_up_due = max(created_at+12h, 次日 10:00)`，`follow_up_expires = created_at+36h`；本地 10:00–21:00、用户活跃（idle<120s）、非勿扰、非会议/游戏、无对话进行中；每事件最多 1 次，本地模板文案不调 LLM；结果 `better / still_low / ignored / timeout`，过期自动 `timeout` 闭环。
- **记忆检索**：`score = 0.45*importanceNorm + 0.35*recencyDecay(hours) + 0.20*keywordOverlap`，取 top 3，**未闭环且到窗口的事件必占 1 席**（总数仍 ≤3）；`recencyDecay = exp(-hours/168)`。
- **情绪事件写入**：模型 `memory_write` 只是建议，客户端按规则裁决；仅负面情绪且 `intensity ≥ 2`；低落/疲惫/焦虑且 intensity ≥2 且有触发原因 → `closed=false`，烦躁等 → `closed=true`。
- **事实记忆**：仅当模型建议 `memory_write.type=fact` 且用户明确表达/确认才写；`category` ∈ 称呼 / 偏好 / 人物 / 事件 / 雷区，`importance` 1–3（默认 2，称呼 / 雷区 / 重要日期为 3）；只记“值得被记得的”，不记闲聊、天气、陪看闲话；30 天未被检索命中自动降 1 级（最低 1）；用户说“别记 / 忘掉这个”→ 直接删除对应条目并记 `memory_delete` 埋点，**不写入新记忆**。
- **纠错（「没有啦」）**：写入 `corrections`（仅声学摘要 + 文本 2-gram 摘要，不含原文）；后续请求若声学四元组相同且文本 2-gram 相似度 ≥0.3，在 context 注入负例提示降低置信度；模型仍判同一情绪且置信度非 high → 客户端降级为邀请式回应。
- **「清空全部记忆」范围** = `facts + mood_events + corrections + conversation`，不重置 `relationship` 与设置，二次确认文案要写明。
- **系统感知**：每 5s 采样；视频/工作连续计时容忍 ≤3 分钟切换；连续时长**跨 23:00 不清零**，但只在 23:00–02:00 窗口评估；分类规则在 `rules/foreground-rules.json`；`meeting / game` 不主动打扰。
- **共练 / 陪看 / 睡前 / 夜览要点**：呼吸共练 4s 吸 6s 呼 × 3 轮（约 30s），Esc / 点空白 / 结束按钮随时退出，静音仅本次，完成记 `soothed_at`；陪看缩至 110px 停靠右下，开场 30s 静默，之后 ≥60s 间隔最多 3 条本地台词（按标题关键词、不假装看到画面）、默认无语音，离开视频页连续 2 分钟或满 90 分钟自动退出；睡前卡片宽 320px + 35% 暖暗遮罩，贪睡 10 分钟仅一次（第二次卡片仅一个按钮），点遮罩关闭当晚不再弹；夜览 22:30–06:30 自动切换（说话中途不切换），可关闭。

## 编码规范

- TypeScript `strict` + `noUncheckedIndexedAccess` + `noImplicitOverride`；**禁止 `any`**（用 `unknown` + 收窄）。
- 命名：文件 kebab-case；React 组件 PascalCase；类型/接口 PascalCase；常量 UPPER_SNAKE；IPC/API 事件 `domain/action`；**埋点名与 PRD §8.2 完全一致**。
- 错误处理：领域层返回 `Result<T, DomainError>`（code + 文案 key），不把异常抛给 UI；外部调用都带超时。
- 可测试性：纯函数优先；时间 / 随机 / 网络 / 存储全部注入；`Math.random` 经 `RandomPort` 包装。
- Feature Flags（定义在 `packages/core/src/config/flags.ts`；优先级：构建期强制关闭 > 用户设置）：`FF_WATCH`（陪看）、`FF_SENSE`（感知）、`FF_SEDENTARY`（久坐，P1）、`FF_GLOBAL_HOTKEY`（全局快捷键，P1）、`FF_DEMO_MODE`（Web 演示）、`FF_RECT_FALLBACK`（透明窗降级）；未实现的 P1 在设置中隐藏对应行，不出现无效开关。
- Git：分支 `feat/...`、`fix/...`、`docs/...`；提交遵循 Conventional Commits（`feat: / fix: / docs: / chore: / refactor: / test:`）；小步提交；`main` 保持可部署。

## 性能与可访问性要点（NFR-2 / NFR-3 / NFR-6）

- **性能预算**：待机 CPU <3%、内存 <400MB、冷启动 ≤5s、动画 ≥55fps、气泡渲染 ≤100ms、Web 首屏 ≤3s；动画只用 `transform/opacity`，避免大面积 `filter/blur/backdrop-filter`；浮层 / 设置窗按需创建销毁；renderer 保持默认 `backgroundThrottling: true`（主进程 tick 不受影响）；开发期用 `process.getCPUUsage()` / `app.getAppMetrics()` 采样。
- **可访问性与适配**：气泡文字始终显示（等同字幕），语音可完全关闭且功能等价；「减弱动效」设置 + `prefers-reduced-motion` 双判定；设置窗 / 输入面板 / 共练 / 睡前 / 危机卡可 Tab 遍历，`:focus-visible` 焦点环清晰，Esc 关闭当前层；可交互元素 ≥24×24px、胶囊按钮高 32px、按钮间距 ≥8px、关键操作不依赖 hover；正文对比度 ≥4.5:1（`--ink-soft` #7A6B5C 在 #FFF9F0 上约 4.9:1）；无高频闪烁（<3Hz）；气泡最大宽 260px、中英 emoji 混排 `overflow-wrap: anywhere`、位置始终 clamp 在 `workArea`；Web 演示三断点：≥1200px 完整模拟桌面、1024–1199px 等比缩放、<1024px 提示拉大窗口（不承诺触屏）。

## 测试与完成标准

- 单测（Vitest + 假时钟 + 种子随机）：状态机全部迁移与优先级；主动引擎边界（勿扰跨午夜、`nightKey`、额度/间隔、连续忽略降级与恢复、安静 1h 压制固定仪式、30 分钟补发、回访 12–36h / 10–21 点 / 顺延 60 分钟 / 36h 超时闭环）；`daily_first_active`；气泡字数与拆分；禁忌词与危机词；检索打分；记忆写入规则；LLM 输出校验/修复/兜底；存储损坏恢复；时间工具。
- 服务端（Vitest + Mock Provider）：每路由入参校验、限流、CORS、错误映射、后置流水线、超时分层、briefing 过滤缓存、weather 城市缓存、tts preset 白名单。
- Mock 策略：`LLM_PROVIDER=mock` / `ASR_PROVIDER=mock` / `TTS_PROVIDER=mock`；客户端测试用 MSW；Electron E2E 通过 `GULU_API_BASE` 指向本地 mock。
- E2E：Playwright（Web 演示核心路径 + 4 个演示按钮 + 窗口类别切换；桌面 Electron 的可选用例 / 手工清单）。
- CI 必跑：`check-content`、lint、typecheck、test、build、体积检查、密钥泄露 grep。
- **每个 P0 功能的 DoD**：PRD 验收全过 → 异常与兜底逐行验证（§3.6 / §4.3）→ 文案过禁忌词与人设 → 埋点写入本地 → 无崩溃无技术报错外露、日志无原文无标题 → 单测与 E2E/手工清单通过 → 同步 `packages/content` 与说明。

## 里程碑与优先级

| 周 | 重点 |
|---|---|
| W1 | 工程骨架、设计系统、透明窗点击穿透预研（S1–S5 带 Go/No-Go）、F1 咕噜本体、XState 状态机、首次引导、内容初版、用户访谈 |
| W2 | 代理服务与契约测试、语音链路 F2、记忆 F3、危机协议、设置 F11、夜览 F10、主动引擎基座、存储与日志 |
| W3 | 完整主动引擎、F5 开机小报、F6 前台感知/深夜提醒、F7 陪看、F8 呼吸共练、F9 睡前、F14 系统行为、Web 演示 F13、NSIS 打包；**Day 21 功能冻结** |
| W4 | 可用性测试、Top3 修复、性能安全终检、3 分钟视频、case study、发布 `v1.0.0` |

- **W1 先做 §7.1 技术预研 S1–S5**（Day 1–2，带 Go/No-Go）：S1 透明窗 + 点击穿透（失败 → `FF_RECT_FALLBACK` 矩形小窗降级）、S2 录音与声学、S3 模型链路（供应商实测表、模型名与音色 ID 定稿）、S4 桌面感知 `active-win`（开销超限切常驻 PowerShell helper）、S5 部署与国内访问（Vercel 实测，不稳则启用阿里云 FC 备选）。Day 2 末输出预研结论 + 供应商决定 + 是否触发降级开关。
- 原则：**严格 P0 优先**；P1 仅有余力时按序做（P1-4 全屏/会议自动静默 → P1-8 全局快捷键 → P1-1 久坐提醒 → 控制台扩展场景），W3 末未完成即砍不延期；每天先跑通风险最高的链路。
