// SPDX-License-Identifier: MIT
import { inspectProject } from './project.js'

type Engine = {
  memory: WebAssembly.Memory
  project_input(): number
  project_start(): number
  project_seal(): number
  project_lock(i: number, mode: number): void
  project_render(n: number): number
  project_note(index: number, on: number): void
}

export function projectEngine(module: WebAssembly.Module, data: Uint8Array) {
  const x = new WebAssembly.Instance(module).exports as unknown as Engine
  if (!inspectProject(data)) throw Error('Invalid SLP1 file or checksum.')
  const record = new Uint8Array(x.memory.buffer, x.project_input(), data.length)
  record.set(data)
  if (!x.project_seal()) throw Error('Invalid project parameters.')
  return {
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
      if (!Number.isInteger(seconds) || seconds < 1 || seconds > 600) throw Error('Choose 1–600 seconds.')
      if (!x.project_start()) throw Error('Empty arrangement. Choose LIVE or add a scene.')
      if (key !== undefined) x.project_note(key, 1)
      const pcm = new Float32Array(seconds * 88200)
      let at = 0
      while (at < pcm.length) {
        const n = Math.min(256, (pcm.length - at) / 2)
        const ptr = x.project_render(n)
        if (!ptr) break
        pcm.set(new Float32Array(x.memory.buffer, ptr, n * 2), at)
        at += n * 2
      }
      return pcm.subarray(0, at)
    },
  }
}

export function projectWav(pcm: Float32Array) {
  const wav = new Uint8Array(44 + pcm.length * 2)
  const v = new DataView(wav.buffer)
  for (const [at, text] of [[0, 'RIFF'], [8, 'WAVEfmt '], [36, 'data']] as const)
    wav.set(new TextEncoder().encode(text), at)
  for (const [at, n] of [[4, wav.length - 8], [16, 16], [24, 44100], [28, 176400], [40, wav.length - 44]])
    v.setUint32(at, n, true)
  for (const [at, n] of [[20, 1], [22, 2], [32, 4], [34, 16]]) v.setUint16(at, n, true)
  pcm.forEach((s, i) => v.setInt16(44 + 2*i, Math.round(Math.max(-1, Math.min(1, s))*32767), true))
  return wav
}
