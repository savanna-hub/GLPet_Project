# 咕噜（Gulu）

住在 Windows 桌面上的 AI 情绪陪伴桌宠（面试作品，MVP 4 周 W1–W4）。
权威文档见 `docs/`：[PRD v0.1.9](docs/gulu_PRD-v0.1.md)（内容冻结）与 [实现方案 v0.1.7](docs/gulu_实现方案-v0.1.md)。

## 当前状态

W1 Day 1–2 技术预研进行中：已搭好 monorepo 工程骨架 + **S1 透明窗与点击穿透**最小验证（`apps/desktop`，含占位宠物 / 气泡按钮 / 举牌 / 右键菜单）。
S2–S5 预研、完整工程骨架与 F1 等按实现方案 §7.1 / §7.2 推进。

## 环境要求

- Node.js ≥ 22.12（推荐 22 LTS，见 `.nvmrc`）
- pnpm 12（`packageManager` 已锁定 `pnpm@12.30.1`）
- Windows 10 1909+ / Windows 11（桌面端）

## 快速开始

```bash
pnpm install
pnpm dev:desktop   # 启动 Electron 透明窗 S1 自检 demo
```

> 首次运行 Electron 需下载约 150MB 二进制。国内网络如很慢，可用镜像手动安装：
> `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ ELECTRON_CUSTOM_DIR=45.8.2 node node_modules/.pnpm/electron@45.8.2/node_modules/electron/install.js`

## 目录结构（按实现方案 §5 逐步落地）

```
apps/desktop/      Electron 桌面端（src/main · src/preload · src/renderer）
packages/shared/   跨端类型、IPC 契约（Zod Schema）、constants.ts（PRD 数字唯一落点）
packages/ui/       共享 UI 视图（当前仅 PRD §4.5 Design Tokens：theme/tokens.css）
docs/              PRD 与实现方案
scripts/ tests/    预留（check-content / E2E）
```

## 常用命令

| 命令 | 说明 |
|---|---|
| `pnpm dev:desktop` | 启动桌面端（electron-vite dev） |
| `pnpm build` | 构建全部 workspace（当前仅 desktop） |
| `pnpm typecheck` | 全仓库类型检查 |
| `pnpm lint` / `pnpm format:check` | ESLint / Prettier 检查 |
| `pnpm format` | Prettier 自动格式化 |
| `pnpm test` | Vitest 单元测试 |
| `pnpm spike:s3:llm` / `spike:s3:tts` / `spike:s3:asr` | S3 模型链路实测脚本（LLM/TTS/ASR/音色设计，需百炼 key；见 scripts/spike/s3/README.md） |

## 桌面端调试环境变量（S1 预研阶段）

| 变量 | 说明 |
|---|---|
| `GULU_USER_DATA` | 覆盖数据目录（默认 `%APPDATA%\gulu`） |
| `GULU_FF_RECT_FALLBACK=1` | 透明窗降级为不透明矩形小窗（`FF_RECT_FALLBACK`） |
| `GULU_PET_FOCUSABLE=1` | 对比测试：窗口可聚焦（默认 `focusable: false`，不抢焦点） |
| `GULU_S1_SELFTEST=1` | 启动后自动跑 S1 链路自检并退出（输出 `[gulu][selftest]` 日志） |
| `GULU_S4_PROBE=1` | 运行 S4 桌面感知探针（不创建桌宠窗口；`GULU_S4_SECONDS` 设时长，默认 60s） |

## S1 验证

见 [docs/w1-技术预研-S1-验证清单.md](docs/w1-技术预研-S1-验证清单.md)。
