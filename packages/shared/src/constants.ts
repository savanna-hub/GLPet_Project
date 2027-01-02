/**
 * 「咕噜」全局常量 —— PRD 数字的唯一落点（实现方案 §3.13）。
 * 规则：阈值 / 时限 / 字数 / 额度一律集中在此并标注条款来源；
 * 业务代码与组件禁止散落魔法数；测试直接断言这些常量。
 */

// ---------------------------------------------------------------------------
// 窗口与布局（PRD §4.2 / §4.4 / F1 / F7）
// ---------------------------------------------------------------------------

export const PET_WINDOW_WIDTH = 360
export const PET_WINDOW_HEIGHT = 420
/** 默认位于主屏工作区右下角，距右/下边缘 24px（PRD §4.2） */
export const PET_WINDOW_EDGE_MARGIN = 24

/** 三种尺寸：小 100px / 中 140px（默认）/ 大 180px（PRD F1） */
export const PET_SIZE_SMALL = 100
export const PET_SIZE_MEDIUM = 140
export const PET_SIZE_LARGE = 180
export const PET_SIZES = [PET_SIZE_SMALL, PET_SIZE_MEDIUM, PET_SIZE_LARGE] as const
export const PET_SIZE_DEFAULT = PET_SIZE_MEDIUM

/** 陪看缩至 110px 停靠右下（PRD §4.2 / F7） */
export const PET_SIZE_WATCHING = 110

export const BUBBLE_MAX_WIDTH = 260
/** 陪看气泡缩至宽 200px（PRD §4.4） */
export const BUBBLE_MAX_WIDTH_WATCHING = 200

/** 举牌约 160×60px（PRD §4.2 / §4.4） */
export const SIGN_BOARD_WIDTH = 160
export const SIGN_BOARD_HEIGHT = 60

/** 设置窗口约 720×560px，最小 640×480（PRD §4.2） */
export const SETTINGS_WINDOW_WIDTH = 720
export const SETTINGS_WINDOW_HEIGHT = 560
export const SETTINGS_WINDOW_MIN_WIDTH = 640
export const SETTINGS_WINDOW_MIN_HEIGHT = 480

// ---------------------------------------------------------------------------
// 手势判定（PRD F1）
// ---------------------------------------------------------------------------

/** 单击：按下到松开 < 0.4s 且位移 < 8px */
export const GESTURE_CLICK_MAX_MS = 400
/** 位移 < 8px 视为原地；> 8px 进入拖动 */
export const GESTURE_MOVE_THRESHOLD_PX = 8
/** 长按 ≥ 0.4s 进入倾听 */
export const GESTURE_LONG_PRESS_MS = 400
/** 双击判定间隔（实现约定，非 PRD 数字） */
export const GESTURE_DOUBLE_CLICK_MS = 350

// ---------------------------------------------------------------------------
// 录音（PRD F2.1 / 实现方案 §4.4）
// ---------------------------------------------------------------------------

/** < 0.8s 判误触，不调用 AI */
export const RECORDING_MIN_MS = 800
/** 最长 30s 自动结束 */
export const RECORDING_MAX_MS = 30000

// ---------------------------------------------------------------------------
// 气泡与举牌（PRD §4.4 / §7.4 / F1 / F6）
// ---------------------------------------------------------------------------

/** 情绪回应 ≤20 字/条（含标点，按字素计） */
export const BUBBLE_MAX_CHARS_EMOTION_REPLY = 20
/** 引导 / 分享 / 小报 ≤30 字/条 */
export const BUBBLE_MAX_CHARS_GUIDE = 30
/** 单次 1–2 条、总长 ≤40 字 */
export const BUBBLE_TOTAL_MAX_CHARS = 40
export const BUBBLE_MAX_COUNT = 2

/** 停留时长 = 4s + 0.15s/字，上限 10s */
export const BUBBLE_DWELL_BASE_MS = 4000
export const BUBBLE_DWELL_PER_CHAR_MS = 150
export const BUBBLE_DWELL_MAX_MS = 10000
/** 出现 180ms 上浮淡入（PRD §4.4） */
export const BUBBLE_ENTER_MS = 180

/** 举牌文案 ≤20 字（含标点） */
export const SIGN_BOARD_MAX_CHARS = 20
/** 默认被忽略 8s 后放下并收回 */
export const SIGN_BOARD_DEFAULT_MS = 8000
/** 深夜刷视频举牌：数字 1…10 每 2s 原地更新，共约 20s（PRD F6） */
export const LATE_NIGHT_COUNT_MIN = 1
export const LATE_NIGHT_COUNT_MAX = 10
export const LATE_NIGHT_COUNT_INTERVAL_MS = 2000

