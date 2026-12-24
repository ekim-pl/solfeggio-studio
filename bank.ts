import { frame, type Pair } from './link.js'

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
function request(pair: Pair, id: number, index: number, signal: AbortSignal, upload?: Uint8Array) {
  return new Promise<NonNullable<ReturnType<typeof parsePart>>>((resolve, reject) => {
    const timer = setTimeout(() => fail(Error('Bank transfer timed out.')), 1500)
    function cleanup() {
      clearTimeout(timer)
      pair.input.removeEventListener('midimessage', receive)
      signal.removeEventListener('abort', cancel)
    }
    function fail(e: unknown) {
      cleanup()
      reject(e)
    }
    function cancel() {
      fail(Error('Disconnected.'))
    }
    function receive(e: MIDIMessageEvent) {
      try {
        if (!e.data) return
        const part = parsePart(e.data, id, index, !!upload)
        if (part) {
          cleanup()
          resolve(part)
        }
      } catch (error) {
        fail(error)
      }
    }
    if (signal.aborted) return cancel()
    signal.addEventListener('abort', cancel)
    pair.input.addEventListener('midimessage', receive)
    try {
      pair.output.send(bankFrame(id, index, upload))
    } catch (e) {
      fail(e)
    }
  })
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
    const part = await request(pair, nextId(), i, signal, upload)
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
