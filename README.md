# 咕噜（Gulu）

住在 Windows 桌面上的 AI 情绪陪伴桌宠（面试作品，MVP 4 周 W1–W4）。
权威文档见 `docs/`：[PRD v0.1.9](docs/gulu_PRD-v0.1.md)（内容冻结）与 [实现方案 v0.1.7](docs/gulu_实现方案-v0.1.md)。

## 当前状态

W1 Day 1–2 技术预研完成：**S1 透明窗与点击穿透**（Go）、**S2 录音与声学**（Go：真人实测 6/6，10s+ 语音识别 951–1438ms）、**S3 模型链路**（完成）、**S4 桌面感知**（Go）、**S5 部署与访问**（Go：阿里云函数计算 FC，国内访问 hello 约 77–95ms）全部完成。
下一步：W1 Day 3–5（完整工程骨架、F1 等，按实现方案 §7.2 推进）。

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
apps/server/       轻量代理服务（Hono；本地 node 开发 + 阿里云函数计算 FC 打包）
packages/shared/   跨端类型、IPC 契约（Zod Schema）、constants.ts（PRD 数字唯一落点）
packages/ui/       共享 UI 视图（当前仅 PRD §4.5 Design Tokens：theme/tokens.css）
docs/              PRD 与实现方案
scripts/ tests/    预留（check-content / E2E）
```

## 常用命令

| 命令 | 说明 |
|---|---|
| `pnpm dev:desktop` | 启动桌面端（electron-vite dev） |
| `pnpm dev:server` | 启动本地代理服务（http://127.0.0.1:8787，最小 hello + /api/health） |
| `pnpm build` | 构建全部 workspace（desktop + server；`pnpm --filter @gulu/server build` 生成 FC 上传包 `apps/server/dist/gulu-server-fc.zip`） |
| `pnpm typecheck` | 全仓库类型检查 |
| `pnpm lint` / `pnpm format:check` | ESLint / Prettier 检查 |
| `pnpm format` | Prettier 自动格式化 |
| `pnpm test` | Vitest 单元测试 |
| `pnpm spike:s3:llm` / `spike:s3:tts` / `spike:s3:asr` | S3 模型链路实测脚本（LLM/TTS/ASR/音色设计，需百炼 key；见 scripts/spike/s3/README.md） |
| `pnpm spike:s2:asr-server` | S2 本地迷你 `/api/asr` 开发服务器（`--mock` 可离线；见 scripts/spike/s2/README.md） |

## 桌面端调试环境变量（预研阶段）

| 变量 | 说明 |
|---|---|
| `GULU_USER_DATA` | 覆盖数据目录（默认 `%APPDATA%\gulu`） |
| `GULU_FF_RECT_FALLBACK=1` | 透明窗降级为不透明矩形小窗（`FF_RECT_FALLBACK`） |
| `GULU_PET_FOCUSABLE=1` | 对比测试：窗口可聚焦（默认 `focusable: false`，不抢焦点） |
| `GULU_S1_SELFTEST=1` | 启动后自动跑 S1 链路自检并退出（输出 `[gulu][selftest]` 日志） |
| `GULU_S4_PROBE=1` | 运行 S4 桌面感知探针（不创建桌宠窗口；`GULU_S4_SECONDS` 设时长，默认 60s） |
| `GULU_S2_SPIKE=1` | 启动 S2 录音与声学预研页（真实麦克风；需同时运行 `pnpm spike:s2:asr-server` 才能测上传时延） |
| `GULU_S2_SELFTEST=1` | S2 自动自检（合成音源，不依赖麦克风）；加 `GULU_S2_SELFTEST_ASR=1` 测上传闭环（需 mock 开发服务器） |
| `GULU_S2_FORCE_ERROR=denied\|busy\|nodevice` | 模拟麦克风错误分支（无权限 / 占用 / 无设备） |
| `GULU_S2_SAVE_DIR` | S2「保存样本」落盘目录（默认仓库根 `.out/s2`，仅开发态手动触发） |
| `GULU_API_BASE` | 本地代理地址（默认 `http://localhost:8787`） |

## 预研记录

- [S1 透明窗与点击穿透验证清单](docs/w1-技术预研-S1-验证清单.md)
- [S2 录音与声学记录](docs/w1-技术预研-S2-录音与声学记录.md)
- [S3 供应商实测表](docs/w1-技术预研-S3-供应商实测表.md)
- [S4 桌面感知记录](docs/w1-技术预研-S4-桌面感知记录.md)
- [S5 部署与访问记录](docs/w1-技术预研-S5-部署与访问记录.md)
