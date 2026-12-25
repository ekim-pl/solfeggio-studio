import { stereo, stereoLoop } from '../renderer'
import { renderRecord } from '../record'
import { mixer, type Mix } from '../mix'
import { sampleRate } from '../settings'

// Signed 16-bit little-endian PCM. Render in blocks to avoid a second full-length buffer.
async function encode({ data }: MessageEvent<{ mix: Mix; seconds: number }>) {
  const { mix, seconds } = data
  const channels = mix.fx ? 2 : 1
  const stride = 2 * channels
  const frames = seconds * sampleRate
  const buffer = new ArrayBuffer(44 + frames * stride)
  const view = new DataView(buffer)
  const tag = (offset: number, text: string) =>
    new Uint8Array(buffer, offset, 4).set(new TextEncoder().encode(text))
  tag(0, 'RIFF')
  view.setUint32(4, buffer.byteLength - 8, true)
  tag(8, 'WAVE')
  tag(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, channels, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * stride, true)
  view.setUint16(32, stride, true)
  view.setUint16(34, 16, true)
  tag(36, 'data')
  view.setUint32(40, frames * stride, true)

  const render = mix.fx
    ? stereoLoop(stereo(await WebAssembly.compileStreaming(fetch(import.meta.env.BASE_URL + 'sol.wasm')),
        renderRecord(mix, seconds), sampleRate), frames, sampleRate)
    : mixer(mix, seconds, sampleRate)
  const block = new Float32Array(sampleRate * channels)
  for (let frame = 0; frame < frames; frame += sampleRate) {
    render(block, frame)
    for (let i = 0; i < block.length; i++) {
      view.setInt16(44 + 2 * (frame * channels + i), Math.max(-32768, Math.min(32767, Math.round(block[i] * 32768))), true)
    }
    self.postMessage((frame + sampleRate) / frames)
  }
  self.postMessage(buffer, { transfer: [buffer] })
}

self.onmessage = event => {
  encode(event).catch(() => self.postMessage(null))
}