// ---------------------------------------------------------------------------
// 超时分层：客户端 deadline > 服务端总预算 > 上游超时（实现方案 §4.4）
// ---------------------------------------------------------------------------

export const ASR_CLIENT_TIMEOUT_MS = 6000
export const ASR_SERVER_BUDGET_MS = 5500
export const ASR_UPSTREAM_TIMEOUT_MS = 4500

/** 4 + 7.8 + 0.2 = 12.0s，保证“最坏 ≤12s”（PRD §7.5） */
export const CHAT_CLIENT_DEADLINE_MS = 7800
export const CHAT_SERVER_BUDGET_MS = 7700
export const CHAT_UPSTREAM_TIMEOUT_MS = 7200
/** 客户端到点本地兜底 ≤200ms */
export const CHAT_LOCAL_FALLBACK_BUDGET_MS = 200

export const TTS_CLIENT_TIMEOUT_MS = 8000
export const TTS_SERVER_BUDGET_MS = 7800
export const TTS_UPSTREAM_TIMEOUT_MS = 7500
/** 连续失败 2 次本次会话静音 */
export const TTS_CONSECUTIVE_FAILURE_MUTE = 2

export const WEATHER_CLIENT_DEADLINE_MS = 5000
/** 首气泡只等 1.5s；1.5–5s 到达并入第二气泡，超时省略 */
export const WEATHER_FIRST_BUBBLE_MS = 1500
export const WEATHER_SERVER_TIMEOUT_MS = 1200
export const WEATHER_UPSTREAM_TIMEOUT_MS = 1000

export const BRIEFING_CLIENT_DEADLINE_MS = 5000
export const BRIEFING_SERVER_BUDGET_MS = 4000
export const BRIEFING_UPSTREAM_TIMEOUT_MS = 3000
/** 开机小报模型润色：取剩余预算且 ≤2.5s，超时即模板 */
export const BRIEFING_POLISH_MAX_MS = 2500

// ---------------------------------------------------------------------------
// 服务端输入上限（实现方案 §3.11 / §4.1）
// ---------------------------------------------------------------------------

export const CHAT_INPUT_MAX_CHARS = 2000
export const ASR_MAX_AUDIO_BYTES = 2 * 1024 * 1024
export const TTS_TEXT_MAX_CHARS = 60
export const WEATHER_CITY_MAX_CHARS = 20

// ---------------------------------------------------------------------------
// 对话与状态（PRD §4.6 / §7.5 / F2 / F3）
// ---------------------------------------------------------------------------

/** 保留最近 5 轮上下文 */
export const DIALOGUE_CONTEXT_MAX_TURNS = 5
/** 连续倾诉最多 2 次追问邀请 */
export const INVITE_MAX_FOLLOWUPS = 2
/** 思考态 1.2s 后追加「嗯…」小动画（实现方案 §7.3） */
export const THINKING_HUM_DELAY_MS = 1200
/** 待机 15 分钟无互动进入打盹（PRD §4.6） */
export const DOZE_IDLE_MS = 15 * 60 * 1000

/** 呼吸共练：4s 吸 6s 呼 × 3 轮（PRD F8） */
export const BREATHING_INHALE_MS = 4000
export const BREATHING_EXHALE_MS = 6000
export const BREATHING_ROUNDS = 3

// ---------------------------------------------------------------------------
// 咕噜本体与互动（PRD §4.4 / §4.6 / F1 / F12）
// ---------------------------------------------------------------------------

