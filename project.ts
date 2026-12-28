// SPDX-License-Identifier: MIT
// Read-only extraction from a complete FM-1 dump. No calibration or device ID is copied.
const size = 14956
const block = 3840
const word = (b: Uint8Array, offset: number) =>
  new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(offset, true)

function crc(bytes: Uint8Array) {
  let n = -1
  for (const byte of bytes) {
    n ^= byte
    for (let i = 0; i < 8; i++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0)
  }
  return ~n >>> 0
}

export function inspectProject(bytes: Uint8Array) {
  if (bytes.length !== size || word(bytes, 0) !== 0x31504c53 || word(bytes, 4) !== size) return null
  let sum = 2166136261
  for (let i = 0; i < size; i++) if (i < 12 || i >= 16) sum = Math.imul(sum ^ bytes[i], 16777619)
  if (word(bytes, 12) !== (sum >>> 0)) return null
  const generation = word(bytes, 8)
  const mode = ['LIVE', 'SONG', 'SESSION', 'INFINITE', 'COMPOSER', 'COMPOSER'][word(bytes, 16)]
  const events = word(bytes, 24)
  if (!generation || !mode || events > 1024) return null
  return { generation, mode, events, durationMs: word(bytes, 28), data: new Uint8Array(bytes) }
}

function readBlock(image: Uint8Array, id: number, length: number) {
  let seq = 0
  let payload: Uint8Array | null = null
  for (let copy = 0; copy < 2; copy++) {
    const start = 0xa4000 + id * 8192 + copy * 4096
    const h = image.subarray(start, start + 32)
    const data = image.subarray(start + 256, start + 256 + length)
    if (word(h, 0) !== 0x30583058 || (word(h, 4) & 65535) !== id + 3 ||
        word(h, 12) !== length || word(h, 28) !== crc(h.subarray(0, 28)) ||
        word(h, 16) !== crc(data) || word(h, 8) <= seq) continue
    seq = word(h, 8)
    payload = data
  }
  return payload
}

export function projectBackup(image: Uint8Array, slot: 1 | 2) {
  if (image.length !== 1048576 || (slot !== 1 && slot !== 2)) return null
  let best: ReturnType<typeof inspectProject> = null
  for (let copy = 0; copy < 2; copy++) {
    const bytes = new Uint8Array(size)
    for (let i = 0; i < 4; i++) {
      const part = readBlock(image, (slot - 1) * 8 + copy * 4 + i, Math.min(block, size - i * block))
      if (!part) break
      bytes.set(part, i * block)
      if (i === 3) {
        const p = inspectProject(bytes)
        if (p && (!best || p.generation > best.generation)) best = p
      }
    }
  }
  return best
}
