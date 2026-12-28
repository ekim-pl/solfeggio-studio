import { z } from 'zod'
import { initialStudio, makePreset, presetSchema, type Preset } from './presets.js'
import { flat, fxBytes } from './effects.js'

import { readState, setFrame, frame, queryDevice, type Pair } from './link.js'

const size = 2696
const magic = [83, 76, 66, 2]
export function bankCrc(data: Uint8Array) {
  let c = -1
  for (const value of data) {
    c ^= value
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0)
  }
  return ~c >>> 0
}
function validate(b: Uint8Array) {
  if (
    b.length !== size ||
    magic.some((n, i) => n !== b[i]) ||
    b[4] > 31 ||
    b.slice(5, 8).some(Boolean) ||
    b.some((v) => v > 127)
  )
    throw Error('Invalid SOL-1 bank.')
}
export function bankFile(b: Uint8Array) {
  validate(b)
  const file = new Uint8Array(size + 4)
  file.set(b)
  new DataView(file.buffer).setUint32(size, bankCrc(b), true)
  return file
}
export function parseBank(file: Uint8Array) {
  const b = file.slice(0, size)
  validate(b)
  if (
    file.length !== size + 4 ||
    new DataView(file.buffer, file.byteOffset, file.byteLength).getUint32(size, true) !== bankCrc(b)
  )
    throw Error('Incomplete or damaged SOL-1 bank.')
  return b
}
export function bankFrame(id: number, index: number, upload?: Uint8Array) {
  if (!upload) return frame(8, id, [index], 2)
  const crc = bankCrc(upload)
  const payload = [
    index,
    upload[4],
    ...Array.from({ length: 5 }, (_, i) => (crc >>> (7 * i)) & 127),
    ...upload.slice(8 + 84 * index, 92 + 84 * index),
  ]
  return frame(9, id, payload, 2)
}
export function parsePart(d: Uint8Array, id: number, index: number, writing: boolean) {
  if (
    !d ||
    d[8] !== id ||
    d[9] !== index ||
    [240, 125, 83, 79, 76, 49, 2].some((n, i) => d[i] !== n) ||
    d[d.length - 1] !== 247 ||
    d.subarray(1, -1).some((v) => v > 127) ||
    d.subarray(1, -1).reduce((a, b) => a + b, 0) % 128
  )
    return null
  if (d[7] === 12) throw Error('Bank refused. Stop the FM-1 and check Studio Link.')
  if (d[7] !== (writing ? 11 : 10) || d.length !== (writing ? 18 : 102) || d[10] > 31 || d[15] > 15)
    return null
  const crc = d.slice(11, 16).reduce((v, n, i) => v + n * 2 ** (7 * i), 0)
  return { crc, last: d[10], record: d.subarray(16, -2) }
}
export async function transferBank(
  pair: Pair,
  nextId: () => number,
  signal: AbortSignal,
  upload?: Uint8Array,
) {
  const data = upload ?? new Uint8Array(size)
  if (upload) validate(upload)
  else data.set(magic)
  let expected = upload ? bankCrc(upload) : undefined
  for (let i = 0; i < 32; i++) {
    const id = nextId()
    const part = await queryDevice(
      pair,
      signal,
      bankFrame(id, i, upload),
      (data) => parsePart(data, id, i, !!upload),
      'Bank transfer timed out.',
    )
    expected ??= part.crc
    if (part.crc !== expected) throw Error('Bank changed during transfer. Try again.')
    if (!upload) {
      data[4] = part.last
      data.set(part.record, 8 + 84 * i)
    }
  }
  if (bankCrc(data) !== expected) throw Error('Bank checksum failed.')
  return data
}

// A Studio bank retains names and UI preferences. A device bank holds the
// effective scene in each slot, including inactive channels, plus 20 FX bytes.
export const studioBank = z.strictObject({
  type: z.literal('Solfeggio Studio bank'),
  version: z.literal(1),
  presets: z.array(presetSchema).min(1).max(512),
})

export function deviceBank(presets: Preset[]) {
  if (!presets.length || presets.length > 32) throw Error('Select 1–32 presets.')
  const b = new Uint8Array(size)
  b.set(magic)
  // Prefer original U01..U32 slots on re-export. Fill gaps with named presets.
  const used = new Set<number>()
  const slots = presets.map((p) => {
    const n = Number(/^U(\d{2})$/.exec(p.name)?.[1]) - 1
    if (!(n >= 0 && n < 32) || used.has(n)) return -1
    used.add(n)
    return n
  })
  presets.forEach(({ settings }, i) => {
    let slot = slots[i]
    if (slot < 0) {
      slot = 0
      while (used.has(slot)) slot++
      used.add(slot)
    }
    if (!i) b[4] = slot
    const scene = setFrame(settings, 0, 0)
    const record = frame(3, 0, scene.slice(9, 64)).slice(1, -1)
    b.set([...record, ...scene.slice(64, 84)], 8 + 84 * slot)
  })
  return bankFile(b)
}

export function devicePresets(file: Uint8Array) {
  const b = parseBank(file)
  const presets: Preset[] = []
  for (let slot = 0; slot < 32; slot++) {
    const r = b.subarray(8 + 84 * slot, 8 + 84 * (slot + 1))
    if (!r.some(Boolean)) continue
    const error = 'Invalid SOL-1 record in slot ' + (slot + 1)
    if (
      ![125, 83, 79, 76, 49, 1, 3].every((v, i) => r[i] === v) ||
      r.subarray(0, 64).reduce((a, v) => a + v, 0) % 128
    )
      throw Error(error)
    const fx = r.subarray(64)
    const data = frame(
      3,
      0,
      [...r.subarray(8, 63), ...(fx.some(Boolean) ? fx : fxBytes(flat())), 0, 0],
      2,
    )
    const s = readState(Uint8Array.from(data), 0, initialStudio)
    if (!s) throw Error(error)
    presets.push(makePreset('U' + String(slot + 1).padStart(2, '0'), s))
  }
  return presets
}

export function addPresets(storage: Storage, presets: Preset[], keyOf: (name: string) => string) {
  const added: string[] = []
  let renamed = 0
  try {
    for (const p of presets) {
      let name = p.name
      for (let n = 2; storage.getItem(keyOf(name)) !== null; n++) {
        const suffix = ' (' + n + ')'
        name = p.name.slice(0, 60 - suffix.length).trimEnd() + suffix
      }
      if (name !== p.name) renamed++
      const key = keyOf(name)
      storage.setItem(key, JSON.stringify({ ...p, name }))
      added.push(key)
    }
  } catch (error) {
    for (const key of added) storage.removeItem(key)
    throw error
  }
  return renamed
}
