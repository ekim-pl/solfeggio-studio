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
