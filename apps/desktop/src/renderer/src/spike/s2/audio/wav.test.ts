import { describe, expect, it } from 'vitest'
import { WAV_HEADER_BYTES, encodeWavPcm16, floatToPcm16, parseWavHeader } from './wav'

describe('WAV 编码（16bit PCM）', () => {
  it('浮点采样转 PCM16 有符号整数并对称削波', () => {
    expect(floatToPcm16(0)).toBe(0)
    expect(floatToPcm16(0.5)).toBe(16384)
    expect(floatToPcm16(-0.5)).toBe(-16384)
    expect(floatToPcm16(1)).toBe(32767)
    expect(floatToPcm16(-1)).toBe(-32768)
    expect(floatToPcm16(2)).toBe(32767)
    expect(floatToPcm16(-2)).toBe(-32768)
  })

  it('16kHz 单声道 16bit 头字段正确且 data 长度一致', () => {
    const samples = new Float32Array([0, 0.5, -0.5, 1, -1])
    const wav = encodeWavPcm16(samples, 16000)
    expect(wav.byteLength).toBe(WAV_HEADER_BYTES + samples.length * 2)
    const header = parseWavHeader(wav)
    expect(header).toEqual({
      ok: true,
      audioFormat: 1,
      channels: 1,
      sampleRate: 16000,
      bitsPerSample: 16,
      dataBytes: samples.length * 2,
      totalBytes: wav.byteLength,
    })
  })

  it('采样按小端 Int16 写入 data 区', () => {
    const wav = encodeWavPcm16(new Float32Array([0.5, -0.5]), 16000)
    const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength)
    expect(view.getInt16(WAV_HEADER_BYTES, true)).toBe(16384)
    expect(view.getInt16(WAV_HEADER_BYTES + 2, true)).toBe(-16384)
    expect(view.getUint32(24, true)).toBe(16000)
    expect(view.getUint32(28, true)).toBe(32000) // byte rate = 16000 * 1 * 2
    expect(view.getUint16(32, true)).toBe(2) // block align
  })

  it('非 WAV 字节或截断数据返回 ok=false', () => {
    expect(parseWavHeader(new Uint8Array(10)).ok).toBe(false)
    const wav = encodeWavPcm16(new Float32Array(10), 16000)
    const corrupted = new Uint8Array(wav)
    corrupted[0] = 0x00
    expect(parseWavHeader(corrupted).ok).toBe(false)
  })
})
