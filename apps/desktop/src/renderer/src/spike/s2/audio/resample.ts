/** 降采样到 16kHz（S2 预研；AudioContext 不能直接给到 16k 时兜底） */

export const TARGET_SAMPLE_RATE = 16000

/**
 * 重采样到 16kHz：
 * - 同采样率直接拷贝；
 * - 降采样（输入率 / 16k ≥ 1.5）先做宽度 = ratio 的盒式均值低通（分数边界按重叠长度加权），
 *   避免直接抽点带来的混叠；
 * - 升采样或接近同采样率走线性插值。
 */
export function resampleTo16k(samples: Float32Array, inputRate: number): Float32Array {
  if (!Number.isFinite(inputRate) || inputRate <= 0) return new Float32Array(0)
  if (inputRate === TARGET_SAMPLE_RATE) return samples.slice()

  const ratio = inputRate / TARGET_SAMPLE_RATE
  const outLength = Math.floor(samples.length / ratio)
  const out = new Float32Array(outLength)

  if (ratio < 1.5) {
    for (let i = 0; i < outLength; i++) {
      const pos = i * ratio
      const i0 = Math.floor(pos)
      const frac = pos - i0
      const a = samples[i0] ?? 0
      const b = samples[i0 + 1] ?? a
      out[i] = a + (b - a) * frac
    }
    return out
  }

  const half = ratio / 2
  for (let i = 0; i < outLength; i++) {
    const center = (i + 0.5) * ratio - 0.5
    const startPos = center - half
    const endPos = center + half
    let sum = 0
    let weight = 0
    const first = Math.max(0, Math.floor(startPos))
    const last = Math.min(samples.length - 1, Math.ceil(endPos))
    for (let j = first; j <= last; j++) {
      const overlap = Math.min(endPos, j + 1) - Math.max(startPos, j)
      if (overlap <= 0) continue
      sum += (samples[j] ?? 0) * overlap
      weight += overlap
    }
    out[i] = weight > 0 ? sum / weight : 0
  }
  return out
}
