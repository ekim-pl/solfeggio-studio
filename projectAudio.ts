// SPDX-License-Identifier: MIT
import { inspectProject } from './project.js'

type Engine = {
  memory: WebAssembly.Memory
  project_input(): number
  project_start(): number
  project_enable_score(): number
  project_record(pattern: number, key: number, start: number, end: number): void
  project_seal(): number
  project_lock(i: number, mode: number): void
  project_render(n: number): number
  project_note(index: number, on: number): void
}

export function projectEngine(module: WebAssembly.Module, data: Uint8Array, instance = new WebAssembly.Instance(module)) {
  const x = instance.exports as unknown as Engine
  if (!inspectProject(data)) throw Error('Invalid SLP1 file or checksum.')
  const record = new Uint8Array(x.memory.buffer, x.project_input(), data.length)
  record.set(data)
  if (!x.project_seal()) throw Error('Invalid project parameters.')
  function blocks(seconds: number, key: number | undefined, consume: (samples: Float32Array, at: number) => void) {
    if (!Number.isInteger(seconds) || seconds < 1 || seconds > 600) throw Error('Choose 1–600 seconds.')
    if (!x.project_start()) throw Error('Empty arrangement. Choose LIVE or add a scene.')
    if (key !== undefined) x.project_note(key, 1)
    let at = 0
    while (at < seconds * 88200) {
      const n = Math.min(256, (seconds * 88200 - at) / 2)
      const ptr = x.project_render(n)
      if (!ptr) break
      consume(new Float32Array(x.memory.buffer, ptr, n * 2), at)
      at += n * 2
    }
    return at
  }
  return {
    enableScore() {
      if (!x.project_enable_score() || !x.project_seal()) throw Error('A score needs a take of at most 512 events.')
      return record.slice()
    },
    overdub(key: number, start: number, end: number) {
      if (record[16] !== 5) throw Error('No active score')
      x.project_record(record[10864], key, start, end)
      if (!x.project_seal()) throw Error('Invalid recording')
      return record.slice()
    },
    lock(i: number, mode: number) {
      x.project_lock(i, mode)
      if (!x.project_seal()) throw Error("Invalid lock")
      return record.slice()
    },
    edit(change: (b: Uint8Array, v: DataView) => void) {
      change(record, new DataView(record.buffer, record.byteOffset, record.length))
      if (!x.project_seal()) throw Error('Check project limits and FX budget.')
      return record.slice()
    },
    render(seconds: number, key?: number) {
      let pcm: Float32Array | undefined
      const length = blocks(seconds, key, (samples, at) => {
        pcm ??= new Float32Array(seconds * 88200)
        pcm.set(samples, at)
      })
      return pcm?.subarray(0, length) ?? new Float32Array()
    },
    wav(seconds: number, key?: number) {
      // Convert straight from the WASM block. Even a ten-minute export
      // needs only the destination buffer and one 256-frame block.
      let view: DataView | undefined
      const length = blocks(seconds, key, (samples, at) => {
        view ??= new DataView(new ArrayBuffer(44 + seconds * 176400))
        encode(view, samples, at)
      })
      return header(view ?? new DataView(new ArrayBuffer(44)), length)
    },
  }
}

function encode(v: DataView, pcm: Float32Array, start: number) {
  for (let i=0; i<pcm.length; i++)
    v.setInt16(44 + 2*(start+i), Math.round(Math.max(-1, Math.min(1, pcm[i]))*32767), true)
}

export function projectWav(pcm: Float32Array) {
  const view = new DataView(new ArrayBuffer(44 + pcm.length * 2))
  encode(view, pcm, 0)
  return header(view, pcm.length)
}

function header(v: DataView, length: number) {
  const wav = new Uint8Array(v.buffer, 0, 44 + length * 2)
  for (const [at, text] of [[0, 'RIFF'], [8, 'WAVEfmt '], [36, 'data']] as const)
    wav.set(new TextEncoder().encode(text), at)
  for (const [at, n] of [[4, wav.length - 8], [16, 16], [24, 44100], [28, 176400], [40, wav.length - 44]])
    v.setUint32(at, n, true)
  for (const [at, n] of [[20, 1], [22, 2], [32, 4], [34, 16]]) v.setUint16(at, n, true)
  return wav
}