/** 启动探头伸懒腰 1.5 秒后进入待机或引导（PRD §4.6 状态机「启动」） */
export const STARTUP_INTRO_MS = 1500
/** 被摸（petted）1.5 秒后回待机（PRD §4.6） */
export const PETTED_DURATION_MS = 1500
/** 小委屈（ignored）垂下耳朵 2 秒后自己蹲到一边待机（PRD §4.6） */
export const IGNORED_DURATION_MS = 2000
/** 单击被摸时 30% 概率冒一句（PRD F1 手势定义） */
export const PETTING_SPEECH_PROBABILITY = 0.3
/** 眨眼：每 3–6 秒随机一次，每次 120ms（PRD §4.4 组件规范） */
export const BLINK_MIN_INTERVAL_MS = 3000
export const BLINK_MAX_INTERVAL_MS = 6000
export const BLINK_DURATION_MS = 120
/** 待机小动作：每 20–40 秒按权重做一次（PRD §4.6 / 实现方案 §3.4） */
export const IDLE_ACTION_MIN_INTERVAL_MS = 20000
export const IDLE_ACTION_MAX_INTERVAL_MS = 40000
/** 一次性动作（挥手/跳/转圈/歪头等）视觉持续时长（实现约定） */
export const PET_ONESHOT_ACTION_MS = 900
/** 落地 Q 弹压缩动画时长（实现约定） */
export const PET_LANDING_BOUNCE_MS = 320
/** 倾听取消手势：拖出 80px 或右键（PRD §4.4 倾听浮层） */
export const LISTENING_CANCEL_DISTANCE_PX = 80
/** 打字输入面板：宽 240px、1–3 行自适应（PRD §4.4） */
export const INPUT_PANEL_WIDTH = 240
export const INPUT_PANEL_MAX_LINES = 3
/** 气泡逐字显示步进（实现约定，落在「气泡渲染 ≤100ms」与「逐字 ≤100ms」预算内） */
export const BUBBLE_TYPING_STEP_MS = 40
/** Toast 位于咕噜上方，宽 ≤240px，3 秒自动消失（PRD §4.4） */
export const TOAST_MAX_WIDTH = 240
export const TOAST_DURATION_MS = 3000
/** 专属称呼最多 8 个字（PRD F11「它怎么叫你」） */
export const NICKNAME_MAX_CHARS = 8
/** 首次引导：3 步主引导 + 1 步可选（PRD F12） */
export const ONBOARDING_MAIN_STEPS = 3
export const ONBOARDING_TOTAL_STEPS = 4

// ---------------------------------------------------------------------------
// 主动引擎（PRD F4 / F5 / F6 / F9 / F7 / 实现方案 §3.5）
// ---------------------------------------------------------------------------

/** 勿扰时段默认 23:30–08:00（PRD F11 / F4） */
export const DND_DEFAULT_START = '23:30'
export const DND_DEFAULT_END = '08:00'
/** 安静 1 小时（PRD F4；优先级最高，压制全部主动） */
export const QUIET_HOURS_MS = 60 * 60 * 1000
/** 用户在场判定：系统空闲 < 120 秒（实现方案 §3.9） */
export const USER_ACTIVE_IDLE_MAX_SEC = 120
/** 未闭环回访：due = max(created+12h, 次日 10:00)，expires = created+36h，仅 10:00–21:00（PRD F3 / 实现方案 §3.5） */
export const FOLLOW_UP_DELAY_HOURS = 12
export const FOLLOW_UP_EXPIRE_HOURS = 36
export const FOLLOW_UP_EARLIEST_HOUR = 10
export const FOLLOW_UP_LATEST_HOUR = 21
/** 开机小报与回访撞车：先小报，回访顺延 60 分钟（实现方案 §3.5） */
export const FOLLOW_UP_DELAY_AFTER_BRIEFING_MS = 60 * 60 * 1000
/** 深夜刷视频：23:00–02:00 窗口内评估；连续视频 ≥40 分钟；切换容忍 ≤3 分钟；每晚 ≤2 次且间隔 ≥90 分钟（PRD F6 / 实现方案 §3.5） */
export const LATE_NIGHT_START_HOUR = 23
export const LATE_NIGHT_END_HOUR = 2
export const LATE_NIGHT_VIDEO_CONTINUOUS_MS = 40 * 60 * 1000
export const FOREGROUND_SWITCH_TOLERANCE_MS = 3 * 60 * 1000
export const LATE_NIGHT_MAX_PER_NIGHT = 2
export const LATE_NIGHT_MIN_INTERVAL_MS = 90 * 60 * 1000
/** 睡前仪式：默认 23:30；贪睡 10 分钟仅一次；到点不在则 30 分钟内首次活跃补发（PRD F9 / 实现方案 §3.5） */
export const BEDTIME_DEFAULT_TIME = '23:30'
export const BEDTIME_SNOOZE_MS = 10 * 60 * 1000
export const BEDTIME_CATCH_UP_WINDOW_MS = 30 * 60 * 1000
/** 主动节奏额度：少 2 次/120 分钟；标准 4 次/60 分钟；多 6 次/45 分钟（只统计可选主动，实现方案 §3.5） */
export const PROACTIVE_RHYTHM_QUOTA = {
  low: { dailyOptionalMax: 2, minIntervalMs: 120 * 60 * 1000 },
  standard: { dailyOptionalMax: 4, minIntervalMs: 60 * 60 * 1000 },
  high: { dailyOptionalMax: 6, minIntervalMs: 45 * 60 * 1000 },
} as const
/** 连续 2 次忽略自动降一档节奏（PRD F4） */
export const PROACTIVE_IGNORE_DOWNGRADE_COUNT = 2
/** 久坐（P1）：工作学习连续 60 分钟，每日 ≤2 次、间隔 ≥90 分钟（实现方案 §3.5） */
export const SEDENTARY_CONTINUOUS_MS = 60 * 60 * 1000
export const SEDENTARY_DAILY_MAX = 2
export const SEDENTARY_MIN_INTERVAL_MS = 90 * 60 * 1000

