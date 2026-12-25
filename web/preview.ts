import { stereo } from '../renderer'
import { mixer, type Mix } from '../mix'

declare const sampleRate: number
declare class AudioWorkletProcessor {
  port: MessagePort
}
declare function registerProcessor(name: string, processor: typeof AudioWorkletProcessor): void

type Change = {
  mix: Mix
  seconds: number
  seek?: number
  wasm?: WebAssembly.Module
  record?: Uint8Array
}

function source({ mix, seconds, wasm, record }: Change, frame: number) {
  const length = seconds * sampleRate
  if (wasm && record) {
    const next = stereo(wasm, record, sampleRate)
    return {
      frame: 0,
      length,
      render: (left: Float32Array, right: Float32Array, _start: number) => {
        for (let offset = 0; offset < left.length; offset += 256) {
          const n = Math.min(256, left.length - offset)
          const block = next(n)
          for (let i = 0; i < n; i++) {
            left[offset + i] = block[i * 2]
            right[offset + i] = block[i * 2 + 1]
          }
        }
      },
    }
  }
  const mono = mixer(mix, seconds, sampleRate)
  return {
    frame,
    length,
    render: (left: Float32Array, right: Float32Array, start: number) => {
      mono(left, start)
      right.set(left)
    },
  }
}

class Preview extends AudioWorkletProcessor {
  current?: ReturnType<typeof source>
  previous?: ReturnType<typeof source>
  pending?: Change
  fade = 0
  fadeFrames = Math.round(sampleRate * 0.02)
  scratch = new Float32Array(128)
  scratchR = new Float32Array(128)
  repeat = true
  stopping = false
  lastReport = 0
  constructor() {
    super()
    this.port.onmessage = ({ data }) => {
      if (data.stop) this.stopping = true
      if (data.repeat !== undefined) this.repeat = data.repeat
      if (data.mix) {
        this.pending = { ...data, seek: data.seek ?? this.pending?.seek }
      }
    }
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]) {
    const [out, right] = outputs[0]
    if (this.pending && this.fade === 0) {
      this.previous = this.current
      const { seek, seconds } = this.pending
      const next =
        seek !== undefined
          ? Math.round(seek * sampleRate)
          : this.current?.length === seconds * sampleRate
            ? this.current.frame
            : 0
      this.current = source(this.pending, next)
      this.pending = undefined
      this.fade = this.fadeFrames
    }
    const now = this.current
    if (!now) return !this.stopping
    now.render(out, right, now.frame)
    if (this.fade) {
      if (this.scratch.length !== out.length) this.scratch = new Float32Array(out.length)
      if (this.scratchR.length !== out.length) this.scratchR = new Float32Array(out.length)
      this.previous?.render(this.scratch, this.scratchR, this.previous.frame)
      for (let i = 0; i < out.length && this.fade; i++) {
        const w = this.fade-- / this.fadeFrames
        right[i] = right[i] * (1 - w) + (this.previous ? this.scratchR[i] * w : 0)
        out[i] = out[i] * (1 - w) + (this.previous ? this.scratch[i] * w : 0)
      }
      if (this.previous) this.previous.frame += out.length
      if (!this.fade) this.previous = undefined
    }
    if (!this.repeat) {
      for (let i = 0; i < out.length; i++) {
        const endGain = Math.min(1, Math.max(0, (now.length - now.frame - i) / this.fadeFrames))
        out[i] *= endGain
        right[i] *= endGain
      }
    }
    now.frame += out.length
    if (!this.repeat && now.frame >= now.length) {
      this.port.postMessage({ ended: true, position: 0 })
      return false
    }
    now.frame %= now.length
    this.lastReport += out.length
    if (this.lastReport >= sampleRate / 20) {
      this.port.postMessage({ position: now.frame / sampleRate })
      this.lastReport = 0
    }
    return !this.stopping
  }
}
registerProcessor('preview', Preview)
