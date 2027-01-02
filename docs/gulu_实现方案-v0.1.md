# 「咕噜」桌宠伙伴 · 项目实现方案（技术方案）

| 项目 | 内容 |
|---|---|
| 文档版本 | v0.1.8 |
| 更新日期 | 2027-01-02 |
| 依据文档 | `docs/gulu_PRD-v0.1.md`（PRD v0.1.9 确认版，内容冻结） |
| 项目代号 | 工程名 `gulu`；项目目录 `D:\__WorkSpace__\GLPet_Project` |
| 产品形态 | Windows 桌面应用（Electron，主）+ Web 演示版（同一套界面，辅）+ 轻量代理服务 |
| 当前阶段 | MVP · 4 周（W1–W4）· 面试作品 |
| 文档用途 | 指导开发实现、评审与面试技术口径；所有口径以 PRD 为准，本文只回答“怎么做” |

**变更记录**

| 版本 | 日期 | 变更内容 |
|---|---|---|
| v0.1 | 2026-12-21 | 初稿：技术选型、架构规范、API 契约、目录结构、W1–W4 实现步骤、部署与风险 |
| v0.1.1 | 2026-12-21 | 自检修订：新增实现口径细化（§1.4）、枚举/字段统一（§3.12）、超时分层（§4.4）、数据 Schema（§3.10）、无障碍规范（§3.15）、PRD 追溯表（附录 A）；修正 quiet 1 小时优先级、首次活跃跨天判定、36 小时回访窗口等笔误；补充输入面板焦点/拖拽实现、userData 路径、active-win asarUnpack、Web 演示 MockClock、F5 昨日记事与合成口径、TTS 预设安全 |
| v0.1.2 | 2026-12-23 | 二轮自检修订：修正主动引擎互斥顺序与“每晚”跨午夜键；解决开机小报首气泡 1.5s 与天气 3s 的矛盾；补回访到期时间公式与失效时间；统一危机词表路径/来源枚举；细化 briefing/tts 契约（响应示例、缓存策略、去掉无用参数）；补气泡分级字数校验、CONTENT_VERSION 定义、CSP 开发/生产差异、mock/volc Provider 与 ApiClientFactory；补充注册表自启动验证、外部信号任务、chat 响应示例 |
| v0.1.3 | 2026-12-23 | 三轮自检修订：拆分 `/api/weather` 与 `/api/briefing`（解决首气泡 1.5s 硬截止与聚合接口最长 4s 的冲突）；修正“同一触发每天不重复”与深夜/久坐“每晚 ≤2 次”的冲突；补全 `bedtimeState` 状态字段与可配置 `dnd` 类型；回访资格统一以 `follow_up_due/expires` 为准并补过期清理；`proactive_log/shown_videos/corrections` 统一 `schemaVersion` 包装；补充声学三档枚举、菜单项与今日陪伴清单、勿扰语音例外（睡前仪式照常）、Web 演示被刷量风险 |
| v0.1.4 | 2026-12-23 | 四轮自检修订：同步接口拆分后的残留（`ApiPort` 增加 `weather`、`/api/weather` 客户端改为 5s 硬截止 + 1.5s 首气泡等待窗、输入限制与目录/Provider 清单补 weather）；统一 1s/5s 采样 tick（消除 15s tick 与 5s 轮询重复）；`UiIntent` 拆出宿主 `HostEvent`；明确“清空全部记忆”范围、`runtime-state` 的 `schemaVersion`、关闭感知时清空内存快照；补充 Windows 麦克风权限页引导、CSP 加固、Vercel `maxDuration` 补 weather；修正“无人签”笔误 |
| v0.1.5 | 2026-12-23 | 五轮自检修订：修正分层依赖图（server 不再指向 core）；预设 TTS 改为 `GET /api/tts/preset` 以适配 CDN 仅缓存 GET/HEAD，动态 TTS 保留 `POST /api/tts`；`/api/weather` 明确响应 `private, no-store`、按城市做服务端缓存（防止 IP 定位结果被公共缓存）；统一 3 处内容规则文件路径为 `packages/content/rules/`；补充邀请/气泡按钮交互约定、`executableName: gulu`、测试与部署冒烟清单更新 |
| v0.1.6 | 2026-12-23 | 六轮自检修订：`ProactiveContext` 用 `firstActiveTrigger` 明确开机小报来源；互斥规则补 `overlay=onboarding`；明确变更 `TTS_MODEL/TTS_VOICE` 必须递增内容 `version` 以失效 CDN 预设缓存；修正后置校验流水线中危机判定的步骤顺序；同步 §1.4 与 §4.4 的 TTS 缓存表述 |
| v0.1.7 | 2026-12-23 | 七轮（终检）修订：深夜刷视频连续时长跨 23:00 不清零、仅在 23:00–02:00 窗口内评估；主动互斥补 `sleeping`；预设 TTS 的 `v` 改为纯缓存失效参数（不做严格相等校验，避免服务端内容升级导致旧客户端 400；缺 `v` 走 `private, no-store`）；TTS `rate` 枚举写明；环境变量补火山引擎备选凭证 |
| v0.1.8 | 2027-01-02 | W1 Day 1–5 落地同步：按 S3 定稿写实默认音色（音色设计 gulu10「奶声小宝宝·慢吞吞」：`TTS_MODEL=cosyvoice-v3-flash`、`TTS_VOICE=cosyvoice-v3-flash-vd-gulu10-…`）；补 S2/S3/S5 实测结论（`qwen3-asr-flash` 不返回 confidence/词级时间戳；声学阈值需 F2 校准；Vercel 注册受阻→改阿里云函数计算 FC 上线与默认域名注意）；§3.10 增补 `data/window-state.json` 辅助文件与 `runtime-state.json` 的 `firstTalkHintShown` / `lastLaunchDate` 字段；新增 §7.2.1 W1 Day 3–5 实施记录；§2.1 注明 W1 动画以 CSS transform/opacity 实现、视图状态先用 React 本地状态 |

---

## 目录

