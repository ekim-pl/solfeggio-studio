import { frequencies, durations } from './settings.js'
import { presetSchema, type Studio, type Control } from './presets.js'

const header = [0xf0, 0x7d, 83, 79, 76, 49, 1]
const steps = [500, 1000, 2000, 5000]

function frame(command: number, id: number, payload: number[]) {
  const bytes = [...header, command, id, ...payload]
  if (!bytes.slice(1).every((n) => Number.isInteger(n) && n >= 0 && n < 128))
    throw Error('Invalid SOL-1 data.')
  return [...bytes, -bytes.slice(1).reduce((a, b) => a + b, 0) & 127, 0xf7]
}

export function getFrame(id: number) {
  return frame(1, id, [])
}

export function setFrame(settings: Studio, id: number) {
  const s = presetSchema.parse({ version: 1, name: 'Link', settings }).settings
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
  return frame(2, id, payload)
}

// Rebuild an editable Mix from the device's effective values. Keep export preferences.
export function readState(b: Uint8Array, id: number, local: Studio): Studio | null {
  if (
    b.length !== 66 ||
    header.some((n, i) => b[i] !== n) ||
    b[7] !== 3 ||
    b[8] !== id ||
    b[65] !== 0xf7 ||
    b[9] > 3
  )
    return null
  const body = b.subarray(1, 65)
  if (body.some((n) => n > 127) || body.reduce((a, v) => a + v, 0) % 128) return null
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
    ...local,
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

export function exchange(
  pair: Pair,
  request: number[],
  local: Studio,
  signal: AbortSignal,
  ms = 1500,
) {
  return new Promise<Studio>((resolve, reject) => {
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
      if (!event.data) return
      const result = readState(event.data, request[8], local)
      if (!result) return
      cleanup()
      if (request[7] === 2 && setFrame(result, request[8]).some((n, i) => n !== request[i]))
        reject(Error('Device returned different settings. Read the scene to check.'))
      else resolve(result)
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
