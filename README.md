# 咕噜（Gulu）

住在 Windows 桌面上的 AI 情绪陪伴桌宠（面试作品，MVP 4 周 W1–W4）。
权威文档见 `docs/`：[PRD v0.1.9](docs/gulu_PRD-v0.1.md)（内容冻结）、[实现方案 v0.1.8](docs/gulu_实现方案-v0.1.md)。

## 当前状态

**W1 完成（2027-01-02）**：

- Day 1–2 技术预研 S1–S5 全部完成（S1 透明窗与点击穿透、S2 录音与声学、S3 模型链路、S4 桌面感知、S5 部署与访问 → 阿里云函数计算 FC）。
- Day 3–5：完整工程骨架（`packages/shared / content / core / ui`、`apps/desktop / web-demo / server`）、设计系统（Design Tokens + 霞鹜文楷标题子集 + 基础组件）、**F1 咕噜本体**（PetSprite 200×200 SVG 8 表情、手势、快捷菜单、托盘、位置记忆、三档尺寸）、**XState 状态机**（14 行为状态 + overlay/online 正交，迁移表单测全覆盖）、**F12 首次引导**（3+1 步）、**内容初版**（141 条台词 + Prompt v1 + 全部规则 JSON）与 **CI**（check-content / lint / format / typecheck / test / build / bundle-size / secrets）。
- 验证：`pnpm test` 144 用例全绿；桌面端 W1 自检 27/27；`pnpm check:content`、`lint`、`typecheck`、`format:check`、`build`、`check:bundle-size`、`check:secrets` 全过。
- W1 占位（W2 替换）：语音链路尚未接入，有效倾听后先返回本地兜底气泡 + Web Audio 合成占位 TTS/音效（用于「点击咕噜停 TTS」占位验证）；当前形象为手绘小奶猫 SVG，正式发布前如需更精细美术仍可替换。
- **W2 进行中（2027-01-02，分支 `feat/w2`）**：代理服务与契约已完成（`apps/server` 全部 `/api` 路由 + 后置校验流水线 + Provider 适配层 + 契约测试，全仓 205 用例全绿）；下一步继续客户端 ApiClient 与语音链路 F2、危机协议、记忆 F3、设置 F11、夜览 F10、主动引擎基座、存储与日志。详见 [docs/w2-进展与交接.md](docs/w2-进展与交接.md)。

## 环境要求

- Node.js ≥ 22.12（推荐 22 LTS，见 `.nvmrc`）
- pnpm 12（`packageManager` 已锁定 `pnpm@12.30.1`）
- Windows 10 1909+ / Windows 11（桌面端）

## 快速开始

```bash
pnpm install
pnpm dev:desktop   # 启动 Electron 桌宠（W1：首次引导 → 摸头 / 按住说话 / 双击打字 / 右键菜单）
pnpm dev:server    # 本地代理 http://127.0.0.1:8787（全部 /api 路由；可加 LLM_PROVIDER=mock 无 key 运行）
pnpm dev:web       # Web 演示骨架 http://localhost:5173（W1 为设计系统演示页）
```

> 首次运行 Electron 需下载约 150MB 二进制。国内网络如很慢，可用镜像手动安装：
> `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ ELECTRON_CUSTOM_DIR=45.8.2 node node_modules/.pnpm/electron@45.8.2/node_modules/electron/install.js`

## 目录结构（按实现方案 §5 逐步落地）

```
apps/desktop/      Electron 桌面端（main 含 CoreRuntime 宿主 · preload · renderer：PetApp / 预研页）
apps/web-demo/     Web 演示版（W1 骨架 + 设计系统演示页；F13 完整演示壳在 W3）
apps/server/       轻量代理服务（Hono；本地 dev + 阿里云函数计算 FC 打包）
packages/shared/   跨端类型、Zod Schema、IPC / Effect / 埋点契约、constants.ts（PRD 数字唯一落点）
packages/content/  内容包（纯数据）：lines/ 台词库 · prompts/ Prompt · rules/ 禁忌词/危机词/热线/动作映射/枚举/主动/前台/过滤规则
packages/core/     平台无关核心（零平台依赖）：ports / utils / settings / flags / stateMachine(petMachine) / onboarding / telemetry / runtime
packages/ui/       React 共享视图层（零 Electron / core 依赖）：PetSprite 8 表情 · 气泡 · 按钮 · Toast · 举牌 · 菜单 · 输入面板 · 引导 · PetApp · DesignDemo · 字体子集
scripts/           check-content / check-bundle-size / check-secrets / spike 预研脚本
tests/             E2E 与 fixtures（W3 起接入 Playwright）
docs/              PRD、实现方案、W1 预研记录、进展与交接
```