- [1. 方案概述](#1-方案概述)
- [2. 技术选型](#2-技术选型)
- [3. 架构规范](#3-架构规范)
- [4. 代理服务设计（API 契约）](#4-代理服务设计api-契约)
- [5. 项目目录结构](#5-项目目录结构)
- [6. 配置与环境变量](#6-配置与环境变量)
- [7. 实现步骤](#7-实现步骤)
- [8. 部署方案](#8-部署方案)
- [9. 技术风险与应对](#9-技术风险与应对)
- [10. 交付物清单](#10-交付物清单)
- [附录 A：PRD 追溯表](#附录-aprd-追溯表)

---

## 1. 方案概述

### 1.1 目标与硬约束

一句话：**一套 TypeScript 代码库**，同时产出 Electron 透明桌宠（完整能力）与浏览器可体验的 Web 演示版；所有 AI 与外部数据能力走一个**无状态轻量代理**，API key 不进入客户端与 Git；记忆、设置、埋点全部**本地优先**。

从 PRD 提炼的硬约束（方案设计必须满足）：

| 类别 | 约束 | 来源 |
|---|---|---|
| 形态 | Windows 10（1909+）/ 11 x64；透明、无边框、置顶、点击穿透桌宠窗 360×420；托盘、开机自启动、单实例 | F1 / F14 / NFR-1 |
| 复用 | Web 演示版复用同一套界面代码，仅桌面浏览器，模拟桌面感知 + 最小演示控制台 4 按钮 | F13 / NFR-3 |
| 延迟 | 松手→首条气泡 P50 ≤5s / P95 ≤10s / 最坏 ≤12s；LLM 超时 8s 走本地兜底；TTS 超时 8s 退回文字 | F2.3 / NFR-2 |
| 性能 | 待机 CPU <3%、内存 <400MB、冷启动 ≤5s、动画 ≥55fps、Web 首屏 ≤3s | NFR-2 |
| 安全 | 危机协议离线可用（本地关键词检测）；不存原始录音；不落盘窗口标题；禁忌词双保险 | F2.7 / NFR-5 / NFR-7 |
| 可靠 | 所有外部能力有降级路径；存储原子写；任何异常不弹技术错误 | NFR-4 |
| 成本 | 单活跃日 ≤¥0.5；LLM ≤150 tokens；TTS 高频句缓存；代理限流 | NFR-8 |
| 交付 | NSIS 安装包 ≤150MB、免管理员、卸载可选删数据；4 周内 Day 21 功能冻结 | NFR-10 / §9.2 |

### 1.2 架构总览

```
┌────────────────────────────── 咕噜客户端（桌面 / Web 演示）──────────────────────────────┐
│  apps/desktop（Electron）                        apps/web-demo（Vite 静态站）            │
│  ├─ main：窗口/托盘/自启动/IPC/前台感知/存储       ├─ DemoShell 假桌面 + 提示条 + 引导     │
│  │   └─ CoreRuntime（权威状态、定时器、主动引擎）  │   └─ CoreRuntime（同一套 core 包）      │
│  ├─ preload：contextBridge 白名单桥               └─ DemoConsole 4 按钮（注入模拟事件）   │
│  └─ renderer：React 视图层（packages/ui）          渲染层共用 packages/ui：                 │
│      桌宠 SVG · 气泡队列 · 举牌 · 输入面板 ·         PetSprite / Bubble / SignBoard /       │
│      设置 · 记忆 · 共练层 · 睡前层 · 危机卡片         Settings / Breathing / Bedtime /      │
│      录音 + 声学特征（AudioWorklet）· TTS 播放       CrisisCard / Toast / 录音与播放       │
│  packages/core（与平台无关）：状态机 · 主动引擎 · 记忆 · 对话编排 · 危机关键词 · 兜底台词库    │
│  packages/content（JSON 台词库 / Prompt / 禁忌词 / 热线 / Schema，版本化）                   │
└──────────────────────────────────────┬───────────────────────────────────────────────────┘
                                       │ HTTPS（不含 API key；桌面经主进程 Node fetch，Web 走浏览器 fetch+CORS）
┌──────────────────────────────────────▼───────────────────────────────────────────────────┐
│  apps/server：轻量代理（Hono，部署 Vercel；可平迁阿里云函数计算，接口契约不变）              │
│  POST /api/chat → LLM JSON + 后置校验   POST /api/asr → 语音识别   GET /api/weather → 天气     │
│  POST /api/tts → 动态语音合成   GET /api/tts/preset → 预设句   GET /api/briefing → B站热门   │
│  限流（IP/会话）· 超时控制 · 日志不含原文 · 环境变量托管 key                                 │
└──────────────────────────────────────────────────────────────────────────────────────────┘
外部依赖（均在代理服务端调用）：百炼 DashScope（Qwen / ASR / TTS，主）· 备选 DeepSeek / 火山 ·
免费天气接口 · B 站热门公开接口 · IP 定位
```

### 1.3 关键设计决策一览

| # | 决策 | 选择 | 核心理由 |
|---|---|---|---|
| D1 | 工程组织 | pnpm workspace monorepo（apps + packages） | 桌面端、Web 演示、代理共享类型 / core / UI / 台词库，一套代码三端复用 |
| D2 | 权威状态归属 | `CoreRuntime` 跑在桌面主进程；Web 演示跑在页面内；两者通过 `Bridge` 通信 | 桌面端定时器、存储、感知在 main 最可靠；core 不依赖 Electron/React，可单测、可复用 |
| D3 | 桌宠窗口 | 单个透明置顶窗 + `setIgnoreMouseEvents` 命中测试切换穿透 | 满足“仅宠物身体、气泡按钮区、举牌牌面接收鼠标，其余穿透”的硬验收 |
| D4 | 共练 / 睡前浮层 | 独立全屏透明 overlay 窗（按需创建、用完销毁），内含同一套 PetSprite | 规避多窗口层级顺序问题，控制常驻内存 |
| D5 | 代理框架 | Hono（Web 标准 Request/Response），Vercel Node Functions 托管 | 一份 handler 可移植到阿里云函数计算 / 腾讯云 SCF，兑现 PRD §7.1 备选方案 |
| D6 | AI 服务商 | 阿里云百炼 DashScope 为主（Qwen + ASR + TTS 同一平台），Provider 适配层可切 DeepSeek / 火山 | 一个平台覆盖 LLM/ASR/TTS，国内合规、统一计费与内容安全；适配层避免锁定 |
| D7 | 本地存储 | JSON 文件 + 原子写（临时文件→fsync→rename）+ `.bak` 备份 + schemaVersion 迁移；埋点用 JSONL | 与 PRD §7.2 数据模型逐项对齐；免原生模块编译，包体小；数据量级（数千条）足够 |
| D8 | 状态机 | XState v5（`packages/core/stateMachine`） | 状态/优先级/中断规则显式化，可单测；避免 UI 里散落布尔标志 |
| D9 | 输出安全 | 三层防线：本地关键词危机检测 → 模型 `severity` → 服务端后置校验/修复/兜底台词库 | 危机协议离线可用；禁忌词与字数双保险；最坏 200ms 内本地兜底 |
| D10 | Web 演示数据 | 纯内存（刷新即重置），不落盘 | 面试官每次打开都是干净状态，符合 F13“数据不持久或仅 localStorage” |
| D11 | TTS 缓存 | 客户端本地 `audio_cache/`（sha256(text+voice+rate)）+ 高频台词首启后台预热；服务端仅缓存白名单预设句，不缓存动态个人台词 | 降成本、零延迟；避免敏感对话文本落到 CDN / 服务端缓存 |

### 1.4 实现口径细化（与 PRD 对齐）

PRD 中有几处示例与约束存在张力或留白，本方案统一口径如下（如评审有不同意见，均为单点可改）：

| 议题 | PRD 原文的张力 / 留白 | 本方案口径 | 落点 |
|---|---|---|---|
| `emotion` / `follow_up_result` 枚举语言 | §7.4 示例用英文 `tired`，字段约束却列中文枚举 | 统一英文 code + 中文映射表，由 `packages/shared` 唯一 Schema 定义 | §3.12 |
| 检索“最多 3 条”与“未闭环事件额外注入” | F3 写“每次最多注入 3 条”，§7.3 写“未闭环且到窗口的事件额外注入” | 未闭环且在窗口的事件必占 top 3 中 1 席，注入总数仍 ≤3 | §3.7 |
| 开机小报是否必须调用模型 | F5 “若模型不可用，用模板拼接” | 问候与分享默认本地模板（保 1.5s / 5s 预算），预算内可选模型润色，失败即模板 | §3.6 |
| 回访“还是有点难受”是否闭环 | F3 未明说 | `closed=true, follow_up_result=still_low`（每事件仅回访 1 次）；完成呼吸共练另记 `soothed_at` | §3.7 |
| 超时 8 秒与“最坏 ≤12 秒”的算术 | ASR 4s + LLM 8s + 兜底 0.2s = 12.2s | 客户端聊天 deadline 7.8s、服务端总 7.7s、上游 7.2s：4 + 7.8 + 0.2 = 12.0s | §4.4 |
| 安静 1 小时与固定仪式 | 验收要求“期间无任何主动气泡和语音” | 安静 1 小时优先级最高，压制含开机小报、睡前仪式在内的全部主动 | §3.5 |
| TTS 预设句缓存与文案更新 | 仅说“同一文本同一音色复用缓存” | 预设句走 `GET /api/tts/preset?...&v=<CONTENT_VERSION>`，服务端查表取文案，CDN 按 URL 版本自动失效；动态句仅客户端本地缓存 | §4.2 |

---

## 2. 技术选型

### 2.1 选型总表

| 层 | 技术 | 说明 |
|---|---|---|
| 语言 | TypeScript 5.x（strict） | 全仓库统一，前后端共享类型 |
| 包管理 | pnpm workspace | 依赖去重、workspace 协议、安装快 |
| 运行时 | Node.js 20 LTS（或 22 LTS） | 仓库 `.nvmrc` + `package.json#engines` + `packageManager` 锁定版本；主进程与代理函数统一 |
| 桌面壳 | Electron（初始化时最新稳定版，锁 lockfile） | PRD 指定；透明窗 / 托盘 / 自启动 / powerMonitor 能力齐全 |
| 桌面构建 | electron-vite + electron-builder | main / preload / renderer 三入口 Vite 构建；NSIS 打包 |
| UI | React 18+ + Vite | 桌面 renderer 与 Web 演示共用组件 |
| UI 状态 | Zustand（W2+ 按需引入） | 轻量视图状态（菜单开关、面板状态等）；W1 视图状态用 React 本地状态，核心状态全部在 CoreRuntime |
| 动画 | CSS transform/opacity + SVG + CSS 变量（motion/framer-motion 按需引入） | W1 的呼吸 / 眨眼 / 小动作 / 拖拽 / 落地 Q 弹均用 CSS 动画实现（≥55fps、支持减弱动效）；弹簧参数 stiffness 170 / damping 20 留作后续 motion 引入参数；呼吸 4s 吸 6s 呼 |
| 状态机 | XState v5 | 咕噜状态机（§3.4） |
| 校验 | Zod | IPC 载荷、设置、LLM 输出、API 请求响应全链路校验 |
| 本地存储 | Node `fs` 封装（JSON + JSONL） | 原子写、备份、迁移（§3.10） |
| 音频采集 | Web Audio API + AudioWorklet | 16kHz 单声道 PCM，本地声学特征，WAV 编码 |
| 音频播放 | HTMLAudioElement / Web Audio（单通道，可打断） | 同一时刻最多 1 条语音 |
| 代理服务 | Hono + Vercel Functions（Node.js runtime） | 备选：阿里云函数计算 3.0（同一 Hono 应用） |
| 限流 | Upstash Redis / Vercel KV（`@upstash/ratelimit`），无配置时内存兜底 | 按 IP + 会话 |
| AI 能力 | 百炼 DashScope：Qwen（LLM，S3 定稿 `qwen-plus`，备选 `qwen-flash`）、`qwen3-asr-flash`（ASR，S3 定稿）、CosyVoice（TTS，S3 定稿 `cosyvoice-v3-flash` + 音色设计 gulu10）；Provider 适配层可切 DeepSeek / 火山引擎 | 模型名、音色 ID 全部配置化（`LLM_MODEL` / `TTS_VOICE`） |
| 外部数据 | 免费天气接口（Open-Meteo 或和风天气免费额度）+ IP 定位（ip-api 等，服务端缓存）；B 站热门公开接口（服务端缓存 + 过滤） | 全部经代理，客户端只认统一契约 |
| 前台感知 | `active-win`（主）；常驻 PowerShell 辅助进程（备选） | 每 5s 采集，仅内存分类，不落盘标题；打包时需 `asarUnpack` 解包其平台二进制 |
| 测试 | Vitest（单测）+ Playwright（Web E2E + Electron E2E）+ MSW/Mock Provider | 规则类纯函数 100% 覆盖优先 |
| CI/CD | GitHub Actions → Vercel（代理 + Web 演示）/ GitHub Release（桌面安装包） | PR 跑 lint + test + build；tag 出包 |
| 内容校验 | 自研脚本 `scripts/check-content.ts` | 字数三档、禁忌词、Schema、8 类兜底各 ≥3 条 |

### 2.2 核心选型说明

1. **为什么不用 SQLite？**
   PRD §7.2 的数据模型就是文件表；MVP 单用户本地数据量在千条级，JSON 读写足够。`better-sqlite3` 需要原生模块重编译、增大包体与 CI 复杂度。封装 `StorageAdapter` 接口后，后续版本可无痛替换。
2. **为什么 CoreRuntime 不写进 renderer？**
   桌面端主动引擎、回访调度、前台感知、存储都需要在窗口隐藏/未聚焦时可靠运行，放主进程最稳；且 renderer 崩溃不影响数据层。Web 演示则把同一个 `CoreRuntime` 跑在页面内，`Bridge` 换成 `LocalBridge`，逻辑 100% 一致。
3. **为什么用 Hono 而不是 Next.js / Express？**
   只需要少量业务 API 路由（chat / asr / tts / tts-preset / weather / briefing，外加 /api/health），不需要 SSR/前端框架。Hono 基于 Web 标准，产物薄、冷启动快，Vercel 与阿里云函数计算都有官方适配，满足“国内访问不稳定时切换托管、契约不变”。
4. **为什么用 XState？**
   咕噜有 16 个状态、状态优先级与打断规则（PRD §4.6），手写 `if/else` 极易在“共练中点击咕噜”“陪看中触发睡前”等组合上出错。XState 的 guard、延时、事件可枚举，直接对应验收用例。
5. **为什么选 `active-win` + 备选常驻 PowerShell？**
   `active-win` 跨平台、API 简单，返回进程名与标题；若实测每 5s 拉起子进程开销或稳定性不达标，切换为常驻 PowerShell/C# 辅助进程（stdin/stdout JSON 行），对上层 `ForegroundWatcher` 接口透明。
6. **为什么不引入 Live2D / 原生 C++ 插件 / 账号体系？**
   均在 PRD 非目标或后续版本中；SVG 200×200 + 状态动画足以支撑人设与帧率目标，且包体友好。

### 2.3 AI 与外部能力选型

| 能力 | 主选 | 备选 | 关键配置 | 降级（PRD §7.6） |
|---|---|---|---|---|
| 对话大模型 | 百炼 Qwen（S3 实测定稿 `qwen-plus`：24/24 合规、p50 1448ms / p95 2186ms；备选 `qwen-flash`：p50 809ms / p95 1230ms） | DeepSeek `deepseek-chat`、火山方舟豆包 | `LLM_MODEL`、`temperature=0.7`、`max_tokens=150`、上游 `timeout=7.2s`（客户端 deadline 7.8s，§4.4）、支持 `response_format=json_object` | 超时（8s 内兜底）/非 200/校验失败 → ≤200ms 本地兜底短句 + `degrade_event` |
| 语音识别 | 百炼 `qwen3-asr-flash`（S3 定稿：OpenAI 兼容 chat/completions + input_audio；S2 实测 10s+ 语音 951–1438ms） | 火山引擎 ASR、腾讯云 ASR、`paraformer-v2`（异步任务需公网 URL，仅记录备选） | 16k 单声道 WAV，≤30s；**不返回 confidence 与词级时间戳** → 契约 `confidence/words` 可为 `null`，语速以 ASR 文本字数/秒计算 | 自动重试 1 次 → 提示“没听清” → 引导打字 |
| 语音合成 | 百炼 `cosyvoice-v3-flash` + 音色设计 **gulu10「奶声小宝宝·慢吞吞」**原版默认参数（S3 定稿写入 `TTS_VOICE`；PRD 默认“温柔软糯”即此音色；16/16 成功 avg 963ms / p95 1586ms） | 火山引擎 TTS | 语速 0.9×、默认音量 80；单条 ≤60 字；输出 MP3 | 8s 超时/失败 → 纯文字气泡；连续失败 2 次本次会话静音，下次启动重试 |
| 天气 | Open-Meteo（免 key）或和风天气免费额度 | 任一无 key 公共接口 | 城市 = 客户端 IP 定位（代理侧完成并缓存）+ 用户手填优先；上游 1s 超时（§4.4） | 省略天气，不报错 |
| B 站热门 | `api.bilibili.com/x/web-interface/popular` 公开接口（代理侧带 UA、缓存 15 分钟） | 失败直接打开热门页 | 只取公开列表字段 `bvid/title/owner/tname/desc/rcmd_reason` | 跳过分享 / 菜单陪看打开 `https://www.bilibili.com/v/popular/all` |
| IP 定位 | 免费 IP 定位接口（代理侧按请求 IP 查询并缓存到城市级） | Vercel 地理请求头 | 只返回城市名，不存精确位置 | 城市为空 → 省略天气 |
| 前台窗口 | `active-win` | 常驻 PowerShell helper | 每 5s 一次；仅返回 `{processName, title, category}` 到内存 | 初始化失败 → 静默关闭感知类主动，其余正常 |

> 说明：模型名、音色 ID、价格以各平台控制台上线前核对为准，全部写在环境变量与配置文件中，不写死代码。

---

## 3. 架构规范

### 3.1 分层与依赖规则

```
apps/desktop / apps/web-demo
   ├─▶ packages/ui ──────▶ packages/shared
   ├─▶ packages/core ────▶ packages/content ──▶ packages/shared
   └─▶ packages/shared
apps/server
   ├─▶ packages/content ──▶ packages/shared
   └─▶ packages/shared
```

强约束（用 ESLint `import/no-restricted-paths` 或 dependency-cruiser 在 CI 检查）：

| 规则 | 说明 |
|---|---|
| `packages/core` 零平台依赖 | 不 import `electron`、`react`、`fs`、`window`；平台能力一律通过注入的接口（Storage / Clock / Net / Foreground / System / Telemetry） |
| `packages/ui` 零 Electron 依赖 | 不 import `electron`、`packages/core` 内部实现；只接收 `Bridge`（React Context 注入）与纯展示 props |
| `packages/content` 纯数据 | 只有 JSON 与 Prompt 文本 + 导出；不含逻辑 |
| `apps/server` 不依赖客户端包 | 只复用 `packages/shared`（API 类型）与 `packages/content`（Prompt / 禁忌词 / 危机词 / 热线） |
| 所有跨边界数据 | 必须经过 Zod Schema 校验（IPC、HTTP、存储读写、LLM 输出） |

**核心接口（依赖倒置）**，定义在 `packages/core/src/ports.ts`：

```ts
interface StoragePort { read<T>(name: string): Promise<T | null>; write<T>(name: string, data: T): Promise<void>; appendEvent(e: TelemetryEvent): Promise<void>; /* ... */ }
interface ClockPort { now(): Date; setTimeout(fn: () => void, ms: number): Disposable; }
interface ApiPort { chat(req: ChatRequest, signal: AbortSignal): Promise<ChatResponse>; asr(audio: AudioBlob, signal: AbortSignal): Promise<AsrResponse>; tts(req: TtsRequest, signal: AbortSignal): Promise<ArrayBuffer>; weather(city: string | null, signal?: AbortSignal): Promise<WeatherData>; briefing(signal?: AbortSignal): Promise<BriefingData>; }
interface ForegroundPort { start(onChange: (snap: ForegroundSnapshot) => void): void; stop(): void; }
interface SystemPort { openExternal(url: string): Promise<void>; }  // 仅允许白名单域名
interface AudioPort { /* 由 renderer 实现：录音控制、播放 TTS、停止 */ }
```

### 3.2 桌面端进程与窗口模型

| 进程 / 窗口 | 职责 | 关键配置 |
|---|---|---|
| `main` | 应用生命周期、单实例锁、窗口管理、托盘、开机自启动、IPC 白名单、`CoreRuntime` 宿主、`FileStorage`、`ForegroundWatcher`、`IdleWatcher`、日志 | 只有一个 main 进程 |
| `preload` | `contextBridge.exposeInMainWorld('gulu', ...)` 暴露极窄 API：`invoke(command, payload)` / `on(event, cb)` / `off`；不暴露 `ipcRenderer` 原对象、不暴露 Node | `contextIsolation: true`、`sandbox: true`、`nodeIntegration: false` |
| 桌宠主窗口（常驻） | 360×420 透明置顶：咕噜本体、气泡、举牌、输入面板、快捷菜单、首次引导、Toast、危机卡片、陪看形态 | `transparent: true, frame: false, alwaysOnTop: true, skipTaskbar: true, hasShadow: false, resizable: false`；默认右下角距右/下 24px；`showInactive()` 不抢焦点 |
| 全屏浮层窗口（按需） | 呼吸共练（柔光 + 呼吸圆 + 咕噜）与睡前仪式（35% 暖暗遮罩 + 卡片）；内部复用 `PetSprite` 与桥接层；打开时主窗隐藏，关闭恢复 | 覆盖当前屏 `workArea`；`transparent: true, alwaysOnTop: true`；用完 `destroy()`，控制内存 |
| 设置窗口（按需） | 720×560 可缩放，最小 640×480，5 个标签页；关闭即销毁 | 独立 BrowserWindow；与主窗共享同一 `CoreRuntime` |
| 托盘 | 左键显示/隐藏（主窗 + 浮层）；右键菜单：显示/隐藏咕噜、设置、今日陪伴、退出 | `Tray` + `nativeImage`；图标丢失时仍可通过右键咕噜退出 |
| Web 演示 | 单页面：假桌面背景（静态模拟 B 站页 + 文档窗口）、顶部提示条、首次 1 屏手势说明、右下角最小演示控制台抽屉 | 所有浮层用 DOM 层渲染，不注册真实系统能力 |

**窗口层级**（PRD §4.2）：桌面 → 咕噜本体（含陪看形态/角标）→ 气泡 → 举牌 → 呼吸共练层 → 睡前层 → 设置窗口 → 首次引导。主窗内 DOM 层级与之一致；浮层窗出现时位于主窗之上并在其内部完成该层全部绘制。

**菜单项与今日陪伴**（PRD F1 / UI-16）：
- 快捷菜单（右键咕噜）：和咕噜说话（打字）、竖起耳朵（语音）、陪我呼口气、陪我看会儿 B 站、安静 1 小时、（分隔线）设置、隐藏咕噜、退出；
- 托盘菜单（右键托盘）：显示/隐藏咕噜、设置、今日陪伴、退出；今日陪伴面板（UI-16）展示认识天数、互动次数、摸头/共练/陪看次数（来自 `relationship` 与 `proactive_log` 聚合）。

**窗口位置与 DPI 规范**：
- 坐标统一使用 DIP；位置持久化存 `{ displayId, x, y }`（显示器的 `id` 取自 `screen.getDisplayMatching`）。
- 监听 `screen` 的 `display-metrics-changed` / `display-removed` / `display-added`，启动时与屏幕变化后统一调用 `clampToWorkArea(bounds, display.workArea)`：保证宠物区域完整落在工作区内（距边 ≥ 0）。
- 拖动：按下后位移 >8px 进入拖动；由 main 的约 60Hz 光标跟随循环移动窗口（详见 §3.8 第 6 步），松手保存位置并触发 Q 弹落地动画；拖动期间禁止进入录音。
- 显示缩放 100%–200% 由 Electron DIP 自动适配；Self-drawn 尺寸（140px 等）使用 CSS px。

### 3.3 CoreRuntime 与通信契约（Bridge / IPC）

**一切状态变更单向流动**：UI 发送 `Intent` → CoreRuntime 处理 → 发出 `Snapshot / Effect` → UI 渲染或执行音频等副作用。

```ts
// packages/shared/src/bridge.ts（节选）
type UiIntent =
  | { type: 'pet/click' } | { type: 'pet/longpress-start' } | { type: 'pet/longpress-cancel' }
  | { type: 'pet/drag-start' } | { type: 'pet/drag-end' }
  | { type: 'pet/double-click' } | { type: 'pet/context-menu' } | { type: 'pet/hover'; inside: boolean }
  | { type: 'listening/finish' }
  | { type: 'voice/recorded'; audio: ArrayBuffer; durationMs: number; features: AcousticFeatures }
  | { type: 'voice/cancel' } | { type: 'voice/too-short' }
  | { type: 'text/send'; text: string } | { type: 'text/panel-close' }
  | { type: 'bubble/dismiss'; id: string } | { type: 'bubble/action'; id: string; action: BubbleAction }
  | { type: 'invite/accept' } | { type: 'invite/decline' } | { type: 'correction/no'; emotion: string }
  | { type: 'sign/tapped' }
  | { type: 'settings/update'; patch: DeepPartial<Settings> }
  | { type: 'memory/delete'; id: string } | { type: 'memory/clear' } | { type: 'memory/confirm-clear' }
  | { type: 'breathing/exit'; reason: 'done' | 'manual' | 'esc' }
  | { type: 'bedtime/action'; action: 'sleep' | 'snooze' | 'close' }
  | { type: 'watch/exit'; reason: 'manual' | 'left' | 'timeout' }
  | { type: 'crisis/close' } | { type: 'menu/action'; item: MenuItem }
  | { type: 'proactive/quiet-1h' } | { type: 'companion/open' } | { type: 'onboarding/step'; step: number; data?: OnboardingData }
  | { type: 'demo/action'; action: 'simulate-late-night' | 'simulate-followup' | 'trigger-bedtime' | 'toggle-day-night' };

// 仅主进程 / 宿主产生、直接送入 CoreRuntime 的内部事件（不经 renderer IPC）
type HostEvent = { type: 'app/resume' } | { type: 'app/unlock' } | { type: 'user/active' };

// invite/accept | invite/decline 作用于当前活跃邀请（同一时刻最多 1 个）；
// 其余带按钮的气泡（回访、开机小报等）统一走 bubble/action { id, action }

type CoreEffect =
  | { type: 'bubble/show'; bubble: BubbleSpec; actions?: BubbleActionSpec[] }
  | { type: 'bubble/hide'; id: string } | { type: 'bubble/clear' }
  | { type: 'pet/action'; action: PetAction }
  | { type: 'sign/show'; text: string; countdown?: { from: 1; to: 10; intervalMs: 2000 } } | { type: 'sign/hide' }
  | { type: 'tts/speak'; bubbleId: string; text: string; priority: 'normal' | 'soft' }
  | { type: 'tts/stop' } | { type: 'sfx/play'; name: SfxName }
  | { type: 'overlay/open'; kind: 'breathing' } | { type: 'overlay/open'; kind: 'bedtime'; card: BedtimeCard }
  | { type: 'overlay/close' } | { type: 'window/show-settings'; tab?: SettingsTab }
  | { type: 'window/open-companion' } | { type: 'toast/show'; text: string }
  | { type: 'pet/set-size'; px: 100 | 140 | 180 } | { type: 'pet/set-always-on-top'; on: boolean }
  | { type: 'apps/open-bilibili'; bvid?: string } | { type: 'crisis/show'; card: CrisisCard }  // 无 bvid → 打开热门页
  | { type: 'onboarding/advance'; step: number } | { type: 'state/snapshot'; snapshot: CoreSnapshot };
```

- **通道命名**：`gulu:intent`（renderer → main，`ipcRenderer.invoke`）、`gulu:effect`（main → renderer，`webContents.send`）、`gulu:sync`（全量快照，用于设置窗口/浮层初始化与重连）。
- main 侧 `handlers.ts` 用 Zod 逐个校验 intent，校验失败只记 warn 日志，不抛到 UI。
- 每次 `Snapshot` 附带递增 `rev`，UI 丢弃旧版本，避免气泡/状态乱序。
- **时间与定时**：CoreRuntime 只持有一个 1s tick（驱动睡前到点、回访窗口、主动调度）和一个 5s 采样 tick（供 `IdleWatcher` 读取系统空闲时间、`ForegroundWatcher` 采集前台窗口并更新快照）；两者复用同一调度器，不创建大量 `setInterval` 或重复轮询。由于定时逻辑全部在主进程，renderer 保持默认 `backgroundThrottling: true`——窗口隐藏/未聚焦时暂停动画与渲染以省电，主进程 tick 不受影响；Web 演示在标签页隐藏时暂停 tick，恢复时按时间戳重算条件（不补发错过的气泡）。

### 3.4 状态机规范

用 XState 实现 PRD §4.6 全部状态；**视觉状态**（表情/动作）与**行为状态**叠加：`behaviorState` ∈ `{ idle, dozing, listening, thinking, speaking, petted, dragged, ignored, remind, breathing, watching, bedtime, sleeping }`；`overlayState` ∈ `{ none, breathing, bedtime, settings, onboarding }`；`online` 作为正交状态。

| 状态 | 进入条件 | 主要效果 | 退出条件（事件） |
|---|---|---|---|
| startup | 应用启动 | 探头伸懒腰动画；1.5s 后转 idle 或 onboarding | 定时 → idle/onboarding |
| idle | 默认 | 呼吸、眨眼（3–6s 随机 120ms）、视线跟随鼠标、待机小动作（20–40s 加权：打哈欠/伸懒腰/追尾巴/看窗外，不冒泡）；开始计 15 分钟无互动 | 任意互动 / 主动事件；15 分钟 → dozing |
| dozing | idle 15 分钟无互动 | 闭眼、呼吸放缓、偶尔耳朵动；不主动出声 | 任意互动 / 主动事件 → 对应状态 |
| listening | 按住 ≥ 0.4s / 菜单“竖起耳朵” | 耳朵竖起、涟漪环（AudioWorklet 音量驱动）、“我在听…” + 计时；最长 30s 自动结束；<0.8s 判误触不发 AI；录音中再点咕噜=提前结束发送；取消=拖出 80px/右键/取消按钮 | 松开/发送 → thinking；取消 → idle；超 30s → thinking |
| thinking | 录音结束等待 | 歪头；1.2s 未返回追加「嗯…」动画；结果到达 → speaking | 回应到达 → speaking；超时兜底 → speaking |
| speaking | 气泡/TTS 播放 | 气泡逐字出现 + 嘴部微动；同刻仅 1 气泡（队列） | 播放/展示结束 → idle（或保持会话）；点击咕噜打断 TTS |
| petted | 单击（<0.4s 且位移 <8px） | 眯眼 + 咕噜声；30% 概率冒一句 | 1.5s → idle |
| dragged | 按住移动 >8px 且未开始录音 | 惊讶表情、小短腿摆动；限制在工作区 | 松手 → 落地 Q 弹 → idle 并保存位置 |
| ignored | 举牌/主动发起后未获回应 | 垂耳 2s → 自己蹲到一边 idle；**绝不发第二条** | 2s → idle；关联主动日志 `ignored=true` |
| remind | 主动引擎（深夜举牌等） | 举牌层；默认 8s 放下；深夜数数约 20s；不抢焦点 | 超时/点击牌子或咕噜 → 对应结束（点击则跳一下「好，继续吧。」） |
| breathing | 接受邀请 / 菜单 | 打开浮层；4s 吸 6s 呼 × 3 轮；每轮轻铃；可静音；Esc/点空白/结束按钮退出 | 完成或退出 → 关闭浮层、记录埋点；若由情绪回应进入，则在对应情绪事件记 `soothed_at` |
| watching | 进入陪看 | 缩小至 110px 停靠右下；悬停显示「结束陪看」；开场 30s 静默；≥60s 间隔最多 3 条本地台词；默认无语音；离开视频页连续 2 分钟或 90 分钟上限自动退出 | 手动/自动退出 → 恢复尺寸位置 |
| bedtime | 到点且用户在电脑前（含 30 分钟内补发） | 打哈欠 + 睡前浮层卡片；贪睡 10 分钟仅一次；第二次卡片仅一个按钮；可点遮罩关闭 | sleep / snooze / close |
| sleeping | 选择去睡 / 贪睡用尽无回应 / 夜间睡眠态 | 闭眼轻呼吸，不主动出声；当晚不再主动打扰 | 次日早晨 / 点击咕噜 / 勿扰结束 |
| offline | 网络不可用（正交标记） | 动画、待机、摸头、共练、陪看退出提示正常；AI 用本地兜底 | 网络恢复 |

**优先级与打断规则（硬编码进 guard）**：
- 优先级：对话/共练/陪看/睡前 > 主动提醒 > 待机小动作 > 打盹；`sleeping` 是夜间/勿扰/贪睡用尽后的静默形态。
- 任意用户主动操作可打断非紧急状态：点击咕噜停止 TTS；Esc/点空白退出共练与睡前遮罩；进入陪看/睡前/共练前先 `tts/stop`。
- 同一时刻只允许一个对话/共练/陪看/睡前流程（`overlayState` 互斥）。
- 主动引擎在 `listening/thinking/speaking/breathing/watching/bedtime` 期间不派发新的主动事件。

### 3.5 主动引擎规范

位置：`packages/core/src/proactive/`。采用**纯函数评估 + 单一调度 tick**，便于注入假时钟做边界测试。

```ts
interface ProactiveContext {
  now: Date; localDate: string;            // 本地自然日 YYYY-MM-DD
  behavior: BehaviorState; overlay: OverlayState;
  userActive: boolean;                     // powerMonitor.getSystemIdleTime() < 120s
  foreground: ForegroundCategory;          // video/work/meeting/game/other/unknown
  videoContinuousMs: number; workContinuousMs: number;
  quietUntil: number | null;               // 安静 1 小时
  dnd: { start: string; end: string }; firstActiveTrigger: 'launch' | 'resume' | null;  // HH:mm，默认 23:30–08:00；今日首次活跃来源（未发生为 null）
  dailyOptionalSent: number; lastOptionalAt: number | null;
  rhythm: 'low' | 'standard' | 'high'; consecutiveIgnored: number;
  bedtimeState: { nightKey: string; firstSentAt: number | null; snoozedAt: number | null; secondSentAt: number | null; closed: 'slept' | 'snoozed_done' | 'mask_closed' | null };
  lateNightCount: number; lastLateNightAt: number | null;
  followUp: { events: MoodEvent[] }; briefing: { sentToday: boolean }; onboardingDone: boolean;
  pendingFollowUpDelayUntil: number | null;  // 开机小报同日时回访顺延 60 分钟
}
type Decision =
  | { kind: 'none' }
  | { kind: 'briefing'; trigger: 'launch' | 'resume' }
  | { kind: 'follow_up'; event: MoodEvent }
  | { kind: 'late_night_sign' }
  | { kind: 'bedtime'; mode: 'first' | 'snooze' | 'catch_up' }
  | { kind: 'sedentary' };
```

触发配置表（`packages/content/rules/proactive-rules.json`，可调）：开机之礼（每日 1 次，固定仪式不占额度）、未闭环回访（每事件 1 次，占额度）、深夜刷视频（23:00–02:00，视频前台连续 ≥40 分钟，容忍 ≤3 分钟切换；每晚 ≤2 次且间隔 ≥90 分钟；占额度）、睡前仪式（默认 23:30，每晚 1 次 + 贪睡 1 次，不占额度；到点不在电脑前则 30 分钟内首次活跃补发一次）、久坐（P1：工作学习连续 60 分钟，每日 ≤2 次、间隔 ≥90 分钟）。

**额度与节奏**（默认“标准”）：

| 节奏 | 每日可选主动上限 | 两次可选主动最小间隔 |
|---|---|---|
| 少 | 2 | 120 分钟 |
| 标准 | 4 | 60 分钟 |
| 多 | 6 | 45 分钟 |

**硬规则实现顺序（评估流水线）**：
0. 前置守卫（对所有主动一视同仁）：同一触发当天已发过则跳过（固定仪式与设有多次额度的触发按自身规则：深夜刷视频每晚 ≤2 次且间隔 ≥90 分钟、久坐 P1 每日 ≤2 次且间隔 ≥90 分钟）；用户“安静 1 小时”（`quietUntil > now`）期间不派发**任何**主动（含开机小报、睡前仪式、深夜举牌），仅保留用户主动交互（PRD F4 验收：期间无任何主动气泡和语音）；
1. 互斥检查（正在 listening / thinking / speaking / breathing / watching / bedtime / sleeping，或 overlay 为 breathing / bedtime / onboarding → 全部 none；打开设置窗不阻止主动）；
2. 固定仪式：first-active → briefing（首次引导未完成不播，引导完成后当天可补播一次）；bedtime 到点/补发/贪睡（勿扰时段内仍允许）；
3. 深夜刷视频举牌：不受勿扰时段阻止（仅举牌 + 牌面文字，不语音、不出气泡），但需非睡前/睡觉状态、非对话、不处于 quietUntil，当晚次数与间隔满足；按 PRD 计为可选主动，占用每日额度并受最小间隔约束，触发清单中更严格的 90 分钟间隔从严执行；
4. 可选主动（回访 / 久坐 等）：依次检查 勿扰（23:30–08:00）→ 会议/游戏类（P0 按前台类别；全屏检测为 P1-4）→ 每日额度与最小间隔 → 触发自身频率（回访另有 `follow_up_due/expires`（§3.7）、10:00–21:00、用户在场空闲等条件）；
5. 开机之礼与回访同时满足：先播 briefing，回访顺延到 60 分钟后用户空闲时（`pendingFollowUpDelayUntil`），仍只 1 次；
6. “被回应”定义：展示期（气泡停留 / 举牌 8s 或 ~20s 数数）内用户点击咕噜、牌子或任一按钮即记 responded；展示期结束仍无互动 → `proactive_log.ignored=true`，状态进 `ignored` 2s；**连续 2 次忽略 → 生效节奏自动降一档**（`effectiveRhythm = 原设置降一档`，最低到“少”），直到用户再次互动恢复；
7. 每次触发写 `proactive_log` 与埋点 `proactive_sent / proactive_ignored / proactive_responded`。

**勿扰时段（默认 23:30–08:00）例外矩阵**：睡前仪式照常；深夜刷视频提醒仅举牌 + 牌面文字；开机小报仅文字气泡（含登录即启动场景，不在勿扰结束后补语音）。

**跨午夜“每晚”键定义**：`nightKey = localHour < 2 ? 前一日 : 当日`。深夜刷视频的“每晚 ≤2 次”（23:00–02:00）、睡前仪式的 `firstSentAt` / 贪睡（设置范围 21:00–01:00）都挂在 `nightKey` 上，避免 00:00 重置计数或贪睡跨午夜后重复触发；`dailyOptionalSent`、`firstActiveTrigger`、`briefing.sentToday` 仍按本地自然日。

### 3.6 对话与 AI 链路规范

**流程时序（语音；文字路径跳过 ASR，从第 5 步起相同）**：

```
[1] Renderer  ──长按 ≥0.4s──▶ 涟漪环 + 「我在听…」（最长 30s，可取消/提前结束发送）
[2] Renderer  ──松开──▶ intent: voice/recorded { 16k WAV, AcousticFeatures, durationMs }
[3] Main      ──本地检查──▶ durationMs < 800ms → 兜底「嗯？我刚刚没听清。」（不调 AI）
                          否则记录 listen_end 埋点 → POST /api/asr（失败重试 1 次，≤30s 音频）
[4] Proxy     ──ASR──▶ 返回 { text, confidence, words } 给 Main
[5] Main      ──本地危机关键词扫描（离线可用；命中 → 直接走危机协议并短路，不请求 LLM）
                          → 组装 ChatRequest──▶ 转写 + 声学特征 + emotion_hint + 最近 ≤5 轮
                          + ≤3 条记忆 + 时间/星期 + 前台类别 + 关系天数 + scene
[6] Proxy     ──POST /api/chat──▶ LLM（JSON, temperature 0.7, max_tokens 150，上游超时 7.2s）
                          → 后置校验/修复一次 → 仍不通过/超时则服务端兜底（meta.degraded）
[7] Main      ──再次校验返回 + 危机判定──▶ effect: bubble/show（逐字 ≤100ms）+ pet/action + tts/speak
[8] Renderer  ──先出文字气泡──▶ 本地 audio_cache 命中则立即播报；未命中请求 /api/tts（预设句走 /api/tts/preset）
                          （8s 超时/失败 → 静默退回纯文字，不阻塞气泡）
```

**核心编排（`packages/core/src/dialogue/`）**：

| 模块 | 职责 | 关键规则 |
|---|---|---|
| `session.ts` | 会话与多轮 | 保留最近 5 轮（约 10 条）上下文；同一时刻一个会话；用户连发 2 条消息时加锁防重复提交；每次回应最多 1 个邀请（仅疲惫/低落/焦虑，拒绝后不追问）；用户表示“没事了/好点了”温和收尾不纠缠；连续倾诉最多 2 次追问邀请 |
| `contextAssembler.ts` | 组装请求 | 只发前台**类别**，不发窗口标题；记忆检索最多 3 条（§3.7）；注入 `corrections` 负例提示；`raw_text` 不落盘默认关闭 |
| `ui/audio/acousticFeatures.ts`（renderer 侧，结果随 intent 回传；core 只消费结果，不做 DSP） | 声学特征 | 音量 = RMS 分档 low/normal/high；音高起伏 = 自相关基频序列方差分档；停顿 = 能量 VAD 静音段占比与最长静音；语速 = 优先用 ASR 词级时间戳字数/秒（ASR 返回后由 Main 补算），否则用浊音段突发计数近似；统一输出 `{rate, volume, pitch_variance, pause}` 四项三档枚举（取值见 §3.12） |
| `emotionHint.ts` | 本地情绪提示（可选 `emotion_hint`） | 关键词 + 声学规则给出 hint；仅作模型参考，可为 null；不做最终判定 |
| `responseValidator.ts` | 客户端兜底校验 | 再校验一次服务端返回（防代理异常）；不通过 → 本地兜底 |
| `fallback.ts` | 本地兜底选择 | 8 类（疲惫/低落/焦虑/烦躁/开心/平静/离线/听不清）× ≥3 条；根据 `emotion_hint`/关键词/离线态选取；输出仍是完整结构化回应（含 action，invite 仅在疲惫/低落/焦虑出现） |
| `crisis.ts` | 危机协议 | 见下 |
| `bubbleComposer.ts` | 气泡拆分与队列 | 字数含标点（用 `Intl.Segmenter` 按字素计数）；情绪回应 ≤20 字/条，引导提示与小报分享 ≤30 字/条，总长 ≤40 字，最多 2 条；超长或超 2 行才拆；同一时刻 1 个气泡，队列播放；停留 = 4s + 0.15s/字（上限 10s），点击可收起 |
| `ttsController.ts` | 播报调度 | 播报前做文本规范化（去除「（眯起眼睛）」等动作、颜文字、emoji，仅朗读台词）；新语音开始前停旧语音；点击咕噜/新对话/进陪看/睡前/共练即停；陪看默认静音；勿扰时段不主动播报（唯一例外：睡前仪式照常使用更慢更轻的语音；开机小报仅文字、深夜举牌无语音）；连续失败 2 次本次会话静音；所有场景用户主动发起时按其语音设置；高频预设句在首次引导完成后空闲时后台预热（并发 ≤2、失败静默、不阻塞交互） |

**危机协议（P0 不可裁剪，三重触发 + 离线保障）**：
1. **本地关键词**：`packages/content/rules/crisis-keywords.json` 在转写文本 / 打字内容上做匹配（同义表达 + 正则，如“不想活/想伤害自己/结束生命/活着没意思”等），**不依赖网络与模型**，命中立即触发；
2. 服务端对输入再做一次同样词表检查，命中即短路——不调用模型，直接返回 `severity: 'crisis'` 的危机响应（§3.12）；
3. 模型返回 `severity: 'crisis'` 同样触发。
触发后：停止普通情绪回应与 TTS，弹出非全屏、可关闭的危机支持卡片（UI-15）：「你刚才说的让我有点担心你。」/「我很想陪你，但有些时刻需要更专业的人来帮你。」/ 配置化热线卡片（`packages/content/rules/hotlines.json`，如全国心理援助热线 12356，**上线前核实号码与工作时间**，可随版本更新）/「你可以打这个电话，我就在这儿等你回来。」；不追问细节、不诊断、不承诺保密；提供“我现在还好”关闭；本地写入高优先级事件 + `crisis_triggered` 埋点（`source: local_keyword | server_keyword | model`），不自动外发。所有用户测试前必须跑通“触发 → 显示热线卡片 → 可关闭”。

**LLM 输出契约**：完全遵循 PRD §7.4（`emotion / confidence / bubbles / action / invite / memory_write / severity` 与各字段约束、动作枚举、温度 0.7、max 150 tokens；超时分层见 §4.4：客户端 7.8s deadline、服务端上游 7.2s）。请求体额外带 `scene: 'emotion_reply' | 'guide' | 'briefing'`（`guide`/`briefing` 的气泡按 ≤30 字校验，`emotion_reply` 按气泡语义校验，规则见 §3.12 流水线第 3 步），以及 `client_version` 用于提示词灰度。

**开机小报合成口径（F5）**：
- 首次活跃时并行发起 `GET /api/weather`（首气泡只等 1.5s，请求不取消、最多等到 5s 供第二气泡使用）与 `GET /api/briefing`（热门，5s 总预算）；
- 第一气泡：本地时段问候模板，首次活跃后 1.5s 内必出，不依赖网络与模型；`/api/weather` 在 1.5s 内返回则把天气并入问候气泡，1.5–5s 内返回则并入第二气泡，5s 内未返回则省略天气；
- 第二气泡：分享（B 站热门安全候选 + 可选“昨日事实记忆”提醒，**不含**未闭环情绪回访），默认本地模板拼接（如「B 站今天大家在笑一只越狱失败的猫，要一起看吗？」）；可在 5s 总预算内调用 `/api/chat`（`scene: 'briefing'`，AbortSignal 取剩余预算且 ≤2.5s）润色一次，超时/失败/不合规直接使用模板结果（对应 PRD“若模型不可用，用模板拼接”）；
- 天气、热门任一数据 5s 内未返回 → 跳过该部分，仅播已有气泡，不暴露错误；
- 用户点 [等会儿] 或无操作 → 气泡自然消失，不追问，不写入“被忽略”记录。

**降级矩阵（客户端视角）**：

| 异常 | 检测 | 用户看到 | 记录 |
|---|---|---|---|
| 录音 <0.8s | 本地计时 | 不发 AI，「嗯？我刚刚没听清。」 | `listen_end` |
| 无麦克风权限/被占用 | getUserMedia 失败 | Toast「我的耳朵打不开。可以点开设置让我听吗？或者你打字告诉我。」/「我的耳朵好像被占用了，先打字跟我说好吗？」 | `degrade_event` |
| ASR 空/失败 | 空文本/非 200 | 自动重试 1 次；仍失败「嗯？没听清。再说一次，或者打字给我？」+「打字给它」入口 | `asr_result` |
| 网络离线 | `navigator.onLine` + 请求失败 | 「我有点连不上网，不过我还在这儿。想说话就打字给我。」本地关键词兜底 | `degrade_event` |
| LLM 超时/报错/校验不过 | 客户端 7.8s deadline 到点或校验失败（服务端上游 7.2s 先兜底，§4.4） | ≤200ms 本地兜底回应（按关键词/情绪），最坏 12s 内出气泡，不暴露错误 | `chat_response.fallback=true` |
| TTS 失败/超时 | 8s 超时或 play 失败 | 静默退回纯文字，不弹错；连续 2 次本次会话静音 | `tts_result` |
| 天气 / 热门任一数据 >5s 未返回 | 定时器（首气泡 1.5s、总 5s） | 跳过该部分仅播已有气泡（问候 1.5s 内本地模板先出） | `degrade_event` |

> 麦克风权限引导（Windows）：`getUserMedia` 抛 `NotAllowedError` 时，Toast 与设置页的“系统权限入口”通过 `SystemPort.openExternal('ms-settings:privacy-microphone')` 打开系统麦克风隐私页；设备被占用（`NotReadableError`）则提示稍后重试或打字。

### 3.7 记忆系统规范

**三层记忆**（PRD §7.2 / §7.3，存储结构一一对应）：

| 类型 | 存储 | 写入规则 | 检索 |
|---|---|---|---|
| 事实记忆 `facts` | `facts.json` | 仅当 LLM `memory_write.type=fact` 且用户明确表达/确认；`category` ∈ 称呼/偏好/人物/事件/雷区；`importance` 1–3（默认 2，称呼/雷区/重要日期为 3）；带 `source` 与 `created_at` | 打分注入 |
| 情绪事件 `mood_events` | `mood_events.json` | 仅当 `memory_write.type=mood_event` 且为负面情绪 + `intensity ≥ 2`；摘要 ≤30 字；`raw_text_optional` 默认不写；`closed`：低落/疲惫/焦虑且 intensity ≥2 且有触发原因（`trigger_tag` / `summary` 非空）→ `false`（进入回访），烦躁等 → `true`；`follow_up_due = max(created_at + 12h, 次日 10:00)`，超过 `created_at + 36h` 失效 | 未闭环且到窗口的事件必占 top 3 中 1 席（总数 ≤3）；回访时作为依据 |
| 关系状态 `relationship` | `relationship.json` | 自动维护 `first_met_at / interactions / pet_count / breath_count / watch_count`；认识天数实时计算不冗余存储 | 顶部气泡/今日陪伴/上下文 `relationship_days` |

**写入原则**：只记“值得被记得的”；不记闲聊、天气、陪看闲话、用户明确说“别记”；「允许咕噜记住我」关闭时：不写 `facts` / `mood_events`，`conversation` 仅存内存，退出即清除（设置中仍可清空已有记忆）。

**重要度维护**：事实记忆 30 天未被检索命中自动降 1 级（最低 1）；用户说“别记/忘掉这个”时直接删除对应条目并写 `memory_delete` 埋点（不写入新记忆）。

**检索打分**（`retrieval.ts`，纯函数）：

```
score = 0.45 * importanceNorm + 0.35 * recencyDecay(hours) + 0.20 * keywordOverlap(query, content)
take top 3（未闭环且到回访窗口的事件必占 1 席，总注入数仍 ≤3）
```

`keywordOverlap`：中文按 2-gram 切分 + 英文/数字按 token，计算 Jaccard；`recencyDecay = exp(-hours / 168)`。注入格式为“背景信息：2026-12-18 用户提到……”，要求模型不得复述字段名。PRD §7.3 的“未闭环事件额外注入”与 F3“最多注入 3 条”存在张力，本方案采用“必占 top 3 中 1 席”的收敛口径（§1.4）；如后续决定真的额外多注 1 条，只改 `RETRIEVAL_MAX` 常量。

**纠错**：用户点气泡下方「没有啦」→ 写入 `corrections { id, created_at, emotion, features(声学摘要 + 文本 2-gram 摘要，不含原文), applied }` → 回应「那我放心了，我再去学学怎么听。」→ 后续请求若声学四元组相同且文本 2-gram 相似度 ≥0.3，则在 `context` 中注入负例提示“该特征曾被用户纠正为同类误判，请降低判断置信度”；若模型仍给出同一情绪且置信度非 high，客户端可降级为邀请式回应。

**未闭环回访调度**（`followUpScheduler`，由主动引擎驱动）：
- 可回访条件：`closed=false` 且 `follow_up_sent=false`，`now ≥ follow_up_due`（= `max(created_at + 12h, 次日 10:00)`）且 `now ≤ follow_up_expires`（= `created_at + 36h`），本地时间在 10:00–21:00，用户正在电脑前（`getSystemIdleTime() < 120s`），非勿扰，非会议/游戏类前台，当前无对话进行中；
- 每个事件最多 1 次：发出即 `follow_up_sent=true` + `followup_sent` 埋点；
- 文案本地模板拼接（「昨天你说『{summary≤20字}』，今天好点没？」），按钮 [好一点了] [还是有点难受]；不调用 LLM，延迟最低、不泄露原文给模型；
- 结果：好一点了 → `closed=true, closed_at=now, follow_up_result=better`，轻快收尾；还是难受 → 温和陪同 + 可邀请呼吸共练，若完成共练记 `soothed_at`，同时 `closed=true, follow_up_result=still_low`（每事件最多回访 1 次，不再追问），若仍强烈可轻柔建议找信任的人或专业支持；忽略/无回应 → 静默 `closed=true, follow_up_result=ignored`，绝不第二次；超过 36h 未回访 → `closed=true, follow_up_result=timeout` 自动闭环；
- 与开机小报同刻 → 顺延 60 分钟（PRD F4 硬规则 5）。
- 过期清理：每次 tick 与启动时扫描，`now > follow_up_expires` 且 `follow_up_sent=false` 的事件直接标记 `closed=true, follow_up_result=timeout`。

**用户可见**：设置 → 记忆（UI-6）按日期分组展示（日期、情绪色点、摘要、删除）；悬停/长按显示删除；清空全部二次确认；空态文案「咕噜还没有记住什么。和它说说话吧。」；关系信息「我们认识 X 天了」。「清空全部记忆」的范围 = `facts` + `mood_events` + `corrections` + `conversation`，不重置 `relationship`（认识天数与互动计数）与设置；二次确认文案写明该范围。

### 3.8 透明窗口与点击穿透规范（第一周必须打通）

**核心方案**（`apps/desktop/src/main/windows/petWindow.ts` + renderer `hitTest`）：

1. 主窗创建：`transparent: true, frame: false, resizable: false, hasShadow: false, skipTaskbar: true, backgroundColor: '#00000000', webPreferences: { sandbox: true, contextIsolation: true, preload }`，`setAlwaysOnTop(true, 'floating')`（“始终置顶”开关同步）；`showInactive()` 显示不抢焦点。
2. 默认 `win.setIgnoreMouseEvents(true, { forward: true })`：鼠标事件穿透到后方窗口，同时 `forward: true` 让 renderer 仍能收到 `mousemove`（Windows 支持）。
3. renderer 维护**可交互区域判定**：对宠物身体（按当前显示尺寸的 SVG 命中区域，可用 `document.elementFromPoint` 或精确几何包围盒）、气泡按钮区、举牌牌面做 `hitTest(x, y)`；`mousemove` 用 `requestAnimationFrame` 节流（约 16ms）。
4. 命中变化时通过 IPC 调 `win.setIgnoreMouseEvents(false)`（进入可交互区）或 `win.setIgnoreMouseEvents(true, { forward: true })`（离开）；指针离开窗口（`mouseleave`）恢复穿透；但拖拽中、右键菜单打开、输入面板打开期间保持 `ignore=false`，避免指针滑出命中区导致拖拽/点击中断。
5. 气泡/举牌出现或消失时，区域集合自动更新（它们本身是 DOM，`elementFromPoint` 天然正确），**透明空白区域永不拦截**。
6. 拖拽：进入宠物区域后，mousedown + move>8px → 上报 `drag-start`；main 启动约 60Hz 的光标跟随循环：读 `screen.getCursorScreenPoint()` 保持按下瞬间的“光标-窗口偏移”，`setPosition` 并每帧 clamp 到当前显示器 `workArea`。窗口跟随光标移动，光标始终留在窗口内，mouseup 仍由 renderer 收到并被转发为 `drag-end`；若 2s 内光标无位移或窗口失焦，则自动结束拖拽兜底。拖拽期间禁用录音判定。
7. 右键菜单：renderer 自定义 DOM 菜单（保证视觉 Token 一致）或 `Menu.popup`；托盘右键用原生 `Menu`。
8. 焦点策略：桌宠窗平时用 `showInactive()` 显示且不主动 focus（若 S1 验证 `focusable: false` 下鼠标事件正常则默认关闭可聚焦；否则保持 `focusable: true` 但从不主动 focus）。打开输入面板 / 引导可选步骤表单时临时 `setFocusable(true)` + `focus()` 以接收键盘；Enter 发送，Esc 或失焦关闭后 `setFocusable(false)` 恢复不抢焦点。中文输入法通过 `compositionstart/end` 处理，回车仅在非组合态发送。
9. **降级预案**：若某环境透明/穿透异常，启用“矩形小窗降级”（非透明、固定区域可点，PRD §10.1 风险项）——通过 `FeatureFlag` 开关，仅影响显示形态不影响功能。

**验证清单（W1 技术预研必须通过）**：Windows 10 1909 / Windows 11 透明显示正常；空白区点击落到桌面/后方窗口；宠物身体、气泡按钮、举牌可点击；拖动不越出工作区；DPI 100/150/200 与分辨率切换后位置正确；多显示器拖动不越出当前屏；任务栏不出现图标；全屏应用上仍置顶可见（按需求）。

### 3.9 桌面感知与“在场”检测

**前台感知 `ForegroundWatcher`**（仅桌面端）：
- 由 5s 采样 tick 采集一次前台窗口 `{ processName, title }`；只在内存中分类，**不持久化标题原文**；设置项「允许咕噜感知我在用什么软件」关闭后立即停止采样并清空内存快照。
- 分类规则（`packages/content/rules/foreground-rules.json`，按进程名优先、标题关键词兜底）：

| 类别 | 进程/关键词示例 | 用途 |
|---|---|---|
| video（视频娱乐） | bilibili、抖音、爱奇艺、腾讯视频、优酷、YouTube、浏览器标题含 B 站/抖音等 | 深夜刷视频提醒、陪看状态 |
| work（工作学习） | Office、WPS、IDE、文档、非视频浏览器 | 久坐提醒（P1）、空闲判断 |
| meeting（会议） | 腾讯会议、飞书、Zoom、钉钉会议 | 不主动打扰 |
| game（游戏） | Steam 游戏、模拟器、WeGame 等 | 不主动打扰（P0 仅按类别，不做全屏检测） |
| other / unknown | 其余 / 采集失败 | 默认不触发 |

- **连续时长统计**：`ForegroundTracker` 维护视频/工作连续计时，切换非目标类别 ≤3 分钟不清零（容忍短暂切换），超过则清零；连续时长**跨 23:00 不清零**（例如 22:30 开始看视频，到 23:10 已连续 40 分钟即可触发），但只在 23:00–02:00 窗口内评估触发，02:00 后不再触发。
- **标题使用边界**：陪看状态下仅本地判断“是否仍在视频页”（进程/标题关键词）与抽取安全关键词选本地台词；不发送给模型、不落盘。

**用户在场 / 首次活跃 `IdleWatcher`**：
- 由同一个 5s 采样 tick 读取 `powerMonitor.getSystemIdleTime()`（秒），维护 `userActive = idle < 120`、`lastActiveAt`；监听 `powerMonitor.on('resume')`、`lock-screen`、`unlock-screen`。
- **首次活跃 `daily_first_active`**：`lastFirstActiveDate` 持久化在 `runtime-state.json`。判定：① 当天首次启动应用 → `trigger=launch`；② 应用常驻且 `localDate ≠ lastFirstActiveDate` 时，tick 首次观测到 `userActive`（`idle < 120s`，涵盖 `resume/unlock` 后落下、或用户跨午夜连续使用的情况）→ `trigger=resume`。派发后立即写 `lastFirstActiveDate` 与埋点；**不依赖系统全局键鼠钩子**（不进后台监听，合规且低开销）。
- 睡前触发“用户在电脑前”：以 `userActive`（系统空闲 < 120s）判定；到点不在电脑前则在其后 30 分钟内的首次 `userActive` 补发一次，超时当晚不再触发。
- 打盹计时用“与咕噜最后互动时间”（`lastPetInteractionAt`），与全局 `idle` 区分。

### 3.10 本地存储与日志规范

**目录**（固定为 `%APPDATA%\gulu\`：在 `app.whenReady()` 之前调用 `app.setPath('userData', path.join(app.getPath('appData'), 'gulu'))`，不依赖 productName，确保与卸载脚本路径一致；开发/测试态可用 `GULU_USER_DATA` 覆盖）：

```
%APPDATA%\gulu\
├─ data\
│  ├─ settings.json          # 全部设置项（见 PRD F11）+ schemaVersion
│  ├─ facts.json
│  ├─ mood_events.json
│  ├─ relationship.json
│  ├─ conversation.json      # 「允许记住我」关闭时不生成/不写入
│  ├─ proactive_log.json
│  ├─ shown_videos.json
│  ├─ corrections.json
│  ├─ runtime-state.json     # lastFirstActiveDate / 额度计数 / 贪睡状态 / quietUntil 等
│  └─ window-state.json      # 窗口位置 { schemaVersion, displayId, x, y }（W1 补充辅助文件，非 PRD §7.2 数据模型）
├─ events\events-YYYY-MM.jsonl   # 本地埋点，按月分文件，仅本地
├─ audio_cache\<sha256>.mp3      # TTS 缓存（音色/语速变更后 key 不同自然失效，定期清理 >30 天）
├─ logs\app-YYYY-MM-DD.log        # 结构化日志（JSON Lines），保留 7 天/单文件 ≤5MB
└─ backups\                       # 迁移/导入前的全量备份（.bak 与 .corrupt-* 在 data\ 同目录）
```

**数据 Schema 关键字段**（与 PRD §7.2 一一对应；Zod Schema 定义在 `packages/shared/src/schemas/`）：

| 文件 | 关键字段（类型 / 默认值 / 说明） |
|---|---|
| `settings.json` | 见 §6.2 默认值表 + `schemaVersion` |
| `facts.json` | `{ schemaVersion, items: [{ id, content, category(称呼/偏好/人物/事件/雷区), importance(1–3), source, created_at }] }` |
| `mood_events.json` | `{ schemaVersion, items: [{ id, created_at, emotion, intensity(1–3), summary(≤30字), trigger_tag, raw_text_optional?: string(仅开启保存原文时写入，默认不写), closed, closed_at, soothed_at?, follow_up_due, follow_up_expires, follow_up_sent, follow_up_result, source(voice/text) }] }` |
| `relationship.json` | `{ schemaVersion, first_met_at, interactions, pet_count, breath_count, watch_count }` |
| `conversation.json` | `{ schemaVersion, session_id, turns(最近 10 条), summary }`；允许记住我关闭时仅存内存，同结构不落盘 |
| `proactive_log.json` | `{ schemaVersion, items: [{ trigger_id, sent_at, responded, ignored }] }`（保留 ≥14 天用于调优与统计） |
| `shown_videos.json` | `{ schemaVersion, items: [{ video_id, title, shown_at }] }`（读取时自动清理 >7 天） |
| `corrections.json` | `{ schemaVersion, items: [{ id, created_at, emotion, features, applied }] }`（仅特征摘要，不含原文） |
| `runtime-state.json` | `{ schemaVersion, lastFirstActiveDate, dailyCounters, lastOptionalAt, rhythmDowngrade, quietUntil, bedtime, followUpDelayUntil, lateNight, onboardingDone, promptVersion, firstTalkHintShown, lastLaunchDate }`（后两项为 W1 补充：F12「按住我，说句话试试」仅一次提示 / `app_launch.firstToday` 判定） |
| `events/events-YYYY-MM.jsonl` | 每行 `{ event, ts, props }`，事件名与属性严格按 PRD §8.2 |

**原子写与恢复**（`FileStorage`）：
- 统一封装 `writeAtomic(file, data)`：序列化 → 写 `file.tmp` → `fsync` → 若目标存在先复制为 `file.bak` → `rename(tmp, file)`；Windows 下 rename 可能因杀软/索引器占用短暂 `EPERM/EBUSY`，做 3 次间隔 50ms 重试，仍失败则保留 `.tmp` 并写 error 日志；写操作通过 per-file Promise 队列串行化，防并发覆盖。
- 读取：解析失败 → 尝试 `.bak` → 仍失败则另存损坏副本 `file.corrupt-<ts>` 并用默认值重新初始化，写 warn 日志，不弹窗、不崩溃。
- 所有 JSON 顶层带 `schemaVersion`，统一在 `packages/core/src/storage/migrations.ts` 维护按版本顺序的纯函数迁移（每个 store 各自负责字段补齐/改名），迁移前自动备份到 `backups/`；Web 演示内存存储不做迁移。
- 数据结构严格按 PRD §7.2 字段命名（`facts / mood_events / relationship / conversation / proactive_log / shown_videos / corrections / events`）。

**日志规范**（NFR-9 / NFR-11）：
- 分级 `info / warn / error`，默认 info 仅本地；格式 JSON Lines：`{ ts, level, event, ...props }`；禁止写入语音原文、转写文本、窗口标题原文、API 响应全文；只写事件名、耗时、成功/失败、降级原因、匿名计数。
- 关键事件（与 PRD §8.2 埋点表同名列出）：`app_launch, daily_first_active, onboarding_step, pet_touch, listen_start/end, asr_result, chat_response, tts_result, user_correct, invite_shown/accepted, breath_session, proactive_sent/ignored/responded, followup_sent/replied, bedtime_shown/action, watch_session, memory_write/delete, crisis_triggered, degrade_event`。
- “导出本地使用统计”：设置 → 关于生成聚合 JSON（各事件计数、D3/D7 活跃日期集合、平均延迟、降级次数），**不含对话原文**，由用户选择保存路径。
- 崩溃：`process.on('uncaughtException'/'unhandledRejection')` 记录本地错误日志（去原文），下次启动正常，不反复弹崩溃对话框。

### 3.11 安全与隐私规范

**Electron 安全基线**：
- `contextIsolation: true`、`sandbox: true`、`nodeIntegration: false`、`webSecurity: true`；preload 仅暴露 `invoke/on/off` 三个函数并校验 channel 白名单。
- 所有窗口禁止任意导航与新窗口：`will-navigate` 拦截、`setWindowOpenHandler` 一律 `deny`；外链只经 `SystemPort.openExternal`，白名单域名 `*.bilibili.com`（陪看）、热线配置中的 `tel:`/官网（仅展示不自动拨号），以及 Windows 麦克风隐私页 `ms-settings:privacy-microphone`（仅供权限引导）。
- CSP（生产）：`default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; media-src 'self' blob: data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'`（桌面端网络走主进程，renderer 无需外连；音频 blob 播放允许 `blob:`）；开发态单独放宽 Vite HMR 的 `ws://localhost:*` 与 `http://localhost:*`。字体/图片/脚本全部本地打包，不引 CDN。
- renderer 只通过 Bridge 拿数据；`raw_text`、记忆原文只读展示于设置页，不注入任何第三方脚本。

**代理服务安全**：
- API key 只存在服务端环境变量（Vercel / 阿里云 FC 控制台或 `.env` 本地且被 `.gitignore` 排除），客户端与安装包零 key；仓库提供 `.env.example` 仅含键名。
- CORS：仅允许 Web 演示版域名（生产/预览）与本地开发端口；桌面端由主进程 Node `fetch` 发起，不带浏览器 CORS。
- 限流（按 IP + `X-Gulu-Session` 令牌桶，可按环境配置）：`/api/chat` 30 次/分、`/api/asr` 15 次/分、`/api/tts` 40 次/分、`/api/tts/preset` 60 次/分、`/api/weather` 30 次/分、`/api/briefing` 10 次/分；Web 演示更严格；超限返回 429 结构化错误（客户端转人设化兜底）。
- 输入限制：chat `input` ≤2000 字（超出截断）、asr 音频 ≤2MB / ≤30s、tts `text` ≤60 字、weather `city` ≤20 字；全部 Zod 校验。
- 日志：服务端只记录 requestId、路由、耗时、上游状态、降级原因、匿名计数；不记录用户输入、转写文本、模型输出、IP（限流计数除外）。
- 隐私开关的落点：`allow_memory=false` 不写 `facts/mood_events/conversation`；`allow_sense=false` 不启动 `ForegroundWatcher`；`raw_text_optional=false` 不存转写原文；原始录音 WAV 在内存/临时 buffer 中上传（含重试）结束后立即丢弃，不写盘。
- 合规：模型服务商选择国内合规平台并开启其内容安全能力（如可用）；Prompt 明确不诊断、不治疗、不推荐药物；热线上线前人工核实并记录来源与核实日期。

### 3.12 文案、Prompt 与输出校验规范

**内容包 `packages/content/`**（全部 JSON / Markdown，独立于逻辑，改文案不改代码 — NFR-9）：

| 文件 | 内容 | 校验 |
|---|---|---|
| `lines/fallbacks.zh-CN.json` | 8 类（疲惫/低落/焦虑/烦躁/开心/平静/离线/听不清）兜底回应，每类 ≥3 条，含 `bubbles` 与 `action` | 每类 ≥3；字数符合三档；过禁忌词 |
| `lines/greetings.zh-CN.json` | 时段问候（05–11 早 / 11–14 中 / 14–18 下 / 18–23 晚 / 23–05「这么晚还没睡呀。」）、祝福、开机小报模板 | 字数 ≤20/30，总长 ≤40 |
| `lines/pet-lines.zh-CN.json` | 被摸台词（「咕噜咕噜…」「嗯…再摸一下。」等）、小动作、陪看台词（按标题关键词类别）、共练/睡前/危机/引导/Toast/设置说明等全部固定文案 | 字数与语气 |
| `lines/high-frequency.json` | 高频预生成 TTS 台词表，结构 `{ version, items: [{ id, text, rate? }] }`（早安、晚安、咕噜咕噜、抱抱、呼气、吸气…约 15–25 条） | 与在线文案一致；`CONTENT_VERSION = sha256(version + items)` 前 8 位，用于预设 TTS 缓存键失效 |
| `prompts/persona.v1.md` + `prompts/chat.v1.md` | 人设圣经、三不原则、禁止表达、输出 JSON 格式与示例；含版本号 `PROMPT_VERSION=chat.v1` | 版本化；变更需过回归测试 |
| `rules/banned-phrases.json` | 禁忌表达（假共情、说教、自我指认、医疗词、情感绑架、排他话术、假装感知等关键词/正则） | 供服务端后置校验 + CI 扫描全部台词 |
| `rules/crisis-keywords.json` | 危机意图词表（中英文变体 + 正则） | 本地/服务端/CI 三处共用 |
| `rules/hotlines.json` | 心理援助热线（名称、号码、服务时间、来源核实日期） | 上线前人工核实，版本随包发布 |
| `rules/actions.json` | 动作枚举 → 动画/音效映射 | 与 PRD §7.4 `action` 枚举一致 |
| `rules/enums.zh-CN.json` | 英文枚举 code → 中文展示映射（emotion / follow_up_result / foreground_category 等，见下表） | 覆盖全部枚举 code，无遗漏 |
| `rules/proactive-rules.json`、`foreground-rules.json`、`bilibili-filter.json` | 主动触发参数、前台分类、B 站安全分类白名单与屏蔽词 | 可按测试调优 |

**枚举与字段统一口径**（解决 PRD §7.4 示例与字段约束的中英文不一致）：

PRD §7.4 示例输出使用英文（`emotion: "tired"`），字段约束却列出中文枚举（平静/开心/…/未知）。本方案以 `packages/shared/src/schemas/chat.ts` 为唯一契约，统一采用**英文枚举 code + 中文展示映射**（映射表放 `packages/content/rules/enums.zh-CN.json`）；若评审要求严格按 PRD 字面中文枚举，只需改该 Schema 与 Prompt 示例两处：

| 字段 | 取值（code） | 中文展示 / 映射 |
|---|---|---|
| `emotion` / `emotion_hint` | `calm` `happy` `tired` `low` `anxious` `irritable` `unknown`（hint 可为 `null`） | 平静 / 开心 / 疲惫 / 低落 / 焦虑 / 烦躁 / 未知 |
| `confidence` | `high` `medium` `low` | 高 / 中 / 低 |
| `acoustic.rate` / `acoustic.volume` / `acoustic.pitch_variance` / `acoustic.pause` | `slow` `normal` `fast` / `low` `normal` `high` / `low` `normal` `high` / `short` `normal` `long` | 声学四元组（每个字段三档），见 §3.6 |
| `action` | `none` `wave` `jump_happy` `spin` `head_tilt` `approach_comfort` `ear_drop` `cling` `sit_close` `step_back` `offer_sign` `sleepy` `nod` | 见 `actions.json` 动画映射 |
| `invite.type` | `breathing` `talk_more` | `label` ≤8 字、`decline` ≤6 字，缺省取台词库 |
| `memory_write.type` | `mood_event` `fact` | 情绪事件 / 事实记忆 |
| `severity` | `normal` `concern` `crisis` | — |
| `scene` | `emotion_reply` `guide` `briefing` | `guide` / `briefing` 的气泡按 ≤30 字校验；`emotion_reply` 按气泡语义（§3.12 流水线第 3 步） |
| `source`（mood_event） | `voice` `text` | 语音 / 打字 |
| `source`（crisis_triggered） | `local_keyword` `server_keyword` `model` | 本地关键词 / 服务端关键词 / 模型判定 |
| `follow_up_result` | `better` `still_low` `ignored` `timeout` | 好一点 / 还是难受 / 忽略 / 超时 |
| `foreground_category` | `video` `work` `meeting` `game` `other` `unknown` | 视频娱乐 / 工作学习 / 会议 / 游戏 / 其他 / 未知 |

**服务端后置校验流水线**（`apps/server/src/guard/`，对 `/api/chat` 输出）：
1. 去代码围栏/取首个平衡 JSON → JSON 解析失败则尝试一次本地修复（去尾逗号、补引号）；仍失败 → 兜底；
2. Zod 校验字段与枚举；校验 `confidence=low ⇒ emotion=unknown` 且 `bubbles` 为邀请式（问句/开放式，不含断言式情绪词）、`invite=null`，不通过则替换为台词库中的低置信度模板；校验 `invite` 仅 tired/low/anxious 时出现且最多 1 个、`label` ≤8 字、`decline` ≤6 字（缺省补台词库默认值）；校验 `action` 枚举、`memory_write` 结构与长度、`severity`；
3. 气泡字数：按气泡语义判定上限——第 1 条情绪回应 ≤20 字；`invite` 非空时的后续引导气泡或 `scene=guide/briefing` 的引导、分享气泡 ≤30 字；其余 ≤20 字；单次 1–2 条且总长 ≤40 字；
4. 禁忌词扫描（含“作为 AI”“你应该”“你这是抑郁”“只有我最懂你”等）：命中则删除违规句并尝试重组一次；无法修复 → 整包替换为兜底回应；
5. 危机判定兜底：输入侧命中危机词（在调用模型前，见 §4.2）或模型返回 `severity=crisis` 时，输出必须保持 `severity=crisis`（客户端据此走危机卡片并忽略 bubbles）；其余任何降级/修复都带 `meta: { degraded, repaired }` 返回并记录计数（不含原文）；
6. **绝不二次调用模型**；客户端收到后仍会过 `responseValidator` 兜底。

**危机短路响应**（输入侧命中危机词，不调用模型）：`{ "emotion": "unknown", "confidence": "low", "bubbles": [], "action": "none", "invite": null, "memory_write": null, "severity": "crisis", "meta": { "degraded": false, "repaired": false, "source": "server_keyword" } }`；客户端见 `severity=crisis` 直接走危机卡片并忽略 `bubbles`。

**CI 内容检查脚本** `scripts/check-content.ts`：校验全部 JSON Schema、每类兜底 ≥3、所有在线台词过禁忌词、字数符合三档、动作映射存在、`high-frequency.json` 均在台词库中存在、热线字段完整、Prompt 版本号存在。不通过则 CI 失败。

### 3.13 代码与工程规范

| 项 | 规范 |
|---|---|
| TypeScript | `strict: true`、`noUncheckedIndexedAccess`、`noImplicitOverride`；禁止 `any`（必要时 `unknown` + 收窄） |
| Lint / Format | ESLint flat config（`@typescript-eslint`、react-hooks、import 边界规则）+ Prettier；提交前 husky + lint-staged（本地可选） |
| 命名 | 文件 kebab-case；React 组件 PascalCase；类型/接口 PascalCase；常量 UPPER_SNAKE；IPC/API 事件 `domain/action`；埋点名与 PRD §8.2 完全一致 |
| 分支 | `main` 保护（可部署）；功能分支 `feat/f2-voice-chain`、修复 `fix/...`、文档 `docs/...`；PR 必须过 CI 且至少自审清单 |
| 提交 | Conventional Commits（`feat: / fix: / docs: / chore: / refactor: / test:`）；小步提交 |
| 错误处理 | 领域层返回 `Result<T, DomainError>`（code + 用户化文案 key），不把异常直接抛给 UI；所有外部调用带 `AbortSignal` 超时；用户可见错误一律从台词库取人设化文案，不出现堆栈/英文/HTTP 状态码 |
| Feature Flag | 构建/配置开关：`FF_WATCH`、`FF_SENSE`、`FF_SEDENTARY`（P1）、`FF_GLOBAL_HOTKEY`（P1）、`FF_DEMO_MODE`、`FF_RECT_FALLBACK`（透明窗降级）；默认值来自 `packages/core/src/config/flags.ts`，可被 `settings` 覆盖；优先级：构建期强制关闭 > 用户设置 |
| 常量集中 | 时间窗口、额度、字数上限、超时预算等定义在 `packages/shared/src/constants.ts`，与 PRD 数字一一对应并附 PRD 条款注释；测试直接断言这些常量 |
| 可测试性 | 纯函数优先；时间/随机数/网络/存储全部注入；`Math.random` 经 `RandomPort` 包装（测试可种子化） |

### 3.14 性能预算落地方案

| PRD 指标 | 落地措施 | 验证方式 |
|---|---|---|
| 待机 CPU <3% | 动画只用 `transform/opacity`（CSS/WAAPI，避免每帧 JS 重算）；呼吸用 CSS 动画；眼睛跟随鼠标仅在窗口收到 `mousemove` 时 rAF 节流更新；单 tick 调度（1s / 5s 采样）；前台与空闲轮询共用 5s；`active-win` 开销实测，超限切常驻 helper；renderer 保持默认 `backgroundThrottling: true`（主进程 tick 不受影响），不做额外高频唤醒 | 开发期用任务管理器/`process.getCPUUsage()` 采样 5 分钟平均，W3 打包后再测一次 |
| 内存 <400MB | 主窗常驻；浮层窗/设置窗按需创建、关闭即销毁；不引入重型 UI 库/Live2D；字体按用字做子集（霞鹜文楷标题用字 + 系统黑体回退）；图片 SVG 内联；生产包关闭 sourcemap 分析 | `app.getAppMetrics()` 记录常驻内存，W3 回归 |
| 冷启动 ≤5s | 主窗 `ready-to-show` 即显示欢迎态，感知/预热/埋点读取延后到首帧之后；设置/浮层页面独立分包懒加载；asar 只读；减少同步 IO（读取设置异步） | 秒表 + 启动埋点 `app_launch → pet_visible` |
| 动画 ≥55fps | SVG 仅对分组做 transform；避免大面积 `filter/blur/backdrop-filter`（柔光用径向渐变 PNG/CSS 渐变）；`will-change` 仅用于动画节点；尊重“减弱动效” | Chrome DevTools Performance 录制 + FPS 采样 |
| 气泡延迟 ≤100ms | 本地 DOM 渲染；气泡队列在 core 预先计算好拆分结果；React 状态更新在 rAF 内批量 | 埋点 `bubble_rendered` 差值 |
| ASR / LLM / TTS 延迟 | 见 §3.6 时序：松手即并行上传 ASR 与本地特征汇总；ASR 返回立即组装并发起 chat；气泡先于 TTS 渲染；TTS 本地缓存优先，预设句首启预热；所有请求 `AbortController` 超时 | `asr_result / chat_response / tts_result` 埋点统计 P50/P95；每周看板 |
| Web 首屏 ≤3s | 静态部署 + 字体子集 + 仅首屏需要的 JS（假桌面背景图 WebP/压缩）；演示壳不使用重型库 | Lighthouse / Vercel Analytics |

### 3.15 无障碍与响应式落地（NFR-3 / NFR-6）

| 要求 | 落地 |
|---|---|
| 气泡文字始终显示（等同字幕） | 所有 TTS 台词同步显示气泡；语音可完全关闭，纯文字功能等价 |
| 减弱动效 | 设置项 + `prefers-reduced-motion` 双判定：关闭大幅动画/粒子，呼吸共练改用数字/颜色渐变倒计时 |
| 键盘操作 | 设置窗/输入面板/共练/睡前/危机卡片可 Tab 遍历，`:focus-visible` 焦点环清晰（`--ink` 2px 外描边），Esc 关闭当前层 |
| 点击目标与非 hover 依赖 | 可交互元素 ≥24×24px，胶囊按钮高 32px，按钮间 ≥8px；关键操作不依赖 hover（陪看退出在 Web 演示与键盘下提供点击角标入口） |
| 对比度与颜色 | 正文用 `--ink`，次级文字 `--ink-soft`（#7A6B5C 在 #FFF9F0 上约 4.9:1）；情绪色点同时配文字标签，不单靠颜色传达状态 |
| 闪烁与动效 | 闪烁 <3Hz，无刺眼强光；页面切换 220ms，气泡入场 180ms |
| 桌面适配 | 气泡最大宽 260px，中文/英文/emoji 混排用 `overflow-wrap: anywhere` 强制断行；位置始终 clamp 在 `workArea` |
| Web 演示适配 | ≥1200px 完整假桌面；1024–1199px 等比缩放 + 设置面板 90%；<1024px 顶部轻提示「请把浏览器窗口拉大一些体验」但保留基础可用；不承诺触屏 |

---

## 4. 代理服务设计（API 契约）

### 4.1 接口总表

| 方法 | 路径 | 用途 | 请求体 | 响应 | 超时 | 限流（/分/IP） |
|---|---|---|---|---|---|---|
| POST | `/api/chat` | 情绪识别 + 回应生成 | JSON（PRD §7.4 + `scene` + `client_version`） | 结构化 JSON + `meta{degraded,repaired}` | 服务端总 7.7s（上游 LLM 7.2s + 校验/兜底 ≤0.5s）；客户端 deadline 7.8s | 30 |
| POST | `/api/asr` | 语音转文字 | `multipart/form-data`：`audio`(WAV 16k mono ≤2MB)、`language=zh`、`duration_ms` | `{ text, confidence, words?: [{text,start_ms,end_ms}], latency_ms }` | 服务端上游 4.5s；客户端单次 6s、失败重试 1 次 | 15 |
| POST | `/api/tts` | 动态语音合成（回应台词） | `{ text, rate? }`（≤60 字，rate ∈ slow/normal/fast；MVP 不接受客户端指定 voice） | `audio/mpeg` 二进制；`Cache-Control: private, no-store` | 服务端上游 7.5s；客户端 8s | 40 |
| GET | `/api/tts/preset` | 预设语音（高频句，可被 CDN 缓存） | `?presetId=&rate=&v=`（v 可选，仅作缓存失效，通常传客户端 `CONTENT_VERSION`） | `audio/mpeg` 二进制；带 v 时 `Cache-Control: public, s-maxage=2592000, immutable`，缺 v 时 `private, no-store` | 服务端上游 7.5s；客户端 8s | 60 |
| GET | `/api/weather` | 开机小报天气（可选） | `?city=`（可空 → 按请求 IP 定位） | `{ weather: {city,temp_c,desc} \| null, fetched_at }` | 服务端 1.2s（上游 1s）；客户端首气泡等待 1.5s、硬截止 5s | 30 |
| GET | `/api/briefing` | B 站热门候选池（过滤后） | 无 | `{ videos: [{bvid,title,owner,tname,tag}], fetched_at }` | 服务端总预算 4s（热门 3s）；客户端总预算 5s | 10 |
| GET | `/api/health` | 健康检查 | — | `{ ok: true, version, time }` | 2s | 不限 |

**统一错误格式**（客户端映射为人设化兜底，不展示原文）：

```json
{ "error": { "code": "RATE_LIMITED", "message": "too many requests", "requestId": "..." } }
```

错误码：`BAD_REQUEST`(400) / `RATE_LIMITED`(429) / `UNSUPPORTED_MEDIA`(415) / `PAYLOAD_TOO_LARGE`(413) / `UPSTREAM_TIMEOUT`(504) / `UPSTREAM_ERROR`(502) / `INTERNAL`(500)。所有响应带 `X-Request-Id`；`/api/asr`、`/api/chat` 响应不缓存。

**请求头约定**：所有请求带 `X-Gulu-Client: desktop | web` 与 `X-Gulu-Session: <随机 UUID>`（每安装 / 每浏览器标签页生成，仅用于限流分桶，**不是鉴权凭据**；限流以 IP 为主、会话为辅）。

### 4.2 关键接口示例

**POST /api/chat 请求**（与 PRD §7.4 一致，补充 `scene`、`client_version`）：

```json
{
  "input": "今天真的好累啊…",
  "acoustic": { "rate": "slow", "volume": "low", "pitch_variance": "low", "pause": "long" },
  "emotion_hint": "tired",
  "scene": "emotion_reply",
  "client_version": "1.0.0",
  "context": {
    "time": "23:12", "weekday": "周五", "foreground_category": "work",
    "relationship_days": 3, "nickname": "",
    "memories": ["2026-12-18 用户提到方案被退回，觉得累"],
    "recent_turns": [{ "role": "user", "content": "..." }, { "role": "assistant", "content": "..." }]
  }
}
```

**响应示例**（PRD §7.4 输出 + `meta`；枚举 code 见 §3.12）：

```json
{
  "emotion": "tired",
  "confidence": "high",
  "bubbles": ["嗯，我听见了。今天辛苦了。"],
  "action": "approach_comfort",
  "invite": { "type": "breathing", "label": "好呀，呼三口气", "decline": "先不用" },
  "memory_write": { "type": "mood_event", "summary": "很累，没说原因", "intensity": 2, "follow_up": true },
  "severity": "normal",
  "meta": { "degraded": false, "repaired": false }
}
```

降级时 HTTP 仍为 200：`bubbles` 取自兜底台词库、`meta.degraded=true`；`severity=crisis` 时客户端忽略 `bubbles` 走危机卡片。

**服务端处理流水线**：`requestId → CORS → 请求体大小检查 → Zod 入参校验 → 限流计数 → 危机词扫描（命中短路返回 crisis，不调用 LLM）→ 选择 Provider（按 env）→ 调用 LLM（response_format json_object，temperature 0.7，max_tokens 150，AbortSignal 7.2s）→ 后置校验/修复/兜底（≤0.5s）→ 组装 meta → 返回`。`/api/chat` 的任何上游异常（超时 / 5xx / 解析失败 / 校验不过）一律返回 **HTTP 200 + 合法兜底 JSON + `meta.degraded=true`**，客户端无需区分错误形态；仅入参错误（400）、超限（429）、媒体类型/体积错误返回 4xx。

**TTS 接口说明（动态与预设分开）**：
- `GET /api/tts/preset?presetId=&rate=&v=<CONTENT_VERSION>`：`presetId` 必须在 `high-frequency.json` 白名单内（否则 400），**不接受客户端传 text**——服务端始终按当前内容表取文案，防止白名单被当作任意文本的免费 TTS 通道。`v` 只作 **CDN 缓存失效参数**、不与当前版本做严格相等校验（否则服务端内容升级后，旧版客户端的所有预设请求都会 400）：客户端传自带 `CONTENT_VERSION`，文案更新后 URL 变化自动绕过旧缓存、旧客户端继续命中自己版本的旧缓存；缺 `v` 时不走公共缓存（`private, no-store`）。预设句与用户无关，故用 **GET** 走 CDN 边缘缓存（Vercel 等 CDN 默认只缓存 GET/HEAD，POST 不缓存），带 `v` 时响应头 `Cache-Control: public, s-maxage=2592000, immutable`；首启预热与播放都调用此接口。**变更 `TTS_MODEL` / `TTS_VOICE` 时必须同步递增 `high-frequency.json` 的 `version`（使 `CONTENT_VERSION` 变化、URL 变化），否则 CDN 上的旧音色缓存不会失效。**
- `POST /api/tts`：只处理动态文本 `{ text, rate? }`，校验 `text` ≤60 字；响应 `Cache-Control: private, no-store`，只返回音频；客户端按 `sha256(text|音色配置|rate)` 写入本地 `audio_cache/` 复用；服务端不落文本、不持久缓存动态内容（保护隐私）。
- 语速映射 `slow=0.9 / normal=1.0 / fast=1.1`；MVP 音色固定为服务端 `TTS_VOICE`（S3 定稿：音色设计 gulu10「奶声小宝宝·慢吞吞」原版默认参数 `cosyvoice-v3-flash-vd-gulu10-be536148d48f4f58a5914927171d2141`；PRD 默认“温柔软糯”即此音色；该 voice_id 与百炼账号/模型绑定，换账号需按同描述重建），不接受客户端指定 voice（后续多音色版本再加白名单字段）。

**ASR 接口说明（S2/S3 实测）**：S3 定稿 `qwen3-asr-flash`（OpenAI 兼容 `chat/completions` + `input_audio` data URI）。它**不返回 confidence 与词级时间戳**（annotations 仅有 language/emotion），因此响应契约中 `confidence` / `words` 允许为 `null`，语速优先用 ASR 文本字数/秒计算；声学四元组经验阈值需在 F2 用真人样本校准（先裁剪首尾静音再算停顿/语速；S2 实测 6/6 真人音高起伏均判 high、突发近似语速偏低，音量阈值合理）；`paraformer-v2` 为异步任务需公网 URL，仅记录备选。

**GET /api/weather 说明**：
- 天气单独成接口，是为了让首气泡 1.5s 的硬截止不被热门接口拖慢：客户端与 `/api/briefing` **并行**请求，请求本身不因 1.5s 取消——1.5s 内返回则把天气并入首气泡，1.5–5s 返回则并入第二气泡，5s 未返回则取消请求并省略。
- 城市解析：`?city=` 优先；为空时按请求 IP 定位（代理侧按 IP 缓存 24h，不记日志）。天气按**城市**做服务端 KV 缓存 10 分钟（key = 城市，不是 URL）；响应一律 `Cache-Control: private, no-store`——按 IP 定位的结果绝不能走 CDN 公共缓存，否则会把第一个请求者的天气发给所有用户；上游超时 1s、服务端总预算 1.2s。
- 任何失败返回 HTTP 200 + `{ weather: null, fetched_at }`，客户端静默省略、不报错。

**GET /api/briefing 说明**：
- 缓存：B 站热门与用户无关，用 `Cache-Control: s-maxage=900` 走 CDN 边缘缓存 15 分钟（函数实例内存作兜底）。返回候选池（如 20–30 条，已按白名单分类 + 屏蔽词过滤）；客户端按本地 `shown_videos` 排除 7 天内展示过的，再取第一条。
- 过滤规则配置在 `packages/content/rules/bilibili-filter.json`：`tname` 映射到 轻松/搞笑/萌宠/美食/游戏/知识/音乐；屏蔽词（悲剧、灾难、遇难、事故、自杀、凶杀、恐怖、争议、抑郁等）命中标题/描述/分区即剔除。
- 代理侧对 B 站接口请求带 `User-Agent`、`Referer`、超时 3s；接口异常返回 HTTP 200 + `videos: []`（客户端跳过分享/打开热门页）。

### 4.3 降级与超时矩阵（服务端视角）

| 上游故障 | 行为 | 返回 |
|---|---|---|
| LLM 超时/5xx/解析失败/校验不过 | 用服务端兜底（按 `emotion_hint`/关键词）返回仍合法 JSON | 200 + `meta.degraded=true` |
| ASR 超时/5xx | 返回 502/504（客户端重试 1 次后走“没听清”） | 502/504 |
| TTS 超时/5xx | 返回 502/504（客户端退回纯文字） | 502/504 |
| 天气超时 / 失败 / 城市无法解析 | `/api/weather` 返回空天气 | 200 + `{ weather: null }` |
| B 站超时 / 失败 | `/api/briefing` 返回空候选 | 200 + `videos: []` |
| 限流 | 429 | 结构化错误 |
| Redis/限流存储不可用 | 退回实例内存限流（尽力而为），不阻断主流程 | 正常 |

### 4.4 超时分层与重试策略

PRD 的“8 秒超时 / 最坏 ≤12 秒”是客户端可感知的总预算；为避免客户端先超时而服务端兜底还在路上，各跳超时按“上游 < 服务端总 < 客户端 deadline”递减设置（常量集中在 `packages/shared/src/constants.ts`）：

| 链路 | 客户端 deadline | 服务端总预算 | 上游超时 | 重试 | 失败兜底 |
|---|---|---|---|---|---|
| 录音 | 30s 自动停止 / <0.8s 误触 | — | — | — | 「嗯？我刚刚没听清。」不调 AI |
| `/api/asr` | 单次 6s | 5.5s | 4.5s | 仅网络错/超时/5xx 自动重试 1 次（4xx 不重试；不计入最坏 12s 预算） | 提示“没听清” + 引导打字 |
| `/api/chat` | **7.8s**（ASR 4s + 7.8s + 本地兜底 0.2s = 12.0s） | 7.7s | LLM 7.2s | **不重试** | 服务端兜底 200 JSON；客户端到点本地兜底 ≤200ms |
| `/api/tts`（动态）与 `/api/tts/preset`（预设） | 8s | 7.8s | 7.5s | 不重试 | 静默退回纯文字（本地已有缓存时直接命中，不发请求） |
| `/api/weather` | 硬截止 5s；首气泡等待窗 1.5s（未返回则首气泡不带天气，之后到达并入第二气泡或省略） | 1.2s | 1s | 不重试 | 返回 `{ weather: null }`，省略天气 |
| `/api/briefing` | 5s（首次活跃起） | 4s | 热门 3s | 不重试 | 返回 `videos: []`，跳过分享 |

- PRD 的“大模型超时 8 秒”体现为客户端 chat 阶段 deadline 7.8s + 本地兜底 0.2s（合计 8s 内给出兜底回应）；服务端在 7.2s 切断上游，7.7s 前完成校验/修复/兜底/传输，通常客户端会先收到服务端兜底而无需本地兜底，7.8s 为客户端硬截止。
- 所有超时用 `AbortSignal.timeout(ms)` 实现，并向上层区分 `timeout / network / http / invalid` 四类 `degrade_event.reason`。

---

## 5. 项目目录结构

```
GLPet_Project/
├─ docs/
│  ├─ gulu_PRD-v0.1.md                    # 依据文档（v0.1.9 确认版）
│  ├─ gulu_PRD-v0.2.md
│  └─ gulu_实现方案-v0.1.md                # 本文档
├─ package.json                           # workspace 根：scripts: dev, build, test, lint, check:content
├─ pnpm-workspace.yaml
├─ turbo.json                             # 可选：任务编排与缓存
├─ tsconfig.base.json
├─ eslint.config.js / .prettierrc / .gitignore
├─ .env.example                           # 服务端环境变量模板（复制到 apps/server/.env）
├─ README.md                              # 一页纸：如何跑起来、目录说明、部署入口
├─ apps/
│  ├─ desktop/                            # Electron 桌面端
│  │  ├─ package.json
│  │  ├─ electron.vite.config.ts
│  │  ├─ electron-builder.yml             # NSIS 配置、体积与文件白名单
│  │  ├─ build/
│  │  │  ├─ icon.ico / tray.ico
│  │  │  ├─ installer.nsh                 # 卸载时询问是否删除本地记忆数据
│  │  │  └─ 首次运行说明.md                # SmartScreen 提示处理说明，随包分发
│  │  ├─ resources/                       # 运行时静态资源（若不走 packages/ui 引用）
│  │  └─ src/
│  │     ├─ main/
│  │     │  ├─ index.ts                   # app 生命周期、单实例锁、启动编排
│  │     │  ├─ windows/
│  │     │  │  ├─ petWindow.ts            # 透明置顶 + 点击穿透 + 位置约束
│  │     │  │  ├─ overlayWindow.ts        # 共练 / 睡前全屏浮层（按需创建销毁）
│  │     │  │  ├─ settingsWindow.ts       # 设置窗口
│  │     │  │  └─ bounds.ts               # clampToWorkArea、显示器变化监听
│  │     │  ├─ tray.ts
│  │     │  ├─ autoLaunch.ts              # app.setLoginItemSettings 同步设置项
│  │     │  ├─ ipc/
│  │     │  │  ├─ channels.ts             # 通道常量（与 packages/shared 对齐）
│  │     │  │  ├─ handlers.ts             # intent 校验 → CoreRuntime
│  │     │  │  └─ sendEffect.ts           # effect → 对应窗口
│  │     │  ├─ adapters/
│  │     │  │  ├─ FileStorage.ts          # 原子写、备份、迁移、JSONL 埋点
│  │     │  │  ├─ ForegroundWatcher.ts    # active-win / PowerShell helper 切换
│  │     │  │  ├─ IdleWatcher.ts          # powerMonitor idle/resume/unlock
│  │     │  │  ├─ ElectronSystem.ts       # openExternal 白名单、电源事件
│  │     │  │  └─ ApiClientFactory.ts     # 用 core 的 fetch ApiClient，注入 baseURL / X-Gulu-Client / 会话头
│  │     │  ├─ runtime/bootstrap.ts       # 注入 ports → 创建 CoreRuntime
│  │     │  ├─ logging/logger.ts
│  │     │  └─ security/
│  │     │     ├─ csp.ts
│  │     │     └─ navigationGuard.ts
│  │     ├─ preload/
│  │     │  └─ index.ts                   # contextBridge: invoke/on/off
│  │     └─ renderer/
│  │        ├─ index.html                 # 主窗
│  │        ├─ overlay.html               # 浮层窗
│  │        ├─ settings.html              # 设置窗
│  │        └─ src/
│  │           ├─ pet-entry.tsx           # 挂载桌宠应用（packages/ui）
│  │           ├─ overlay-entry.tsx       # 挂载共练/睡前层
│  │           ├─ settings-entry.tsx      # 挂载设置面板
│  │           └─ bridge/electronBridge.ts # 实现 GuluBridge
│  ├─ web-demo/                           # Web 演示版（静态站）
│  │  ├─ package.json
│  │  ├─ vite.config.ts
│  │  ├─ index.html
│  │  ├─ public/desktop-bg/               # 假桌面背景（模拟 B 站页、文档窗口）
│  │  └─ src/
│  │     ├─ main.tsx
│  │     ├─ DemoShell.tsx                 # 假桌面 + 提示条 + 手势说明 + 设置浮层
│  │     ├─ DemoConsole.tsx               # 4 个核心按钮 + 模拟窗口类别切换 + 重置
│  │     ├─ bridge/localBridge.ts         # LocalBridge 实现 GuluBridge
│  │     └─ adapters/                     # MemoryStorage / MockForeground / MockClock / BrowserSystem / demoScenarios.ts
│  └─ server/                             # 代理服务（Hono + Vercel Functions）
│     ├─ package.json
│     ├─ vercel.json
│     ├─ api/[[...route]].ts              # Vercel 入口：handle(app)
│     ├─ src/
│     │  ├─ app.ts                        # Hono 路由 + 中间件（CORS、requestId、限流、错误）
│     │  ├─ handlers/                     # chat.ts / asr.ts / tts.ts / weather.ts / briefing.ts / health.ts
│     │  ├─ providers/
│     │  │  ├─ types.ts                   # LlmProvider / AsrProvider / TtsProvider / WeatherProvider / BilibiliProvider / GeoProvider 接口
│     │  │  ├─ llm/ dashscope.ts · deepseek.ts · mock.ts · fallback.ts
│     │  │  ├─ asr/ dashscope.ts · volc.ts(可选) · mock.ts
│     │  │  ├─ tts/ dashscope.ts · volc.ts(可选) · mock.ts
│     │  │  ├─ weather/ open-meteo.ts · qweather.ts
│     │  │  ├─ bilibili/ popular.ts
│     │  │  └─ geo/ ip-locate.ts
│     │  ├─ guard/                        # validateOutput.ts · jsonRepair.ts · bannedWords.ts · crisisWords.ts · rateLimit.ts · cors.ts
│     │  ├─ cache/                        # ttsPresetCache.ts · weatherCache.ts · briefingCache.ts
│     │  └─ lib/                          # env.ts(Zod 校验) · errors.ts · logger.ts · timeout.ts
│     └─ test/                            # provider mock、校验流水线单测、契约测试
├─ packages/
│  ├─ shared/                             # 全端共享：类型、Schema、常量、Bridge/API 契约
│  │  └─ src/ (bridge.ts, api.ts, schemas/, constants.ts, events.ts, foreground.ts, telemetry.ts)
│  ├─ content/                            # 台词库 / Prompt / 规则（JSON + MD，版本化）
│  │  └─ (lines/, prompts/, rules/)       # 见 §3.12
│  ├─ core/                               # 平台无关核心（零 Electron / React / fs）
│  │  └─ src/
│  │     ├─ runtime.ts                    # CoreRuntime：装配 intent → 状态机/引擎 → effects
│  │     ├─ ports.ts                      # StoragePort / ClockPort / ApiPort / ForegroundPort / SystemPort / RandomPort
│  │     ├─ stateMachine/                 # petMachine.ts（XState）、guards.ts、options.ts
│  │     ├─ proactive/                    # engine.ts · triggers/*.ts · quota.ts · rhythm.ts · dnd.ts
│  │     ├─ dialogue/                     # session.ts · contextAssembler.ts · responseValidator.ts · fallback.ts · crisis.ts · bubbleComposer.ts · ttsController.ts · emotionHint.ts
│  │     ├─ memory/                       # store.ts · retrieval.ts · followUpScheduler.ts · corrections.ts · relationship.ts
│  │     ├─ briefing/                     # composer.ts（模板拼接 + 过滤 + 一起看按钮）
│  │     ├─ watch/                        # watchSession.ts（本地台词选词、计时、退出条件）
│  │     ├─ breathing/                    # session.ts（4s/6s/3 轮节拍状态推进）
│  │     ├─ onboarding/                   # flow.ts（3+1 步）
│  │     ├─ settings/                     # defaults.ts · schema.ts（默认值与 F11 逐项对应）
│  │     ├─ storage/                      # migrations.ts（全 store 的 schemaVersion 迁移）
│  │     ├─ telemetry/                    # tracker.ts（埋点名与 PRD §8.2 对齐）
│  │     ├─ api/                          # apiClient.ts（fetch + 超时/重试/会话头）
│  │     ├─ config/flags.ts
│  │     └─ utils/                        # charCount.ts（含标点/字素）· time.ts · result.ts · random.ts
│  └─ ui/                                 # React 共享视图层（桌面 + Web 演示）
│     └─ src/
│        ├─ bridge.tsx                    # GuluBridge React Context + hooks
│        ├─ theme/tokens.css              # PRD §4.5 Design Tokens（颜色/字体/圆角/间距/动效变量）
│        ├─ components/
│        │  ├─ PetSprite.tsx              # 200×200 SVG，8 表情状态
│        │  ├─ BubbleQueue.tsx            # 气泡（拆分为 1–2 条、逐字、按钮区、尾部）
│        │  ├─ SignBoard.tsx              # 举牌（含 1…10 原地计数）
│        │  ├─ CapsuleButton.tsx / Toast.tsx / CrisisCard.tsx
│        │  ├─ InputPanel.tsx             # 打字输入（240px，1–3 行，IME 安全）
│        │  ├─ QuickMenu.tsx             # 自绘右键快捷菜单（托盘菜单由 main 原生实现）
│        │  ├─ ListeningRipple.tsx        # 倾听浮层（3 圈涟漪随音量）
│        │  ├─ BreathingOverlay.tsx       # 240px 呼吸圆 + 柔光 + 轮次 + 静音/结束
│        │  ├─ BedtimeOverlay.tsx         # 35% 暖暗遮罩 + 320px 卡片
│        │  ├─ WatchingBadge.tsx          # 110px 小咕噜 + 悬停「结束陪看」
│        │  ├─ Onboarding.tsx             # 3+1 步引导
│        │  ├─ Settings/                  # SettingsPanel + 5 个 Tab + MemoryList
│        │  └─ CompanionPanel.tsx         # 今日陪伴（UI-16）
│        ├─ audio/
│        │  ├─ recorder.ts                # AudioWorklet 采集 16k mono PCM → WAV、30s 上限、取消
│        │  ├─ worklets/pcm-processor.ts  # AudioWorkletProcessor（Vite `?worker&url` 加载）
│        │  ├─ acousticFeatures.ts        # 音量/音高/停顿/语速
│        │  ├─ ttsPlayer.ts               # 单通道播放、打断、音量、失败计数
│        │  ├─ ttsCache.ts                # 内存 Map（Web，刷新即清）/ 桥接本地文件（Desktop）
│        │  └─ sfx.ts                     # 音效（啵/咕噜/轻铃/木牌/哈欠），音量 60%
│        └─ assets/                       # SVG、音效、字体子集（霞鹜文楷标题用字）
├─ tests/
│  ├─ e2e/
│  │  ├─ web-demo.spec.ts                 # Playwright：核心路径 + 4 核心按钮 + 窗口类别切换
│  │  └─ desktop.spec.ts                  # Playwright Electron：窗口/穿透/菜单/流程
│  └─ fixtures/                           # mock provider 响应、假时钟脚本
└─ scripts/
   ├─ check-content.ts                    # 台词/禁忌词/字数/Schema 校验（CI 必跑）
   ├─ check-bundle-size.ts                # 安装包/产物体积预算
   └─ prewarm-tts.ts                      # 部署后预热 /api/tts/preset 的 CDN 缓存（可选）
```

**命名与模块归属约定**：
- 每个功能（F1–F14）在 `core` 中有对应目录或模块，在 `ui/components` 中有对应视图；UI 只出现在桌面主窗 / 浮层 / 设置 / Web 演示壳四类入口之一。
- 新增一个主动触发 = 在 `content/rules/proactive-rules.json` 加一条 + `proactive/triggers/` 加一个纯函数 + 单测，不改状态机。
- 新增一句台词 = 只改 `content/lines/*.json`，过 `check-content`，不碰代码。

---

## 6. 配置与环境变量

### 6.1 服务端（`apps/server/.env` 本地 / 托管平台环境变量）

| 变量 | 说明 | 示例 / 默认 |
|---|---|---|
| `LLM_PROVIDER` | `dashscope` \| `deepseek` \| `mock` | `dashscope` |
| `DASHSCOPE_API_KEY` | 百炼 API key（服务端专用） | 必填 |
| `LLM_MODEL` | 模型名（上线前核对） | `qwen-plus`（或 `qwen-turbo`） |
| `LLM_TEMPERATURE` / `LLM_MAX_TOKENS` / `LLM_TIMEOUT_MS` | PRD §7.4 固定值；`LLM_TIMEOUT_MS` 为服务端上游超时，按 §4.4 略小于客户端 deadline | `0.7` / `150` / `7200` |
| `DEEPSEEK_API_KEY` / `DEEPSEEK_MODEL` | 备选 LLM | 可选 |
| `ASR_PROVIDER` / `TTS_PROVIDER` | `dashscope` \| `volc` \| `mock` | `dashscope` |
| `ASR_MODEL` / `ASR_TIMEOUT_MS` / `TTS_TIMEOUT_MS` | 识别/合成模型与上游超时（§4.4） | `qwen3-asr-flash`（S3 定稿）/ `4500` / `7500` |
| `VOLC_ACCESS_KEY` / `VOLC_SECRET_KEY` | 火山引擎 ASR/TTS 备选凭证（启用 `ASR_PROVIDER=volc` 或 `TTS_PROVIDER=volc` 时必填） | 可选 |
| `TTS_MODEL` / `TTS_VOICE` / `TTS_DEFAULT_RATE` | 合成模型 ID、音色 ID（试听后定稿）、默认语速 | CosyVoice 模型 ID / 音色 ID / `0.9` |
| `WEATHER_PROVIDER` / `WEATHER_API_KEY?` | `open-meteo` \| `qweather` | `open-meteo` |
| `BILIBILI_CACHE_TTL_MS` | 热门缓存 | `900000`（15 分钟） |
| `RATE_LIMIT_CHAT_PER_MIN` 等 | 各路由限流覆盖 | 见 §4.1 |
| `ALLOWED_ORIGINS` | CORS 白名单（逗号分隔） | Web 演示域名 + 本地开发端口 |
| `UPSTASH_REDIS_REST_URL` / `TOKEN` | 限流存储（可选；缺省内存） | — |
| `LOG_LEVEL` | `info` \| `warn` \| `error` | `info` |

### 6.2 客户端

| 配置 | 位置 | 说明 |
|---|---|---|
| `VITE_API_BASE_URL` | 构建期环境变量（桌面 + Web 演示） | 生产默认值写入 `.env.production`，开发指向本地代理 `http://localhost:8787` |
| `GULU_API_BASE` / `GULU_USER_DATA` | 运行期环境变量（开发/测试用） | 覆盖代理地址与数据目录，便于自动化测试 |
| Feature Flags | `packages/core/src/config/flags.ts`（可被构建 env 覆盖） | `FF_WATCH / FF_SENSE / FF_SEDENTARY / FF_GLOBAL_HOTKEY / FF_DEMO_MODE / FF_RECT_FALLBACK` |
| 设置项默认值 | `packages/core/src/settings/defaults.ts` | 与 PRD F11 默认值逐项一致（中号 140px、始终置顶开、开机自启动开、语音开、音量 80、语速慢 0.9×、音效 60%、主动标准、勿扰 23:30–08:00、睡前 23:30 等） |
| 时间预算常量 | `packages/shared/src/constants.ts` | `CHAT_DEADLINE_MS=7800`、`ASR_ATTEMPT_TIMEOUT_MS=6000`、`TTS_TIMEOUT_MS=8000`、`BRIEFING_BUDGET_MS=5000`、`WEATHER_FIRST_BUBBLE_MS=1500` 等，与 PRD §7.5 / §4.4 对应 |
| 热线与危机词表 | `packages/content/rules/` | 随安装包发布，离线可用；上线前人工核实 |

**设置项默认值（F11，完整定义在 `packages/core/src/settings/defaults.ts`）**：

| 标签页 | 默认值 |
|---|---|
| 偏好 | 称呼 空（显示“你”）；城市 自动（IP 定位，可手改）；大小 中 140px；始终置顶 开；开机自启动 开；减弱动效 关；自动夜览（22:30–06:30）开 |
| 声音 | 语音回应 开；音量 80；语速 慢 0.9×；音色 温柔软糯（S3 定稿：音色设计 gulu10）；音效 开 / 60%；陪看时说话 关；打字也朗读 开 |
| 陪伴与主动 | 主动关心节奏 标准；开机小报 开；未闭环回访 开；勿扰 23:30–08:00；睡前提醒 开 / 23:30；深夜刷视频提醒 开；久坐提醒 开（仅 `FF_SEDENTARY` 启用时显示该行）；安静 1 小时（按钮） |
| 记忆与隐私 | 允许咕噜记住我 开；`raw_text_optional` 关；允许感知我在用什么软件 开；数据存储说明；麦克风说明 + 系统权限入口 |
| 关于 | 版本号、免责声明、导出本地使用统计、重置所有设置（匿名反馈等为后续版本） |

**约定**：任何 key、`/api` 密钥、`.env` 均不得进入 Git、Electron 安装包、前端 bundle；CI 增加 grep 检查（`DASHSCOPE_API_KEY|sk-` 不入库）。

---

## 7. 实现步骤

按 PRD §9.2 四周节奏推进，1 人全职为基准；每周五有可演示成果。**每天先跑通“风险最高的链路”**。

### 7.1 技术预研（W1 Day 1–2，必须先做，带 Go/No-Go）

| 编号 | 预研项 | 验证内容 | 通过标准 / 失败预案 |
|---|---|---|---|
| S1 | 透明窗 + 点击穿透 | `setIgnoreMouseEvents(true,{forward:true})` + 命中测试；拖动/DPI/多屏 clamp；Win10 1909 与 Win11 | 宠物/按钮/举牌可点、空白穿透；失败 → 启用 `FF_RECT_FALLBACK` 矩形小窗降级 |
| S2 | 录音与声学 | AudioWorklet 采集 16k WAV、30s 上限、涟漪随音量、声学特征计算、上传耗时 | 10s 语音上传 + ASR 返回 < 预算；无权限/占用的错误分支可用 |
| S3 | 模型链路 | 三家候选 LLM 的 JSON 合规率与时延、ASR 准确度/时延、TTS 音色试听（“温柔软糯”候选）/时延/价格；输出契约联调 | 产出《供应商实测表》，确定主选与备选、模型名与音色 ID；若 LLM JSON 不稳定 → 强化后置修复/兜底 |
| S4 | 桌面感知 | `active-win` 每 5s 调用的 CPU/时延与稳定性；`getSystemIdleTime` 行为 | CPU 开销可忽略；否则切常驻 PowerShell helper |
| S5 | 部署与访问 | Vercel 部署 hello + 国内网络访问测速；阿里云 FC 备选可行性；Web 麦克风 HTTPS | 国内访问可接受（或 W1 末启动 FC 备选）；否则按 PRD 风险预案执行 |

**W1 Day 2 结束输出**：预研结论 + 供应商决定 + 是否触发任一降级开关。

### 7.2 W1：定义与“活的它”（L0 → L1）

| 项 | 任务 | 产出 / 验收 |
|---|---|---|
| 工程骨架 | pnpm workspace、TS strict、ESLint/Prettier、Vitest、electron-vite + React、electron-builder 空包、GitHub Actions（lint + test + build）；确定 `packages/shared` 的 Bridge/API/埋点类型 | `pnpm dev` 启动透明窗；CI 绿灯 |
| 设计系统 | `tokens.css`（PRD §4.5 全部 Token）、字体子集（霞鹜文楷标题 + 系统黑体）、`CapsuleButton/Bubble/Toast` 基础组件 | Storybook 或演示页核对视觉 |
| 咕噜本体 F1 | PetSprite 200×200 SVG（待机/开心/安慰/好奇/委屈/困/举牌/睡着）、呼吸 4s/6s、眨眼 3–6s、视线跟随、小动作（20–40s 加权）、打盹（15 分钟）；手势判定（单击 <0.4s & <8px / 长按 ≥0.4s / 拖动 >8px / 双击 / 右键）；快捷菜单；尺寸三档；始终置顶；位置记忆与 clamp；托盘（左键显隐、右键菜单）；单实例锁；`ignored` 2 秒形态 | L0–L1 可演示；F1 四条验收标准通过（含点击穿透、拖动不录音、点击停 TTS 的占位验证） |
| 状态机 | XState `petMachine` + 优先级/打断 guard + 单测（状态迁移表全覆盖） | 状态机单测通过 |
| 首次引导 F12 | 3 步主引导 + 1 步可选（称呼/城市，可跳过）、免责声明一行、引导完成后一次「按住我，说句话试试」提示；跳过/不点按钮自然消失 | 新用户 30 秒内理解；不阻塞使用 |
| 内容初版 | 人设 Prompt v1、台词库初版（含 8 类兜底各 ≥3 条）、禁忌词、动作映射、`check-content.ts` 接入 CI | 内容校验通过 |
| 并行（非工程） | 用户访谈 3–5 人、一页纸、人设灵魂、视觉设定 | 访谈结论回写需求假设 |
| 周末验收 | 演示透明桌宠全部 L1 互动 | **L0–L1 达成** |

#### 7.2.1 W1 Day 3–5 实施记录（2027-01-02）

> 交接与验证细节见 `docs/w1-进展与交接.md`。W1 产出：L0–L1 可演示、`pnpm test` 144 用例全绿、`check:content` / lint / typecheck / format / build / check:bundle-size / check:secrets 全过、W1 桌面自检 27/27。

- **工程骨架**：`packages/shared`（constants 补全 PRD 数字、设置 / 状态 / 效果 / 事件 / 内容 / 存储 / chat 等 Zod Schema）、`packages/content`（4 个台词 JSON + 2 个 Prompt + 8 个规则 JSON，纯数据）、`packages/core`（ports / utils / settings / flags / XState v5 `petMachine` / onboarding / telemetry / dialogue 兜底与气泡字数 / `CoreRuntime`）、`packages/ui`（tokens + 字体子集 + 组件 + `PetApp` + `DesignDemo`）、`apps/web-demo`（骨架 + 设计系统演示页）、`scripts/check-content.ts`、`scripts/check-bundle-size.ts`、`scripts/check-secrets.ts`、`.github/workflows/ci.yml`。
- **F1 咕噜本体**：`PetSprite` 200×200 SVG 8 表情（idle / happy / comfort / curious / wronged / sleepy / sign / sleeping），呼吸 10s（4s 吸 + 6s 呼）、眨眼 3–6s（120ms）、视线跟随、20–40s 加权小动作、15 分钟打盹、悬停耳朵微动、拖拽摆动、落地 Q 弹、ignored 2s 垂耳；手势纯函数识别器（单击 <0.4s 且 <8px / 双击 350ms / 长按 ≥0.4s / 拖动 >8px 且不录音 / 倾听后拖出 80px 或右键取消）；快捷菜单、三档尺寸（快照驱动 CSS 尺寸）、始终置顶、位置记忆与 clamp、托盘（左键显隐 + 右键菜单）、单实例锁；正式主窗与 S1/S2 预研入口并存。
- **XState 状态机**：`behaviorState` 14 态（含 startup 过渡态）+ `overlayState` + `online` 正交标志；优先级/打断规则硬编码进迁移表与 guard（点击咕噜停 TTS、进入倾听前停 TTS、拖动中不录音、举牌超时 → ignored 2s、overlay 互斥等），状态迁移表单测全覆盖（假时钟）。
- **F12 首次引导**：3 步主引导气泡 + 免责声明一行 + 可选步骤（称呼 ≤8 字 / 城市 ≤20 字，可跳过；30s 无操作自动结束）+ 完成后一次「按住我，说句话试试」；不点按钮按气泡停留自然推进，不阻塞；**不在引导里申请麦克风权限**；可选步骤打开时临时可聚焦，关闭后恢复不抢焦点。
- **内容初版**：8 类兜底各 3 条（共 24 条）、时段问候 / 祝福 / 小报模板、被摸 / 菜单 / 引导 / Toast / 共练 / 睡前 / 危机 / 占位等固定文案（141 条台词）、高频预设 23 条、`banned-phrases` 8 类、`crisis-keywords` 3 组（含 allowlist 负例自检）、`hotlines`（12356，**尚未人工核实，上线前必须核实并填 verifiedAt**）、`actions` 13 动作 → 8 表情 / 音效映射、`enums.zh-CN` 覆盖全部枚举 code、`proactive-rules` / `foreground-rules` / `bilibili-filter` 与 constants 一致性由 `check-content` 校验。
- **W1 占位（W2 替换）**：语音链路未接入——有效倾听后 `CoreRuntime` 600ms 后返回本地「平静」兜底气泡并发出 `tts/speak`；renderer 用 Web Audio 合成占位音效与占位 TTS（`packages/ui/src/audio/placeholder-audio.ts`），用于 F1 验收 4「点击咕噜停止 TTS」的占位验证。W2 接入真实 ASR/LLM/TTS 时替换 `startPlaceholderReply` 与 placeholder-audio。
- **W1 新增口径**：`data/window-state.json`（窗口位置，见 §3.10）；`runtime-state.json` 增 `firstTalkHintShown` / `lastLaunchDate`；`CoreRuntime` 注入 XState 时钟（同一 `ClockPort`，测试可假时钟精确推进）；视图状态用 React 本地状态；动画用 CSS transform/opacity（暂未引入 motion/Zustand）。

### 7.3 W2：感知与对话（L2 → L3）

| 项 | 任务 | 产出 / 验收 |
|---|---|---|
| 代理服务 | Hono 应用 + Vercel 入口 + 本地 dev server；`/api/chat /api/asr /api/tts /api/tts/preset /api/weather /api/briefing /api/health`；CORS、限流、请求 ID、错误格式；Provider 适配层（DashScope 主 + Mock 供测试）；guard 流水线（Zod、JSON 修复、禁忌词、字数、危机词、兜底） | 本地与 Vercel 预览环境接口可用；契约测试与 guard 单测通过 |
| 语音链路 F2 | 按住说话（≥0.4s / <0.8s 误触 / 30s 上限 / 取消 / 菜单“竖起耳朵”结束方式 / 录音中再点结束）；首次真正进入倾听时才申请麦克风权限（不在引导中申请）；权限与占用 Toast；声学特征；ASR 重试 1 次；思考态（1.2s 后「嗯…」）；打字输入 F2.6（同一处理链路、IME 安全、打字也朗读开关）；LLM 调用（客户端 7.8s deadline / 服务端上游 7.2s / 不重试 / 兜底 1 次）；回应渲染（气泡拆分、逐字、按钮、动作）；TTS 播放/打断/缓存/失效/连续失败静音；多轮上下文 5 轮与追问上限 2 次；「没有啦」纠正 | L2 可演示；F2 验收标准全过（含 P50/P95 延迟埋点统计）；离线与接口失败走兜底 |
| 记忆 F3 | `facts/mood_events/relationship/conversation` 存储与写入规则；检索打分注入；未闭环回访调度（12–36h、10–21 点、活跃空闲、每事件 1 次、36 小时窗口超时闭环）；「允许咕噜记住我」关闭行为；`raw_text_optional`；纠正记录；记忆管理 UI（分组、删除、清空二次确认、空态）；关系天数 | L3；F3 验收标准通过（含假时钟单测） |
| 危机协议 F2.7 | 本地关键词（离线）+ 服务端 + 模型 `severity` 三重；CrisisCard（文案、热线配置、可关闭“我现在还好”）；本地高优先级事件 + `crisis_triggered`；测试前检查脚本 | 断网、模型超时、转写命中三种路径均弹卡片且可关闭 |
| 设置 F11 | 5 标签页全部 P0 项；即时生效持久化；Esc 关闭；Tab 遍历；每项一行说明；数据存储说明、麦克风说明与系统权限入口；重置所有设置；关于页（版本、免责声明、导出本地统计） | 逐项对照 PRD F11 验收；键盘可操作 |
| 夜览 F10 | 22:30–06:30 自动切换（气泡 `--night-bg`/`--night-text`，1s 平滑过渡，说话中途不切换）；可关闭；Web 演示跟随演示控制台切换 | 时间边界单测 + 视觉检查 |
| 主动引擎基座 F4 | 调度 tick、额度/节奏、勿扰时段（含跨午夜）、安静 1 小时、忽略退避（连续 2 次降一档）、回访触发；`proactive_log`；埋点 | 假时钟单测覆盖 PRD F4 验收 1–4（会议静默等依赖 F6 的在 W3 联调） |
| 存储与日志 | 原子写、备份恢复、迁移；JSONL 日志与埋点文件轮转；导出本地统计 | 损坏文件恢复单测通过 |
| 周末验收 | 完整“被听见”闭环（按住说 → 听到回应 + 声音 + 动作 → 第二天回访） | **L2–L3 达成**；端到端延迟实测入表 |

#### 7.3.1 W2 进展（进行中，2027-01-02）

> 详细开发过程、验证记录与下一步指引见 `docs/w2-进展与交接.md`。

- **已完成：代理服务与契约（W2 第一项）**。`apps/server/src/`：`app.ts`（`createApp` 可注入 config/providers/clock/limiter/logger，便于契约测试；默认单例 `app` 供 dev.ts / fc.ts）+ 7 个路由（`/api/chat` `/api/asr` `/api/tts` `/api/tts/preset` `/api/weather` `/api/briefing` `/api/health`，实现在 `handlers/`）+ `lib/`（env 校验与默认值、统一错误体 `{ error: { code, message, requestId } }`、结构化白名单日志、Prompt 加载、请求体/限流 key 工具）+ `guard/`（`jsonRepair` 取平衡 JSON/围栏/去尾逗号修复一次；`bannedWords`；`crisisWords` 含 allowlist；`validateOutput` 6 步后置校验/修复/兜底：低置信度模板、invite 规范化（缺省取台词库 `petLines.inviteDefaults`）、memory_write 规范化、气泡字数三档、禁忌词删句重组、模型 `severity=crisis` 保持；`rateLimit` 内存固定窗口）+ `providers/`（DashScope/DeepSeek OpenAI 兼容 LLM、`qwen3-asr-flash` input_audio ASR、`cosyvoice-v3-flash` 两步 TTS、Open-Meteo + ipwho.is 天气、B 站热门 + `bilibili-filter` 过滤、全部可注入 fetch 便于测；缺 key 时返回 Unavailable → 路由按降级矩阵处理）+ `cache/`（天气按城市 10 分钟、热门 15 分钟、预设 TTS 内存缓存 ≤64 条）。
- **口径补充**：① 限流 W2 先用实例内存固定窗口（`RateLimiter` 接口保持可平换 Upstash/Redis，暂未接 Upstash）；② QWeather 备选暂未实现，`WEATHER_PROVIDER=qweather` 时回落 Open-Meteo（免 key 为主；若国内访问不稳，W3 前评估和风）；③ `/api/chat` 先按字素截断 `input` 到 2000 字再做 `ChatRequestSchema` 校验；`/api/asr` 仅接受带 RIFF/WAVE 头的 WAV（否则 415），服务端不重试；`/api/tts` 60 字按字素计；`/api/tts/preset` 携带 `text` 查询参数直接 400；④ **FC 打包产物新增 `prompts/` 目录**（`chat.v1.md`、`persona.v1.md` 与 `index.js` 同包，zip ≈162KB），`lib/prompts.ts` 源码态读 `packages/content/prompts`、FC 态读 `dist/prompts`；⑤ `dev.ts` 启动自动加载 `apps/server/.env`（已存在的环境变量优先）。
- **测试与验证**：新增 61 条测试（`guard/*.test.ts`、`routes.test.ts`、`providers/providers.test.ts`、`test-utils.ts` 注入 fake providers/假时钟/SpyLogger），全仓 **205/205** 通过；覆盖每路由入参校验、限流 429（IP+Session 分桶 / Retry-After）、CORS、错误映射、后置流水线各分支、超时与上游异常兜底（chat 一律 200 + degraded）、briefing 过滤与缓存 TTL、weather 城市缓存与失败降级、tts preset 白名单 / 缓存头 / 内存缓存、日志不含原文；mock 模式本地进程冒烟通过；**真实 B 站热门接口冒烟可取到候选并经过滤（已补充 出轨/离婚/霸凌等屏蔽词）**。Open-Meteo 在本机直连超时（返回 `{ weather: null }` 符合降级），需在 FC 上验证连通性。
- **待做（W2 剩余）**：客户端 `ApiClient` 与语音链路 F2（S2 录音迁入 `packages/ui/src/audio/`、真实 ASR/LLM/TTS 替换 W1 占位、气泡拆分、多轮、纠错）；危机协议客户端卡片与三重触发联调（服务端短路已就绪）；记忆 F3 与存储/日志；设置 F11；夜览 F10；主动引擎基座 F4；**阿里云 FC 控制台配置环境变量并上传新 zip**（当前线上仍为 S5 最小 hello）。

### 7.4 W3：桌面世界与疗愈（L4 + Web 演示 + 打包），Day 21 功能冻结

| 项 | 任务 | 产出 / 验收 |
|---|---|---|
| 主动引擎完整 F4 | 完整触发：开机之礼接入 F5、未闭环回访、深夜刷视频（F6）、睡前（F9）、久坐（P1 后置）；开机小报与回访同刻顺延 60 分钟；逐项开关与“安静 1 小时”；日志与埋点 `proactive_sent/ignored/responded` | F4 验收 1–4 全过；误扰自查 0 |
| 前台感知 F6 | `ForegroundWatcher` 分类 + 连续时长（容忍 ≤3 分钟切换）；关闭感知开关；深夜刷视频举牌（从角落滑上、牌面 1…10 每 ~2s 原地更新共 ~20s、不语音不出气泡、不抢焦点、不遮视频区、点击牌子/咕噜收起并「好，继续吧。」、忽略数完 10 个数后放下 + 2 秒小委屈）；多屏取咕噜所在屏幕（默认主屏）右下角；勿扰内仍可触发（仅牌面） | F6 验收全过（含游戏/会议不触发） |
| 开机小报 F5 | 首次活跃（launch / resume）触发；第一气泡 1.5s 内本地时段问候（并行请求 `/api/weather`，1.5s 内到达则并入，否则 5s 内并入第二气泡或省略）；并行请求 `/api/briefing`（总预算 5s）；第二气泡 = 热门分享 + 可选昨日**事实**记忆提醒，默认模板拼接、预算内可选模型润色（超时即模板，§3.6）；[一起看] [等会儿]，点 [等会儿]/无操作 → 气泡自动消失不追问；热门过滤（轻松/搞笑/萌宠/美食/游戏/知识/音乐；7 天内不重复 `shown_videos`）；勿扰仅文字；引导未完成不播、完成后当天可补播一次 | F5 验收全过（含跨天常驻 resume 场景、外部数据失败降级、昨日事实记忆引用） |
| 陪看 B 站 F7 | 入口（小报按钮 / 菜单）；选片（候选池 + `shown_videos` 7 天去重）；`openExternal` 打开 `bilibili.com/video/{bvid}`；失败打开热门页 + 提示；缩至 110px 停靠右下 + 悬停「结束陪看」；开场 30s 静默、≥60s 间隔最多 3 条本地台词（按标题关键词）、气泡缩至宽 200px 且 3 秒自动消失、默认无语音、「陪看时说话」设置；离开视频页连续 2 分钟自动退出；90 分钟上限 | F7 验收全过（5 秒内打开并进入陪看；10 分钟 ≤3 次冒泡且无语音） |
| 呼吸共练 F8 | 全屏浮层窗（柔光 25% + 240px 圆 + 咕噜）；4s 吸 / 6s 呼 × 3 轮；轻铃；`1/3` 等；右上角临时静音（不改全局）；「结束也没关系」/ 点空白 / Esc 退出；结束语；`soothed_at`；减弱动效改为数字/渐变 | F8 验收三条全过（含 1 秒内进入、Esc 退出、静音仅本次） |
| 睡前仪式 F9 | 23:30 触发（用户在电脑前、非对话/共练/陪看、勿扰内照常）；不在则 30 分钟内首次活跃补发；暖暗遮罩 35% + 320px 卡片；两按钮；贪睡 10 分钟仅一次且第二次仅一个按钮；无回应自己睡着；点遮罩关闭当晚不再弹；更慢更轻语音；`bedtime_shown/action` 埋点 | F9 验收全过（30 秒内出现；贪睡语义；关闭不重复） |
| 系统行为 F14 | 开机自启动（默认开、`setLoginItemSettings` 与设置同步、登录启动时勿扰规则）；单实例；退出销毁托盘与窗口；崩溃日志与下次启动正常；所有用户可见错误人设化 | F14 逐项检查 |
| Web 演示 F13 | `apps/web-demo` 复用 `packages/ui` + `CoreRuntime`；假桌面背景（模拟 B 站页、文档窗口）；顶部提示条（可关）；首次 1 屏手势说明（点我 / 按住说话 / 右键菜单）；`LocalBridge` + `MemoryStorage` + `MockForeground` + `MockClock` + `DemoScenarios`（演示按钮向**同一 CoreRuntime** 注入模拟时钟/前台/未闭环事件，不写死动画）；浏览器录音（无权限自动切打字）；核心路径（摸头、按住说话→回应+语音、呼吸共练、模拟刷 B 站 45 分钟举牌、模拟第二天回访、陪看、睡前）；**最小演示控制台**：4 个核心按钮（模拟刷 B 站 45 分钟 / 模拟第二天回访 / 触发睡前仪式 / 切换白天夜晚）+ 模拟窗口类别切换（video / work / meeting / game，满足 F13“当前模拟窗口类别可在演示控制台切换”）；纯内存刷新重置；≥1200px / 1024–1199px / <1024px 提示；部署到 Vercel | F13 核心路径 + 4 按钮在 Chrome/Edge/Safari 跑通；面试官免安装可体验 |
| 打包与分发 | electron-builder NSIS 安装包（免管理员、可改目录、开始菜单/桌面快捷方式、体积 ≤150MB、未签名情况的《首次运行说明》随包）、便携 zip（可选）、卸载时询问是否删除本地记忆数据（`installer.nsh`）；图标与版本信息；安装/升级/卸载实测 | 干净 Win10/Win11 虚拟机安装→运行→卸载数据选择全过 |
| P1（仅有余力，按序） | P1-4 全屏/会议自动静默 → P1-8 全局快捷键 → P1-1 久坐提醒 → 控制台扩展场景；未实现的 P1 在设置中隐藏对应行（如久坐提醒），不出现无效开关 | W3 末未完成即砍，不延期 |
| 关键节点 | **Day 21 功能冻结**；招募 5–8 位 7 天试用者（W3 末发放安装版） | **L4 达成 + 安装包 + Web 演示上线** |

### 7.5 W4：验证与呈现

| 项 | 任务 |
|---|---|
| 测试前 | 再次验证危机协议（触发 → 热线卡片 → 可关闭） |
| 可用性测试 | 8–12 人 × 20 分钟，按 PRD §8.3 四个任务执行；记录首次完成“按住说话并得到回应”的时间、纠正按钮发现率、设置可发现性、原声反馈 |
| 7 天试用 & Dogfooding | Dogfooding 自 W3 起连续记录；回收本地使用统计（导出 JSON，不含原文），计算 D3/D7 留存率、有效陪伴回合数/周、回访回应率、主动回应率、误判纠正率、误扰反馈数、崩溃率、单活跃日成本 |
| 修复 | Top3 问题修复 + 回归；只修 P0 级，不加新功能 |
| 性能与安全终检 | 待机 CPU、内存、冷启动、帧率、端到端延迟实测；key 不泄露检查（安装包/前端 bundle grep）；`npm audit`/依赖检查；隐私开关逐项验证 |
| 呈现物料 | 3 分钟视频、作品集 case study 页（复用本方案与 PRD 的架构图/决策故事）、一页纸、面试 5 分钟讲法与问答演练；外部信号：发布 60 秒 demo 到小红书/即刻/B 站，记录播放与“求链接”数（目标 ≥10 条明确需求信号） |
| 发布 | 打 tag `v1.0.0`，GitHub Release 附安装包 + `首次运行说明.md` + SHA256；Vercel 生产部署代理与 Web 演示并冒烟 |

### 7.6 开发依赖顺序（关键路径）

```
基础规范/骨架 ─▶ 透明窗+状态机 (W1) ─▶ Bridge + CoreRuntime ─▶ 代理服务契约 (W2 起点)
                                                │                      │
                                        语音链路/危机 ◀───────────────┘
                                                │
                                  记忆/回访 ─▶ 主动引擎 ─▶ F5/F6/F7/F8/F9 (W3)
                                                │
                                    Web 演示（复用 UI+Core）─▶ 打包 ─▶ 测试与发布 (W3末–W4)
```

### 7.7 测试策略

| 层级 | 工具 | 覆盖重点（必须自动化） |
|---|---|---|
| 单元（core） | Vitest + 假时钟 + 种子随机 | 状态机全部迁移与优先级；主动引擎（DND 跨午夜、nightKey 跨午夜计数、额度/间隔、连续 2 次忽略降级与恢复、安静 1 小时压制全部主动含固定仪式、30 分钟补发、回访 12–36h/10–21 点/顺延 60 分钟/上限 1 次/36h 超时闭环）；`daily_first_active`（launch、resume、跨午夜连续使用）；气泡字数与拆分（含标点/emoji/中英混排）；禁忌词与危机词；检索打分与“未闭环占 1 席”；记忆写入规则；LLM 输出校验/修复/兜底；设置迁移；时间工具 |
| 单元（server） | Vitest + Mock Provider | 每路由入参校验、限流、CORS、错误映射；chat 后置流水线（非法 JSON、低置信度约束、invite 文案长度、超字数、禁忌词、危机短接、超时兜底、上游异常统一 200 兜底）；超时分层（§4.4）；briefing 过滤与缓存；weather 城市缓存且响应 `private, no-store`；tts preset（GET 白名单且非法 presetId 400、不接受客户端 text、缺 `v` 时 `private, no-store`、`CONTENT_VERSION` 变更使缓存失效） |
| 契约测试 | Vitest + Zod | 客户端 `ApiClient` ↔ 服务端 handler 同一 `packages/shared` Schema 双向校验 |
| 组件测试 | Vitest + Testing Library（可选） | 气泡按钮、设置项控件、输入面板 IME、记忆列表 |
| E2E（Web 演示） | Playwright + mock 模式 | 首次引导→摸头→打字/录音→回应+动作+语音（mock 音频）→纠正；危机词弹卡片；4 个核心按钮 + 模拟窗口类别切换各自效果；刷新重置；窗口宽度断点提示 |
| E2E（桌面） | Playwright Electron（或手工清单 + 脚本辅助） | 启动→引导；点击穿透（空白区 vs 宠物/按钮/举牌）；拖动与位置恢复；托盘显隐；设置即时生效；自启动开关；打包后安装/卸载（手工在干净虚拟机） |
| 性能测试 | 脚本 + 手工采样 | 待机 CPU（5 分钟均值）、内存、冷启动、首条气泡延迟、ASR/LLM/TTS 分项 P50/P95（本地埋点导出聚合） |
| 内容/合规 CI | `check-content.ts` + grep | 台词字数/禁忌词/兜底数量/动作映射/Prompt 版本/热线字段/仓库无 key |
| 发布前冒烟 | 手工脚本（W4） | 所有外部接口故障注入：断网、ASR 5xx、LLM 超时、TTS 超时、天气/热门失败、active-win 失败 → 逐条对照 §3.6/§4.3 降级矩阵 |

**Mock 策略**：服务端 `LLM_PROVIDER=mock` 返回确定性 JSON（按输入关键词映射），`ASR_PROVIDER=mock` / `TTS_PROVIDER=mock` 返回 fixture 文本与音频，供 E2E 与离线开发；客户端测试用 MSW 拦截 fetch；Electron E2E 通过 `GULU_API_BASE` 指向本地 mock 服务。

### 7.8 Definition of Done 执行清单（每个 P0 功能）

- [ ] 功能可用，PRD 该功能全部验收标准通过（自动化或记录在案的验证）
- [ ] 异常与兜底表逐行验证（§3.6 / §4.3 对应项）
- [ ] 文案过禁忌词与人设（`check-content` + 人工复审）
- [ ] 埋点按 PRD §8.2 写入本地
- [ ] 无崩溃、无技术报错外露；日志无原文/无窗口标题
- [ ] 单元测试通过；相关 E2E/手工清单通过
- [ ] 更新设置项/文案时同步 `packages/content` 与对应说明

---

## 8. 部署方案

### 8.1 环境与域名规划

| 环境 | 用途 | 代理 | Web 演示 | 桌面端 |
|---|---|---|---|---|
| local | 开发 / E2E | `pnpm dev:server`（`http://localhost:8787`，`LLM_PROVIDER=mock` 可选） | `pnpm dev:web`（`http://localhost:5173`） | `pnpm dev:desktop`（指向 localhost 代理） |
| preview | PR 预览 / 内测 | Vercel Preview 部署（每 PR 独立 URL） | Vercel Preview | 开发构建指向预览代理 |
| production | 面试与试用 | `api.<domain>`（Vercel 生产）或国内托管 | `demo.<domain>`（Vercel 静态 + HTTPS，麦克风可用） | 安装包内默认 `VITE_API_BASE_URL=https://api.<domain>` |

- 域名需自有并提前解析；Web 演示必须 HTTPS（浏览器麦克风权限要求）。
- 国内网络可达性是关键：**S5（2027-01-01）实测结论**：Vercel 注册被手机号验证拦截（+86 收不到短信）且 `*.vercel.app` 国内不稳 → 启用备选**阿里云函数计算 FC**（华南1 深圳，事件函数 / Node.js 20 / `index.handler` / HTTP 触发器无需认证）。已上线最小服务 `gulu-server`（`https://gulu-server-hgwogazwlp.cn-shenzhen.fcapp.run`，国内访问 77–95ms、均值 ≈89ms）。FC 注意：默认域名强制 `Content-Disposition: attachment`（浏览器直接打开变下载；程序调用不受影响；正式浏览器访问需自定义域名 + 备案）；默认域名网关会对任意 Origin 回显 CORS 头（当前无 Cookie/鉴权、key 不在客户端，可控；上线前处理）；运行时 event 为 Buffer/JSON 字符串（`apps/server/src/fc.ts` 已归一化）；改代码需 `pnpm --filter @gulu/server build` 出 zip 后在 FC 控制台「代码 → 上传 zip → 保存并部署」。Web 演示可托管在对象存储 + CDN（同样需 HTTPS）。
- 降级开关：代理侧环境变量可临时关闭某能力（如 TTS 上游故障时，客户端本来就有兜底，无需远程开关）。

### 8.2 代理服务部署（Vercel 主 + 国内备选）

> **S5 实测修订（2027-01-01）**：主用部署改为阿里云函数计算 FC（见 §8.1）；Vercel 方案因注册受阻与国内访问不稳暂不采用。`apps/server` 已内置 `scripts/build-fc.mjs` 产出 FC zip（`dist/index.js` + `dist/gulu-server-fc.zip`），接口契约不变，后续仍可按本节 Vercel 步骤平迁。W2 产物 zip 内为 `index.js` + `prompts/`（`chat.v1.md`、`persona.v1.md`，约 162KB）。

**Vercel（主）**：
1. 仓库导入 Vercel，Root Directory 设为 `apps/server`；Framework 选 Other；Node.js 20+。
2. 开启 “Include source files outside of the Root Directory in the Build Step”（pnpm workspace 共享包需要）；Install Command 用仓库根的 `pnpm install`，Build Command 用 `pnpm --filter @gulu/server build`（或直接引用 TypeScript 源码）；`vercel.json` 配置函数 `maxDuration`（chat/asr/tts 15s、briefing 10s、weather 5s）与区域（如 `hkg1`/`sin1`，按国内访问测速选定）。
3. 环境变量在 Vercel 控制台按 Preview / Production 分别配置（§6.1 全部）；`ALLOWED_ORIGINS` 加入 Web 演示生产域名与预览域名。
4. 连接自定义域名 `api.<domain>`，开启强制 HTTPS。
5. 发布：`main` push 自动生产部署；PR 自动预览；上线前跑 `/api/health` 与冒烟脚本（chat 正常 JSON、asr 小音频、tts 与 tts/preset 返回 mp3、weather 结构合法、briefing 结构合法）。
6. 限流：配置 Upstash Redis（免费额度足够），未配置时自动退回实例内存限流。

**阿里云函数计算 FC（备选，接口契约不变）**：
- 用函数计算 3.0 的 Web 函数（Custom Runtime/容器）运行 `@hono/node-server` 监听同一 Hono 应用，或把 FC HTTP 事件适配为 Web 标准 Request 后调用 `app.fetch`；HTTP 触发器路由 `/api/*`；环境变量在 FC 控制台同一处配置；
- 选择香港地域避免 ICP，或内地地域 + 已备案域名；Web 演示静态站放 OSS + CDN；
- 切换时只需更新桌面端构建期的 `VITE_API_BASE_URL` 与 Web 演示的代理地址 / rewrite，客户端代码零改动。

**超时与冷启动注意**：Vercel 函数冷启动对首请求可能增加 1–2s；开机小报 5s 预算与首条气泡 5s 预算已包含此抖动余量；可用外部 uptime 探活（如 UptimeRobot 每 5 分钟请求 `/api/health`；Vercel Hobby 的 Cron 频率受限，不依赖它）降低冷启动概率；所有上游请求在服务端用 `AbortSignal.timeout` 限制，确保函数不超 `maxDuration`。

### 8.3 Web 演示版部署

- 构建：`pnpm --filter @gulu/web-demo build` → 静态 `dist/`；资源全部本地（假桌面背景用压缩 WebP、字体子集）。
- 托管：Vercel 静态部署（与代理同仓库不同项目，或同一 Vercel 项目不同路径；推荐独立项目 `demo.<domain>` 指向 `apps/web-demo`，`VITE_API_BASE_URL` 指向 `api.<domain>`）。
- 响应头：`Content-Security-Policy`（允许 `connect-src` 到代理域名、`media-src blob:`）、`X-Content-Type-Options: nosniff`、`Referrer-Policy: no-referrer`。
- 功能：纯内存数据刷新重置；无麦克风权限自动切打字；代理不可用时内置离线演示数据兜底（PRD §10.1 风险应对：本地 mock 响应保证核心界面可演示）。
- 验收：Chrome / Edge 最近两个大版本、macOS Safari 基础可用；首屏 ≤3s（宽带）；三个宽度断点行为符合 NFR-3。

### 8.4 桌面端打包与分发

**electron-builder 关键配置**（`apps/desktop/electron-builder.yml` 要点）：

```yaml
appId: com.gulu.pet
productName: 咕噜
directories: { output: release, buildResources: build }
asar: true
asarUnpack:
  - "**/node_modules/active-win/**"            # active-win 的平台二进制需解出 asar
compression: maximum
files:
  - out/**/*
  - package.json
  - "!**/*.map"
extraFiles:
  - from: build/首次运行说明.md             # 随安装目录附一页说明（PRD NFR-10）
    to: 首次运行说明.md
win:
  target: [{ target: nsis, arch: [x64] }]      # 可选附加 portable zip
  icon: build/icon.ico
  executableName: gulu                          # 可执行文件用 ASCII 名，中文仅用于界面/快捷方式，降低自启动与编码风险
  requestedExecutionLevel: asInvoker            # 免管理员
nsis:
  oneClick: false
  perMachine: false
  allowToChangeInstallationDirectory: true
  createDesktopShortcut: true
  createStartMenuShortcut: true
  include: build/installer.nsh                  # 卸载时询问是否删除 %APPDATA%\gulu
  artifactName: Gulu-Setup-${version}.exe
```

**依赖打包注意**：electron-vite 默认 externalize 生产依赖，electron-builder 会自动收集 `dependencies`；若要压体积，可用 `externalizeDepsPlugin({ exclude: [...] })` 把纯 JS 依赖打进 main bundle，仅保留需解包的原生/二进制依赖（active-win）。active-win 必须保持为外部依赖并留在 `dependencies`（不能打进 main bundle，否则找不到其 helper 二进制）。打包后先跑 `electron-builder --dir`，确认 `resources/app.asar.unpacked` 中存在 active-win 二进制并做一次前台感知冒烟。

**体积控制（≤150MB）**：只打 `out/` 产物（main/preload/renderer 构建后）与生产依赖；不引入需编译的原生模块（避免 `better-sqlite3`、`ffmpeg`；active-win 的预编译 helper 除外，走 asarUnpack）；字体按用字子集；背景图仅 Web 演示使用不进桌面包；CI `check-bundle-size.ts` 校验安装包大小，>150MB 直接失败告警；安装界面与《首次运行说明》展示安装后占用（PRD NFR-10）。

**首次运行说明**（随 GitHub Release 与安装页提供）：未签名导致 SmartScreen「Windows 已保护你的电脑」→ 点击“更多信息 → 仍要运行”；说明本软件数据仅存本地、卸载时可选择删除记忆数据。

**开机自启动**：设置项同步调用 `app.setLoginItemSettings({ openAtLogin, path: process.execPath, args: ['--autostart'] })`；开发态不生效（`!app.isPackaged` 时跳过）；启动参数 `--autostart` 仅用于埋点区分启动来源（`app_launch` 属性），勿扰时段规则一视同仁。应用启动最早处调用 `app.setAppUserModelId('com.gulu.pet')`，并在 `ready` 前固定 `userData` 路径（§3.10）。

**卸载数据**：`installer.nsh` 在卸载完成前用 NSIS 弹窗询问“是否同时删除咕噜记住的本地记忆与设置？”→ 选是则 `RMDir /r "$APPDATA\gulu"`（保留用户自选导出文件）；文档与安装说明写明默认保留数据以便重装恢复。

**分发流程**：推 tag `v1.0.0` → GitHub Actions 在 `windows-latest` 上打包 → 生成 Release：`Gulu-Setup-1.0.0.exe`、`Gulu-1.0.0-portable.zip`（可选）、`首次运行说明.md`、`SHA256SUMS.txt`、release notes。不做自动更新（MVP 无要求；后续可接 electron-updater）。

**兼容性验证矩阵（手工，打包前）**：Windows 11 24H2/25H2、Windows 10 22H2（≥1909）；分辨率 1280×720 / 1920×1080 / 2560×1440；缩放 100% / 150% / 200%；中英文输入法（微软拼音、搜狗）；干净虚拟机安装/运行/卸载（含数据删除选项）；注销/重启登录后开机自启动生效（标准路径与含中文用户名/路径的账户各测一次）。

### 8.5 CI/CD（GitHub Actions）

| 流水线 | 触发 | 步骤 |
|---|---|---|
| `ci.yml` | PR / push main | pnpm 安装 → `check-content` → `lint` → `typecheck` → `test`（core/server/ui）→ `build`（desktop/web/server）→ `check-bundle-size`（构建产物）→ 密钥泄露 grep |
| `e2e.yml` | PR / 手动 | 启本地 mock server → Playwright Web 演示用例（Chromium）；桌面 Electron 用例（Windows runner，可选或夜间） |
| `deploy-server.yml` | main push（与 Vercel Git 集成二选一，避免重复部署） | Vercel 生产部署 → 冒烟 `/api/health` + 接口检查（chat / asr / tts / tts-preset / weather / briefing） |
| `release-desktop.yml` | tag `v*` | Windows runner：`pnpm --filter @gulu/desktop build` → electron-builder NSIS/portable → 校验体积 → 创建 GitHub Release 并上传安装包、说明、SHA256 |
| 依赖与安全 | 每周 / PR | `pnpm audit --prod`（允许告警，人工评估）；Dependabot 可选 |

### 8.6 运维、监控与回滚

- **本地可观测**：设置 → 关于 → 导出本地使用统计（聚合 JSON）；日志文件保留 7 天自动清理；导出前用户可见字段说明（不含对话原文）。
- **服务端可观测**：Vercel 函数日志（结构化一行 JSON：requestId、路由、耗时、上游状态、降级/修复标志、匿名计数），不落原文；每次降级都是可检索字段（`degraded:true`）。
- **成本监控**：定时查看百炼 / DeepSeek 用量与账单，对照单活跃日 ≤¥0.5 目标；触发上限告警（控制台预算告警）；超预算时优先调低 `LLM_MODEL` 档位或收紧限流/演示额度。
- **回滚**：
  - 代理 / Web 演示：Vercel 控制台 Instant Rollback 到上一个部署（秒级）；
  - 桌面端：GitHub Release 保留上一版安装包，通知测试者回退安装；数据向下兼容（迁移只向前，回退前备份 `backups/`）；
  - 上游故障：切换 Provider 环境变量（`LLM_PROVIDER` 等）后重新部署，客户端零发版；客户端本地兜底保证界面始终可用。
- **值守原则（测试期）**：危机协议、隐私开关、时间窗口类改动必须跑对应单测；任何设置项默认值改动同步 PRD 与本方案。

---

## 9. 技术风险与应对

| 风险 | 概率 | 影响 | 应对（已落在方案中） |
|---|---|---|---|
| Electron 透明窗点击穿透在个别 Windows/缩放组合失效 | 中 | 挡住鼠标或点不到宠物 → 不可用 | W1 Day1 预研 S1；命中测试 + 空白恢复穿透兜底；`FF_RECT_FALLBACK` 矩形小窗降级预案；多机验证矩阵 |
| `active-win` 每 5 秒调用开销或被杀软误报 | 中 | 待机 CPU 超 3% / 安装被拦 | S4 实测；备选常驻 PowerShell helper；仅用进程名分类；卸载/关闭选项 |
| Vercel 国内访问不稳定 | 中高 | 面试现场/7 天试用体验差 | W1 实测；W2 末决策点；阿里云 FC / OSS+CDN 同构备选；Web 演示内置离线演示数据 |
| LLM 不按 JSON 输出 / 内容越界 | 中 | 气泡异常或禁忌词外露 | 服务端 Zod + 修复一次 + 兜底；客户端二次校验；`check-content` 管台词库；Prompt 版本化回归；8s 超时兜底 |
| ASR/TTS 时延超标（P95） | 中 | 端到端预算突破 | 选型阶段实测模型；ASR 词级时间戳；TTS 本地缓存 + 高频预热；气泡先于语音；8s 超时静默退回文字；换备用 Provider |
| TTS 无“温柔软糯”预设音色 | 中 | 人设偏差 | 多平台试听选最接近的预设女声写入 `TTS_VOICE`；Prompt/台词与语速 0.9、音量偏轻配合；音色 ID 配置化可随时替换 |
| 音频数据格式/时长与上游不兼容 | 低 | 识别失败 | 统一 16k mono WAV ≤30s，S2 用三家样本提前验证；`/api/asr` 兼容性测试进契约测试 |
| 安装包超 150MB / 被 SmartScreen 拦 | 中 | 面试官打不开 | 不引入重型原生依赖 + 字体子集 + 压缩；CI 体积检查；随包“首次运行说明”；Web 演示与视频保底呈现 |
| 常驻内存超 400MB | 中 | 违反 NFR-2 | 浮层/设置窗按需创建销毁；字体与图片精简；W3 打包后实测 `getAppMetrics`，必要时把浮层合并进主窗扩展模式 |
| 定时与跨天逻辑 bug（DND 跨午夜、常驻跨天、夏令时无、系统睡眠） | 中 | 误扰/漏触发 | 假时钟单测覆盖边界；每次 tick 用绝对时间戳重算而非累加；`resume/unlock` 事件 + `idle` 双重判定；`runtime-state.json` 记录 `lastFirstActiveDate` 等 |
| 危机协议路径被绕过 | 低 | 伦理/安全红线 | 三层触发 + 本地离线词表；用户测试前强制检查；单测覆盖离线、模型超时、转写命中；上线前人工核实热线 |
| 隐私泄露（原文进日志/代理） | 低 | 信任崩塌 | 日志字段白名单；服务端不落原文；动态 TTS 不缓存；`raw_text_optional` 默认关；CI grep 查 key；安装包检查 |
| 1 个月工期不足 | 高 | 交付不全 | 严格 P0 优先；Day 21 冻结；PRD §9.3 降级顺序（倾听降级点选+打字、本地兜底、砍 P1、Web+视频保底）；每周五检查进度 |
| B 站公开接口变动/限流 | 中 | 分享/陪看选片失败 | 代理缓存 + 失败降级到热门页 + 客户端跳过分享；接口封装单一 Provider 易替换；只取标题等公开字段 |
| 智能体/模型服务审核或额度限制 | 低 | 演示中断 | 提前申请额度与实名；主备 Provider 切换；本地兜底台词库；高频语音缓存；演示前预生成 |
| Web 演示 / 代理被刷量（公开链接被爬取） | 中 | 模型额度被快速消耗、成本超 ¥0.5/日 | 代理按 IP + 会话令牌桶限流、Web 演示阈值更严格；控制台预算告警；必要时通过 env 关闭 Web 端 AI 能力或加访问口令（客户端兜底仍可用） |

---

## 10. 交付物清单

| 类别 | 交付物 | 时间 |
|---|---|---|
| 文档 | 本实现方案（`docs/gulu_实现方案-v0.1.md`）、README（启动/目录/部署）、首次运行说明、.env.example、数据与隐私说明 | W1 起持续 |
| 代码 | monorepo：`apps/desktop`、`apps/web-demo`、`apps/server`、`packages/{shared,core,ui,content}`、`tests/`、`scripts/` | W1–W3 |
| 线上服务 | 代理 API（HTTPS）、Web 演示版（HTTPS）、自定义域名 | W3 |
| 安装包 | `Gulu-Setup-1.0.0.exe`（NSIS，≤150MB）、便携 zip（可选）、SHA256、GitHub Release | W3 末打包，W4 发布 |
| 数据 | 可用性测试记录（8–12 人）、7 天试用与 Dogfooding 本地统计导出、延迟/性能/成本实测表 | W4 |
| 呈现 | 3 分钟视频、作品集 case study 页、一页纸、面试 5 分钟讲法（含 3 个决策故事与技术口径） | W4 |

---

## 附录 A：PRD 追溯表

> 用于评审“方案是否覆盖 PRD 全部 P0 与 NFR”；每行对应 PRD 条款、方案落点与验证方式。

| PRD 条款 | 方案落点 | 主要验证 |
|---|---|---|
| F1 桌宠本体与基础互动 | §3.2、§3.4、§3.8；§7.2 W1 | E2E desktop（穿透/拖动/位置/菜单）+ F1 验收 4 条 |
| F2 倾听与对话（F2.1–F2.7） | §3.6、§3.12、§4.1–4.4；§7.3 W2 | core/server 单测 + E2E 语音（mock）链路 + 降级矩阵冒烟 |
| F3 记忆系统 | §3.7、§3.10；§7.3 W2 | 假时钟单测（回访窗口/闭环）+ 设置记忆 UI E2E |
| F4 主动引擎 | §3.5；§7.3 W2、§7.4 W3 | 假时钟单测（勿扰/额度/忽略降级/安静 1h）+ 主动埋点 |
| F5 开机小报 | §3.6 合成口径、§4.2；§7.4 W3 | 跨天 resume 单测 + 数据失败注入 + 时长断言（1.5s/5s） |
| F6 桌面感知与深夜提醒 | §3.9；§7.4 W3 | 分类单测 + 举牌数数（假时钟）+ 手动验收 |
| F7 陪看 B 站 | §3.4、§3.9；§7.4 W3 | 冒泡上限/间隔单测 + 离开 2 分钟/90 分钟上限（假时钟） |
| F8 呼吸共练 | §3.4；§7.4 W3 | 4s/6s×3 轮节拍单测 + E2E 进入 1s 内/Esc 退出/本次静音 |
| F9 睡前仪式 | §3.4、§3.5；§7.4 W3 | 到点/补发/贪睡仅一次单测 + 手动验收 |
| F10 夜览模式 | §7.3 W2 | 22:30/06:30 边界单测 + 视觉检查 |
| F11 设置面板 | §6.2 默认值表；§7.3 W2 | 键盘遍历/即时生效/重置/导出统计 E2E |
| F12 首次启动与引导 | §7.2 W1 | 新用户 2 分钟内完成首次对话（可用性测试）+ 引导跳过路径 |
| F13 Web 演示模式 | §1.3 D10、§3.2；§7.4 W3、§8.3 | Playwright 核心路径 + 4 核心按钮 + 模拟窗口类别切换 + 断点 + 刷新重置 |
| F14 托盘、系统行为与离线降级 | §3.2、§3.9、§3.10；§7.4 W3、§8.4 | 单实例/自启动/安装卸载（干净虚拟机）+ 故障注入 |
| NFR-1 兼容性 | §3.8、§8.4 验证矩阵 | Win10/Win11 多分辨率/缩放 + 浏览器矩阵 |
| NFR-2 性能 | §3.14 | CPU/内存/冷启动/帧率/延迟埋点聚合 |
| NFR-3 响应式与适配 | §3.15 | 桌面 clamp + Web 三断点 E2E |
| NFR-4 可靠性与优雅降级 | §3.6 降级矩阵、§3.10 原子写、§4.3–4.4 | 故障注入冒烟 + 存储损坏恢复单测 |
| NFR-5 隐私与安全 | §3.11、§3.7、§3.8 | 隐私开关逐项验证 + 安装包/bundle 无 key 检查 |
| NFR-6 可访问性 | §3.15 | 键盘遍历 E2E + 对比度/点击目标人工检查 |
| NFR-7 伦理与合规 | §3.11、§3.12 危机协议、§3.6 | 测试前危机协议检查 + 内容 CI + 热线核实记录 |
| NFR-8 成本 | §4.1 限流、§4.2 TTS 缓存、§8.6 | 真实账单核算 + 埋点统计单活跃日成本 |
| NFR-9 可维护性与可配置性 | §3.12 内容包、§3.13、§6 | check-content CI + 新增台词/触发不改代码检查 |
| NFR-10 安装与分发 | §8.4 | 体积检查 + 干净虚拟机安装/卸载数据选择 |
| NFR-11 可观测性（本地） | §3.10、§8.6 | 日志字段白名单检查 + 导出统计验证 |
| §9.2 四周里程碑 / §9.3 降级开关 | §7 全章、§9 风险表 | 每周五里程碑验收；触发降级开关记录 |

---

> 本文档与 PRD 配套使用：**PRD 定义“做什么、达到什么标准”，本文档定义“怎么搭、怎么写、怎么发”**。任何与 PRD 冲突之处以 PRD 为准；实现过程中调整技术方案时同步更新本文档版本号与变更记录。
