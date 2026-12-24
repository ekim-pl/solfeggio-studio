import { fxBytes, parseFx, flat } from './effects.js'
import { frequencies, durations } from './settings.js'
import { makePreset, type Studio, type Control } from './presets.js'

const header = [0xf0, 0x7d, 83, 79, 76, 49, 1]
const steps = [500, 1000, 2000, 5000]

export function frame(command: number, id: number, payload: number[], version = 1) {
  const bytes = [...header, command, id, ...payload]
  bytes[6] = version
  if (!bytes.slice(1).every((n) => Number.isInteger(n) && n >= 0 && n < 128))
    throw Error('Invalid SOL-1 data.')
  return [...bytes, -bytes.slice(1).reduce((a, b) => a + b, 0) & 127, 0xf7]
}

export function getFrame(id: number, version = 1) {
  return frame(1, id, [], version)
}

export function setFrame(settings: Studio, id: number, revision?: number) {
  const s = makePreset('Link', settings).settings
  const payload: number[] = [durations.findIndex((n) => n === s.seconds)]
  for (const hz of frequencies) {
    const on = s.solo ? hz === s.hz : s.selected.includes(hz)
    const control = s.overrides[hz] ?? s.mod
    payload.push(
      +on,
      s.solo && on ? 100 : (s.levels[hz] ?? 70),
      control.enabled ? control.depth : 0,
      steps.indexOf(control.stepMs),
      control.seed & 127,
      control.seed >> 7,
    )
  }
  if (revision !== undefined) {
    if (!Number.isInteger(revision) || revision < 0 || revision > 16383)
      throw Error('Invalid revision')
    return frame(
      2,
      id,
      [...payload, ...fxBytes(settings.fx ?? flat()), revision & 127, revision >> 7],
      2,
    )
  }
  if (settings.fx)
    throw Error('Effects need SOL-1 protocol 2. Disable effects to use the old firmware.')
  return frame(2, id, payload)
}

// Rebuild an editable Mix from the device's effective values. Keep export preferences.
export function readState(b: Uint8Array, id: number, local: Studio): Studio | null {
  const extended = b[6] === 2
  if (
    b.length !== (extended ? 88 : 66) ||
    header.some((n, i) => i !== 6 && b[i] !== n) ||
    (!extended && b[6] !== 1) ||
    b[7] !== 3 ||
    b[8] !== id ||
    b[b.length - 1] !== 0xf7 ||
    b[9] > 3
  )
    return null
  const body = b.subarray(1, b.length - 1)
  if (body.some((n) => n > 127) || body.reduce((a, v) => a + v, 0) % 128) return null
  const fx = extended ? parseFx(b.subarray(64, 84)) : null
  if (extended && !fx) return null
  const selected: number[] = []
  const levels: Studio['levels'] = {}
  const overrides: Studio['overrides'] = {}
  const controls: Control[] = []
  for (const [i, hz] of frequencies.entries()) {
    const [on, level, depth, step, low, high] = b.subarray(10 + 6 * i, 16 + 6 * i)
    const seed = low + 128 * high
    if (on > 1 || level > 100 || depth > 100 || step > 3 || !seed || seed > 9999) return null
    if (on) selected.push(hz)
    levels[hz] = level
    controls.push({ enabled: !!depth, depth: depth || 20, stepMs: steps[step], seed })
  }
  if (!selected.length) return null
  // Use the most common setting as shared, avoiding redundant overrides.
  const key = (v: Control) => JSON.stringify(v)
  const count = (v: Control) => controls.filter((x) => key(x) === key(v)).length
  const mod = controls.reduce((a, b) => (count(b) > count(a) ? b : a))
  controls.forEach((v, i) => {
    if (key(v) !== key(mod)) overrides[frequencies[i]] = v
  })
  return {
    format: local.format,
    kbps: local.kbps,
    ...(fx ? { fx } : {}),
    solo: false,
    hz: selected[0],
    selected,
    levels,
    mod,
    overrides,
    seconds: durations[b[9]],
  }
}

export type Pair = { input: MIDIInput; output: MIDIOutput }
export function selectPair(inputs: Iterable<MIDIInput>, outputs: Iterable<MIDIOutput>): Pair {
  const matches = (port: MIDIPort) =>
    port.state === 'connected' && /\bSOL-1\b/i.test(port.name ?? '')
  const ins = [...inputs].filter(matches)
  const outs = [...outputs].filter(matches)
  if (ins.length !== 1 || outs.length !== 1)
    throw Error('Connect exactly one SOL-1 via USB, then try again.')
  return { input: ins[0], output: outs[0] }
}

export function transact(
  pair: Pair,
  request: number[],
  local: Studio,
  signal: AbortSignal,
  ms = 1500,
) {
  return new Promise<{ settings: Studio; revision?: number }>((resolve, reject) => {
    const timer = setTimeout(() => fail(Error('No reply. Check Studio Link on the FM-1.')), ms)
    function cleanup() {
      clearTimeout(timer)
      pair.input.removeEventListener('midimessage', receive)
      signal.removeEventListener('abort', cancel)
    }
    function fail(error: unknown) {
      cleanup()
      reject(error)
    }
    function cancel() {
      fail(Error('Disconnected.'))
    }
    function receive(event: MIDIMessageEvent) {
      const data = event.data
      if (!data || data[6] !== request[6]) return
      const conflict = data[6] === 2 && data[7] === 4
      const normalized = data.slice()
      if (conflict) {
        normalized[7] = 3
        normalized[86] = (normalized[86] + 1) & 127
      }
      const result = readState(normalized, request[8], local)
      if (!result) return
      if (conflict) return fail(Error('The device changed. Read the scene before sending again.'))
      cleanup()
      const revision = data[6] === 2 ? data[84] + 128 * data[85] : undefined
      if (
        request[7] === 2 &&
        setFrame(
          result,
          request[8],
          data[6] === 2 ? request[84] + 128 * request[85] : undefined,
        ).some((n, i) => n !== request[i])
      )
        reject(Error('Device returned different settings. Read the scene to check.'))
      else resolve({ settings: result, revision })
    }
    if (signal.aborted) return cancel()
    signal.addEventListener('abort', cancel)
    pair.input.addEventListener('midimessage', receive)
    try {
      pair.output.send(request)
    } catch (error) {
      fail(error)
    }
  })
}

export async function exchange(...args: Parameters<typeof transact>) {
  return (await transact(...args)).settings
}
