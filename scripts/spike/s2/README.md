# S2 录音与声学 · 预研脚本

## 本地 ASR 开发服务器（迷你版 `/api/asr`）

正式代理（`apps/server`）在 W2 才建；S2 预研先用这个本地服务模拟 `/api/asr` 契约，让桌面端走通
「录音 → 主进程上传 → ASR → 返回」的测速链路，同时避免 API key 进入客户端。

```bash
# 真实识别（读取 apps/server/.env 的 DASHSCOPE_API_KEY）
pnpm spike:s2:asr-server

# 离线 mock（不调 DashScope，返回固定文本 + 80ms 延迟，供自检/联调）
pnpm spike:s2:asr-server --mock

# 可选端口：--port=8787（默认 8787，与实现方案本地代理端口一致）
```

- `GET /api/health` → `{ ok, mode, model }`
- `POST /api/asr`：`multipart/form-data`
  - `audio`：WAV（16k 单声道推荐，≤2MB）
  - `language`：`zh`
  - `duration_ms`：录音时长
  - 200 → `{ text, confidence: null, words: null, latency_ms }`（qwen3-asr-flash 不返回置信度/词级时间戳）
  - 错误体统一 `{ error: { code, message, requestId } }`：`400 BAD_REQUEST` / `413 PAYLOAD_TOO_LARGE` /
    `415 UNSUPPORTED_MEDIA` / `502 UPSTREAM_ERROR` / `504 UPSTREAM_TIMEOUT`
- 所有响应带 `X-Request-Id`，上游超时 4.5s（`ASR_UPSTREAM_TIMEOUT_MS`）。
- 日志只打印 `requestId / 方法 / 路由 / 状态 / 耗时 / 字节数`，**不记录音频与转写文本**。
- CORS 开发态放开 `*`；正式代理按 `ALLOWED_ORIGINS` 白名单。

## 配合桌面端 S2 预研页

```bash
# 仓库根：先起本地 ASR 服务（保持不关）
pnpm spike:s2:asr-server

# 另一个终端：S2 录音预研页（真实麦克风）
GULU_S2_SPIKE=1 pnpm dev:desktop
```

详见 `docs/w1-技术预研-S2-录音与声学记录.md`。
