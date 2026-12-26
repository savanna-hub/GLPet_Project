/** 16-bit PCM WAV 编解码（S2 预研；正式版迁入 packages/ui/src/audio） */

export const WAV_HEADER_BYTES = 44
export const WAV_BITS_PER_SAMPLE = 16
export const WAV_CHANNELS = 1

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i))
  }
}

/** 浮点采样（-1..1）→ 16bit 有符号整数；负半轴 ×32768、正半轴 ×32767 保证对称 */
export function floatToPcm16(sample: number): number {
  const clamped = Math.max(-1, Math.min(1, sample))
  return clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff)
}

/** 编码为 16kHz 单声道 16bit PCM WAV（标准 44 字节头） */
export function encodeWavPcm16(samples: Float32Array, sampleRate: number): Uint8Array {
  const bytesPerSample = WAV_BITS_PER_SAMPLE / 8
  const dataSize = samples.length * bytesPerSample
  const buffer = new ArrayBuffer(WAV_HEADER_BYTES + dataSize)
  const view = new DataView(buffer)

  writeAscii(view, 0, 'RIFF')
  view.setUint32(4, 36 + dataSize, true)
  writeAscii(view, 8, 'WAVE')
  writeAscii(view, 12, 'fmt ')
  view.setUint32(16, 16, true) // fmt chunk 大小
  view.setUint16(20, 1, true) // PCM
  view.setUint16(22, WAV_CHANNELS, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * WAV_CHANNELS * bytesPerSample, true) // byte rate
  view.setUint16(32, WAV_CHANNELS * bytesPerSample, true) // block align
  view.setUint16(34, WAV_BITS_PER_SAMPLE, true)
  writeAscii(view, 36, 'data')
  view.setUint32(40, dataSize, true)

  for (let i = 0; i < samples.length; i++) {
    view.setInt16(WAV_HEADER_BYTES + i * bytesPerSample, floatToPcm16(samples[i] ?? 0), true)
  }
  return new Uint8Array(buffer)
}

export interface WavHeaderInfo {
  ok: boolean
  audioFormat: number
  channels: number
  sampleRate: number
  bitsPerSample: number
  dataBytes: number
  totalBytes: number
}

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  let text = ''
  for (let i = 0; i < length; i++) text += String.fromCharCode(bytes[offset + i] ?? 0)
  return text
}

/** 解析标准 44 字节 WAV 头（自检 / 单测用） */
export function parseWavHeader(bytes: Uint8Array): WavHeaderInfo {
  const base: WavHeaderInfo = {
    ok: false,
    audioFormat: 0,
    channels: 0,
    sampleRate: 0,
    bitsPerSample: 0,
    dataBytes: 0,
    totalBytes: bytes.byteLength,
  }
  if (bytes.byteLength < WAV_HEADER_BYTES) return base
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (readAscii(bytes, 0, 4) !== 'RIFF' || readAscii(bytes, 8, 4) !== 'WAVE') return base
  if (readAscii(bytes, 12, 4) !== 'fmt ' || readAscii(bytes, 36, 4) !== 'data') return base
  const dataBytes = view.getUint32(40, true)
  return {
    ok: dataBytes === bytes.byteLength - WAV_HEADER_BYTES,
    audioFormat: view.getUint16(20, true),
    channels: view.getUint16(22, true),
    sampleRate: view.getUint32(24, true),
    bitsPerSample: view.getUint16(34, true),
    dataBytes,
    totalBytes: bytes.byteLength,
  }
}