// ---------------------------------------------------------------------------
// 夜览 / 陪看 / B 站（PRD F10 / F7 / F5 / 实现方案 §3.12）
// ---------------------------------------------------------------------------

/** 夜览自动切换时段 22:30–06:30（PRD F10） */
export const NIGHT_VIEW_START = '22:30'
export const NIGHT_VIEW_END = '06:30'
/** 陪看 B 站：开场 30s 静默；之后 ≥60s 间隔最多 3 条；离开视频页连续 2 分钟或满 90 分钟自动退出（PRD F7） */
export const WATCH_OPENING_SILENCE_MS = 30 * 1000
export const WATCH_COMMENT_INTERVAL_MS = 60 * 1000
export const WATCH_MAX_COMMENTS = 3
export const WATCH_LEAVE_GRACE_MS = 2 * 60 * 1000
export const WATCH_MAX_DURATION_MS = 90 * 60 * 1000
/** shown_videos 7 天内不重复展示（PRD F5 / 实现方案 §3.10） */
export const SHOWN_VIDEOS_RETENTION_DAYS = 7
/** B 站热门服务端 / CDN 缓存 15 分钟（实现方案 §4.2 / .env.example） */
export const BILIBILI_CACHE_TTL_MS = 900000

// ---------------------------------------------------------------------------
// 数据存储（实现方案 §3.10 / §3.11）
// ---------------------------------------------------------------------------

/** 每个 data/*.json 顶层 schemaVersion（W1 初版 = 1） */
export const STORAGE_SCHEMA_VERSION = 1
/** 事件文件按月轮转 events/events-YYYY-MM.jsonl */
export const EVENTS_FILE_PREFIX = 'events-'
/** 日志保留 7 天 / 单文件 ≤5MB（实现方案 §3.10） */
export const LOG_RETENTION_DAYS = 7
export const LOG_MAX_FILE_BYTES = 5 * 1024 * 1024
/** 原子写遇到 EPERM/EBUSY 时重试 3 次、间隔 50ms（实现方案 §3.10） */
export const ATOMIC_WRITE_RETRIES = 3
export const ATOMIC_WRITE_RETRY_DELAY_MS = 50

/** 首次引导可选步骤（称呼/城市）无操作时自动结束引导，避免阻塞（PRD F12「不点按钮自然消失」） */
export const ONBOARDING_OPTIONAL_AUTO_DONE_MS = 30000

// ---------------------------------------------------------------------------
// 服务端限流与缓存（实现方案 §4.1 / §4.2 / §3.11）
// ---------------------------------------------------------------------------

/** 分路由限流（次/分/IP；实现方案 §4.1） */
export const RATE_LIMIT_PER_MIN = {
  chat: 30,
  asr: 15,
  tts: 40,
  ttsPreset: 60,
  weather: 30,
  briefing: 10,
} as const
export const RATE_LIMIT_WINDOW_MS = 60 * 1000
/** 天气按城市做服务端缓存 10 分钟（实现方案 §4.2） */
export const WEATHER_CACHE_TTL_MS = 10 * 60 * 1000
/** /api/briefing CDN 缓存 15 分钟（s-maxage=900） */
export const BRIEFING_CDN_SMAXAGE_SEC = 900
/** 预设 TTS 带 v 时的 CDN 缓存 30 天（s-maxage=2592000, immutable） */
export const TTS_PRESET_CDN_SMAXAGE_SEC = 2592000
export const TTS_PRESET_MEMORY_CACHE_MAX = 64
/** JSON 请求体大小上限（chat 输入另行截断到 CHAT_INPUT_MAX_CHARS） */
export const JSON_BODY_MAX_BYTES = 32 * 1024