## 常用命令

| 命令 | 说明 |
|---|---|
| `pnpm dev:desktop` | 启动桌面端（正式桌宠；`GULU_S1_SELFTEST=1` / `GULU_S2_SPIKE=1` 为预研回归页） |
| `pnpm dev:web` | 启动 Web 演示骨架（http://localhost:5173） |
| `pnpm dev:server` | 启动本地代理服务（http://127.0.0.1:8787） |
| `pnpm build` | 构建 desktop + web-demo + server（server 产出 FC zip） |
| `pnpm test` | Vitest 单元测试（core / ui / shared / desktop / server / scripts） |
| `pnpm typecheck` / `pnpm lint` / `pnpm format:check` | 类型 / ESLint / Prettier 检查（CI 必跑） |
| `pnpm check:content` | 内容校验（Schema、8 类兜底 ≥3、字数三档、禁忌词、动作映射、枚举覆盖、热线字段、Prompt 版本、规则数值一致性） |
| `pnpm check:bundle-size` | 构建产物体积预算（桌面端 out ≤10MB、Web dist ≤5MB、服务端 dist ≤5MB；NSIS ≤150MB 在 W3 打包后） |
| `pnpm check:secrets` | 密钥泄露检查（跟踪文件 + 构建产物，`sk-…` / 非空 key 赋值 / `.env` 跟踪） |
| `pnpm spike:s2:asr-server` / `pnpm spike:s3:llm|tts|asr` | 技术预研脚本（见 `scripts/spike/*/README.md`） |

## 桌面端调试环境变量

| 变量 | 说明 |
|---|---|
| `GULU_USER_DATA` | 覆盖数据目录（默认 `%APPDATA%\gulu`，W1 使用 `data/settings.json`、`runtime-state.json`、`window-state.json` 与 `events/events-YYYY-MM.jsonl`） |
| `GULU_W1_SELFTEST=1` | 运行 W1 桌面自检（配空 `GULU_USER_DATA`；可选 `GULU_SPIKE_SCREENSHOT=<png>` 截图）后退出 |
| `GULU_UI_DEMO=1` | 打开设计系统演示页（配 `GULU_SPIKE_SCREENSHOT=<png>` 分段截图后退出） |
| `GULU_FF_RECT_FALLBACK=1` | 透明窗降级为不透明矩形小窗（`FF_RECT_FALLBACK`） |
| `GULU_API_BASE` | 本地代理地址（默认 `http://localhost:8787`，W2 起使用） |
| `GULU_S1_SELFTEST=1` / `GULU_S2_SPIKE=1` / `GULU_S2_SELFTEST=1` / `GULU_S4_PROBE=1` | 技术预研回归入口（见 `docs/w1-技术预研-*.md`） |

## 文档

- 产品口径：[docs/gulu_PRD-v0.1.md](docs/gulu_PRD-v0.1.md)（唯一产品口径）
- 技术方案：[docs/gulu_实现方案-v0.1.md](docs/gulu_实现方案-v0.1.md)（v0.1.8，含 §7.2.1 W1 实施记录）
- 进展与交接：[docs/w2-进展与交接.md](docs/w2-进展与交接.md)（当前阶段）· [docs/w1-进展与交接.md](docs/w1-进展与交接.md)（W1 记录）
- 预研记录：[S1 验证清单](docs/w1-技术预研-S1-验证清单.md) · [S2 录音与声学](docs/w1-技术预研-S2-录音与声学记录.md) · [S3 供应商实测表](docs/w1-技术预研-S3-供应商实测表.md) · [S4 桌面感知](docs/w1-技术预研-S4-桌面感知记录.md) · [S5 部署与访问](docs/w1-技术预研-S5-部署与访问记录.md)
