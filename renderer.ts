// One independent WASM state for each preview or export.
type Exports = {
  memory: WebAssembly.Memory
  input: () => number
  start: (rate: number) => number
  render: (n: number) => number
}
export function stereo(module: WebAssembly.Module, record: Uint8Array, rate: number) {
  const x = new WebAssembly.Instance(module).exports as unknown as Exports
  if (record.length !== 84) throw Error('Invalid scene length')
  new Uint8Array(x.memory.buffer, x.input(), 84).set(record)
  if (!x.start(rate)) throw Error('Unsupported SOL-1 scene or sample rate')
  const block = new Float32Array(x.memory.buffer, x.render(0), 512)
  return (count: number) => {
    if (count < 1 || count > 256) throw Error('Invalid block')
    x.render(count)
    return block
  }
}

// Keep only the first 20 ms. Rotate these frames to the tail and blend
// the continuing effects into them, so the file wraps to the adjacent sample.
export function stereoLoop(render: (n: number) => Float32Array, total: number, sampleRate: number) {
  const overlap = Math.round(sampleRate * 0.02)
  const head = new Float32Array(2 * overlap)
  function fill(block: Float32Array) {
    for (let j = 0; j < block.length; j += 512) {
      const n = Math.min(256, (block.length - j) / 2)
      block.set(render(n).subarray(0, n * 2), j)
    }
  }
  fill(head)
  return (block: Float32Array, offset: number) => {
    fill(block)
    const start = total - overlap - offset
    for (let j = Math.max(0, start); j < block.length / 2; j++) {
      const i = j - start
      const t = i / (overlap - 1)
      const w = t * t * (3 - 2 * t)
      for (let ch = 0; ch < 2; ch++) block[2 * j + ch] += (head[2 * i + ch] - block[2 * j + ch]) * w
    }
  }
}
