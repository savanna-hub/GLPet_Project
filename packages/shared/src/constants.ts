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
