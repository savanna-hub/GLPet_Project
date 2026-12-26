/**
 * 咕噜录音 AudioWorkletProcessor（S2 预研）。
 * 在音频线程把输入（单声道 Float32 PCM）按 chunkSize 打包发回主线程；不落盘、不联网。
 * 由 recorder.ts 经 Vite `?worker&url` 加载（实现方案 §5：worklets/pcm-processor.ts）。
 */

// AudioWorkletGlobalScope 类型不在 lib.dom 中，这里做最小声明（本文件被单独打包为 worklet 脚本）。
declare class AudioWorkletProcessor {
  readonly port: MessagePort
  constructor()
}
declare function registerProcessor(
  name: string,
  processorCtor: new () => AudioWorkletProcessor,
): void

interface GuluProcessorOptions {
  chunkSize?: number
}

const DEFAULT_CHUNK_SIZE = 2048

class GuluPcmProcessor extends AudioWorkletProcessor {
  private readonly chunkSize: number
  private readonly buffer: Float32Array
  private offset = 0

  constructor(options?: unknown) {
    super()
    const processorOptions = (options as { processorOptions?: GuluProcessorOptions } | undefined)
      ?.processorOptions
    const requested = processorOptions?.chunkSize
    this.chunkSize =
      typeof requested === 'number' && Number.isFinite(requested) && requested > 0
        ? Math.floor(requested)
        : DEFAULT_CHUNK_SIZE
    this.buffer = new Float32Array(this.chunkSize)
    this.port.onmessage = (event: MessageEvent) => {
      const data = event.data as { type?: string } | null
      if (data?.type === 'flush') {
        this.flush()
        this.port.postMessage({ type: 'flushed' })
      }
    }
  }

  process(inputs: Float32Array[][]): boolean {
    const channel = inputs[0]?.[0]
    if (channel && channel.length > 0) {
      let read = 0
      while (read < channel.length) {
        const take = Math.min(this.chunkSize - this.offset, channel.length - read)
        this.buffer.set(channel.subarray(read, read + take), this.offset)
        this.offset += take
        read += take
        if (this.offset === this.chunkSize) this.flush()
      }
    }
    // 返回 true 保持处理器存活，直到主线程断开节点并 close AudioContext
    return true
  }

  private flush(): void {
    if (this.offset === 0) return
    const chunk = this.buffer.slice(0, this.offset)
    this.offset = 0
    this.port.postMessage({ type: 'chunk', samples: chunk }, [chunk.buffer])
  }
}

registerProcessor('gulu-pcm-processor', GuluPcmProcessor)
