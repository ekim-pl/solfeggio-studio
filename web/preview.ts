import { mixer, type Mix } from '../mix'

declare const sampleRate: number
declare class AudioWorkletProcessor {
  port: MessagePort
}
declare function registerProcessor(name: string, processor: typeof AudioWorkletProcessor): void

type Change = { mix: Mix; seconds: number; seek?: number }

function source({ mix, seconds }: Change, frame: number) {
  return { render: mixer(mix, seconds, sampleRate), frame, length: seconds * sampleRate }
}

class Preview extends AudioWorkletProcessor {
  current?: ReturnType<typeof source>
  previous?: ReturnType<typeof source>
  pending?: Change
  fade = 0
  fadeFrames = Math.round(sampleRate * 0.02)
  scratch = new Float32Array(128)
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
    const out = outputs[0][0]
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
    now.render(out, now.frame)
    if (this.fade) {
      if (this.scratch.length !== out.length) this.scratch = new Float32Array(out.length)
      this.previous?.render(this.scratch, this.previous.frame)
      for (let i = 0; i < out.length && this.fade; i++) {
        const w = this.fade-- / this.fadeFrames
        out[i] = out[i] * (1 - w) + (this.previous ? this.scratch[i] * w : 0)
      }
      if (this.previous) this.previous.frame += out.length
      if (!this.fade) this.previous = undefined
    }
    if (!this.repeat) {
      for (let i = 0; i < out.length; i++) {
        out[i] *= Math.min(1, Math.max(0, (now.length - now.frame - i) / this.fadeFrames))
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
