# S3 模型链路实测脚本（W1 预研用）

对应实现方案 §7.1 S3：测 LLM JSON 合规率与时延、ASR 准确度/时延、TTS 音色试听/时延，
产出 [docs/w1-技术预研-S3-供应商实测表.md](../../../docs/w1-技术预研-S3-供应商实测表.md)。
本目录只是预研工具，正式实现在 `apps/server`（W2）。

## 准备凭据

```bash
cp .env.example apps/server/.env   # 填入 DASHSCOPE_API_KEY（可选 DEEPSEEK_API_KEY 等）
```

`apps/server/.env` 已被 `.gitignore` 排除；key 不要发到聊天里、不要提交。

## 1) LLM：JSON 合规率 + 时延

```bash
pnpm spike:s3:llm --providers=mock                               # 离线自检脚本本身
pnpm spike:s3:llm --providers=dashscope --models=qwen-plus,qwen-turbo --repeat=2
pnpm spike:s3:llm --providers=dashscope,deepseek --repeat=2    # 可选：加 deepseek 对比
```

- 固定测试集 `cases.ts`（12 条：6 情绪 + 含混 + 危机 + 事实 + 收尾 + 带记忆 + 拒绝），每条跑 `repeat` 次。
- 提示词草稿在 `prompt.ts`；输出契约校验在 `schema.ts`（PRD §7.4）+ `rules.ts`（禁忌词最小子集）。
- 统计：JSON 直接可解析 / 围栏 / 提取 / 修复 / 失败、Schema 通过、约束违规、p50/p95/max、超时/错误、期望命中。
- 报告输出到 `scripts/spike/s3/.out/llm-report-*.md`（已 gitignore），把数字抄进《供应商实测表》。

## 2) TTS：试听 + 时延

```bash
pnpm spike:s3:tts --model=cosyvoice-v3-flash        # 默认候选：longwan_v3 / longyingtao_v3 / longxiaochun_v3 / longanhuan_v3
pnpm spike:s3:tts --model=cosyvoice-v2              # 默认候选：longanrou / longyingtian / longyingtao / longwanjun
pnpm spike:s3:tts --voices=longwan_v3 --format=wav  # 自定义音色 / 格式
```

- 台词固定 4 句（≤60 字），rate=0.9；输出文件在 `scripts/spike/s3/.out/tts/`，逐个听，把“是否温柔软糯”的评语写进表。
- 非流式接口返回 `output.audio.url`，脚本会再下载保存。

### 音色设计（自定义音色）与 Qwen-TTS 萌系音色

```bash
pnpm spike:s3:tts-design --batch=1|2|3|4            # 用文字描述创建自定义音色（20–64s/个），预览 wav 存 .out/tts-design/
pnpm spike:s3:tts --model=cosyvoice-v3-flash --voices=<voice_id> --rate=0.8 --pitch=1.15 --tag=r08p115
pnpm spike:s3:tts-qwen --voices=Bella,Bunny,Nini     # Qwen-TTS qwen3-tts-flash 萌系音色
```

- 最终定稿音色：gulu10（`cosyvoice-v3-flash-vd-gulu10-be536148d48f4f58a5914927171d2141`），已写入 `.env.example` 的 `TTS_VOICE`。
- `voice_id` 与 `target_model` 及百炼账号绑定。

## 3) ASR：识别 + 时延

```bash
pnpm spike:s3:asr --files=scripts/spike/s3/.out/tts/cosyvoice-v3-flash__longwan_v3__1.mp3
pnpm spike:s3:asr                                    # 扫描 scripts/spike/s3/fixtures/ 下 wav/mp3/m4a/ogg/webm/flac
```

- 模型 `qwen3-asr-flash`（OpenAI 兼容 chat/completions + `input_audio` Data URI，支持本地 base64）。
- 约束：本地音频 ≤2MB（客户端上限）；`paraformer-v2` 录音文件识别是异步任务且需公网 URL，不适合客户端直传，仅记录为备选调研结论。
- 可用 TTS 生成的 mp3 先跑通；真实人声录音（16k 单声道 WAV）放 `fixtures/` 再测一次更准。

## 关键实现备注

- DashScope `response_format: json_object` 要求 messages 里出现 "JSON" 字样（`prompt.ts` 已含）。
- 超时用 `constants.ts`：LLM 上游 7.2s、ASR 上游 4.5s、TTS 上游 7.5s。
- 隐私：脚本只打印识别文本 / 模型输出（合成测试集，非真实用户数据）；不写任何凭据。
