// SPDX-License-Identifier: MIT
// One private Core instance per transport. All messages take effect between audio blocks.
class ComposerProcessor extends AudioWorkletProcessor {
  constructor({ processorOptions: { module, bytes } }) {
    super()
    const engine = this.engine = new WebAssembly.Instance(module).exports
    const input = new Uint8Array(engine.memory.buffer, engine.project_input(), bytes.length)
    input.set(bytes)
    if (sampleRate !== 44100 || !engine.project_start()) throw Error('Cannot start Composer')
    this.frames = 0
    this.port.onmessage = ({ data }) => {
      if (data.bytes) {
        input.set(data.bytes)
        if (!engine.project_update()) this.port.postMessage({ error: 'Invalid project edit' })
      } else engine.project_note(data.key, Number(data.on))
    }
  }

  process(_, [[left, right]]) {
    const engine = this.engine
    for (let start = 0; start < left.length; start += 256) {
      const n = Math.min(256, left.length - start)
      const ptr = engine.project_render(n)
      if (!ptr) { this.port.postMessage({ ended: true }); return false }
      this.samples ??= new Float32Array(engine.memory.buffer, ptr, 512)
      for (let i = 0; i < n; i++) {
        left[start + i] = this.samples[2 * i] * 0.6
        right[start + i] = this.samples[2 * i + 1] * 0.6
      }
    }
    this.frames += left.length
    if (this.frames >= 735) {
      this.frames = 0
      this.port.postMessage({ heads: [
        ...Array.from({ length: 6 }, (_, i) => engine.project_step(i)),
        ...Array.from({ length: 12 }, (_, i) => engine.project_cursor(i)),
      ] })
    }
    return true
  }
}
registerProcessor('sol-composer', ComposerProcessor)
