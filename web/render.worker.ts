import { mixer, type Mix } from '../mix'
import { sampleRate } from '../settings'

// Mono signed 16-bit little-endian PCM. Render in blocks to avoid a second full-length buffer.
self.onmessage = ({ data }: MessageEvent<{ mix: Mix; seconds: number }>) => {
  const { mix, seconds } = data
  const frames = seconds * sampleRate
  const buffer = new ArrayBuffer(44 + frames * 2)
  const view = new DataView(buffer)
  const tag = (offset: number, text: string) =>
    new Uint8Array(buffer, offset, 4).set(new TextEncoder().encode(text))
  tag(0, 'RIFF')
  view.setUint32(4, buffer.byteLength - 8, true)
  tag(8, 'WAVE')
  tag(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  tag(36, 'data')
  view.setUint32(40, frames * 2, true)

  const render = mixer(mix, seconds, sampleRate)
  const block = new Float32Array(sampleRate)
  for (let frame = 0; frame < frames; frame += block.length) {
    render(block, frame)
    for (let i = 0; i < block.length; i++) {
      view.setInt16(44 + 2 * (frame + i), Math.round(block[i] * 32768), true)
    }
    self.postMessage((frame + block.length) / frames)
  }
  self.postMessage(buffer, { transfer: [buffer] })
}
