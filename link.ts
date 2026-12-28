import { decode, pack, shape, type Voice } from './tuning.js'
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
  for (const [i, hz] of frequencies.entries()) {
    const on = s.solo ? hz === s.hz : s.selected.includes(hz)
    const control = s.overrides[hz] ?? s.mod
    const [enabled, step] = pack(s.tuning?.[i], on, steps.indexOf(control.stepMs))
    payload.push(
      enabled,
      s.solo && on ? 100 : (s.levels[hz] ?? 70),
      control.enabled ? control.depth : 0,
      step,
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
  if (s.tuning) throw Error("Tuning requires updated SOL-1 firmware and Link v2.")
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
  const tuning: Voice[] = []
  const controls: Control[] = []
  for (const [i, hz] of frequencies.entries()) {
    const [on, level, depth, step, low, high] = b.subarray(10 + 6 * i, 16 + 6 * i)
    const seed = low + 128 * high
    const voice = decode(on, step)
    if (!voice || (!extended && step > 3) || level > 100 || depth > 100 || !seed || seed > 9999) return null
    tuning.push(voice)
    if (on & 1) selected.push(hz)
    levels[hz] = level
    controls.push({ enabled: !!depth, depth: depth || 20, stepMs: steps[step & 3], seed })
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
    ...(tuning.some(v => v.tone || shape(v)) ? { tuning } : {}),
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

// Two tabs can reuse a 7-bit ID and both hear the same SysEx reply.
// Lock only one request through its reply, timeout or disconnect. Keep
// single-client support when Web Locks are unavailable.
async function onCable<T>(signal: AbortSignal, send: () => Promise<T>): Promise<T> {
  const locks = globalThis.navigator?.locks
  if (!locks) return send()
  try {
    return await locks.request('sol-1:sysex', { signal }, send)
  } catch (error) {
    // A queued request can be cancelled before its MIDI listener exists.
    if (signal.aborted) throw Error('Disconnected.')
    throw error
  }
}

export function transact(
  pair: Pair,
  request: number[],
  local: Studio,
  signal: AbortSignal,
  ms = 1500,
) {
  return onCable(signal, () => sendScene(pair, request, local, signal, ms))
}

function sendScene(pair: Pair, request: number[], local: Studio, signal: AbortSignal, ms: number) {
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

export function queryDevice<T>(
  pair: Pair,
  signal: AbortSignal,
  bytes: number[],
  parse: (data: Uint8Array) => T | null,
  timeout: string,
) {
  return onCable(signal, () => sendQuery(pair, signal, bytes, parse, timeout))
}

function sendQuery<T>(
  pair: Pair,
  signal: AbortSignal,
  bytes: number[],
  parse: (data: Uint8Array) => T | null,
  timeout: string,
) {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => fail(Error(timeout)), 1500)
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
        const part = parse(e.data)
        if (part !== null) {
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
      pair.output.send(bytes)
    } catch (e) {
      fail(e)
    }
  })
}

function reportMatches(d: Uint8Array, id: number, command: number, size: number, maxFlags: number) {
  return (
    d.length === size &&
    [240, 125, 83, 79, 76, 49, 2, command, id, 1].every((v, i) => d[i] === v) &&
    d[10] <= maxFlags &&
    d[d.length - 1] === 247 &&
    d.subarray(1, -1).every((v) => v <= 127) &&
    d.subarray(1, -1).reduce((a, b) => a + b, 0) % 128 === 0
  )
}

// Schema 1. Keep unsigned values intact, including bit 31.
function readReport(d: Uint8Array, id: number, command: number, count: number, maxFlags: number) {
  if (!reportMatches(d, id, command, 13 + 5 * count, maxFlags)) return null
  const fields: number[] = []
  for (let i = 11; i < d.length - 2; i += 5) {
    if (d[i + 4] > 15) return null
    fields.push(d.subarray(i, i + 5).reduce((sum, v, j) => sum + v * 2 ** (j * 7), 0))
  }
  if (fields[1] > 0xffffff) return null
  return fields
}

const hex = (v: number, n: number) => v.toString(16).padStart(n, '0').toUpperCase()

export function parseDiagnostics(d: Uint8Array, id: number) {
  const fields = readReport(d, id, 6, 16, 63)
  if (!fields) return null
  const [
    build,
    chip,
    uptimeMs,
    activeBlocks,
    peakTicks,
    overBudget,
    xruns,
    inPackets,
    inUnderruns,
    inOverruns,
    inMissed,
    inStalls,
    outPackets,
    outUnderruns,
    outOverruns,
    revision,
  ] = fields
  if (revision > 16383 || overBudget > activeBlocks) return null
  const flags = d[10]
  return {
    schema: 1,
    source: flags & 4 ? 'host' : 'target',
    build: hex(build, 8),
    jedec: chip ? hex(chip, 6) : null,
    playing: Boolean(flags & 1),
    bankReadOnly: Boolean(flags & 2),
    preferencesReadOnly: Boolean(flags & 32),
    uptimeMs,
    activeBlocks,
    peakTicks,
    peakUs: Math.ceil(peakTicks / 24),
    overBudget,
    budgetUs: 4640,
    xruns,
    usbIn: {
      active: Boolean(flags & 8),
      packets: inPackets,
      underruns: inUnderruns,
      overruns: inOverruns,
      missed: inMissed,
      stalls: inStalls,
    },
    usbOut: {
      active: Boolean(flags & 16),
      packets: outPackets,
      underruns: outUnderruns,
      overruns: outOverruns,
    },
    revision,
  }
}

export function requestDiagnostics(pair: Pair, id: number, signal: AbortSignal) {
  return queryDevice(
    pair,
    signal,
    frame(5, id, [], 2),
    (data) => parseDiagnostics(data, id),
    'No diagnostics reply. Check Studio Link and firmware support.',
  )
}

export function parseSessionReport(d: Uint8Array, id: number) {
  const fields = readReport(d, id, 14, 22, 15)
  if (!fields) return null
  const [
    build,
    chip,
    playNumber,
    activeBlocks,
    activeFrames,
    overBudget,
    nineLayerBlocks,
    allFxBlocks,
    captureBlocks,
    linkBlocks,
    recentSceneBlocks,
    xruns,
    usbInErrors,
    usbOutErrors,
    ...peaks
  ] = fields
  const flags = d[10]
  const saturated = Boolean(flags & 8)
  const playing = Boolean(flags & 1)
  const timerEnded = Boolean(flags & 2)
  if (
    (playing && timerEnded) ||
    (timerEnded && !activeBlocks) ||
    fields.slice(5, 11).some((n) => n > activeBlocks) ||
    recentSceneBlocks > linkBlocks ||
    (saturated ? activeFrames !== 0xffffffff : Math.ceil(activeFrames / 256) !== activeBlocks) ||
    Boolean(overBudget) !== peaks.some((t) => t >= 4640 * 24)
  )
    return null
  return {
    type: 'SOL-1 session',
    schema: 1,
    source: flags & 4 ? 'host' : 'target',
    build: hex(build, 8),
    jedec: chip ? hex(chip, 6) : null,
    playNumber,
    playing,
    timerEnded,
    saturated,
    sampleRate: 44100,
    blockSize: 256,
    activeFrames,
    activeBlocks,
    budgetUs: 4640,
    overBudget,
    nineLayerBlocks,
    allFxBlocks,
    captureBlocks,
    linkBlocks,
    recentSceneBlocks,
    sceneWindowBlocks: 172,
    xruns,
    usbInErrors,
    usbOutErrors,
    fxPeaks: peaks.map((ticks, mask) => ({
      noise: Boolean(mask & 1),
      delay: Boolean(mask & 2),
      reverb: Boolean(mask & 4),
      peakTicks: ticks || null,
      peakUs: ticks ? Math.ceil(ticks / 24) : null,
    })),
  }
}

export function requestSessionReport(pair: Pair, id: number, signal: AbortSignal) {
  return queryDevice(
    pair,
    signal,
    frame(13, id, [], 2),
    (data) => parseSessionReport(data, id),
    'No session report. Check Studio Link and firmware support.',
  )
}

// An established link (state 7) can stay up while audio plays locally.
export function parseOutputStatus(d: Uint8Array, id: number) {
  if (!reportMatches(d, id, 16, 14, 63)) return null
  const flags = d[10]
  const state = d[11]
  const bluetoothOutput = Boolean(flags & 2)
  const view = Boolean(flags & 8)
  const dash = Boolean(flags & 16)
  const control = Boolean(flags & 32)
  if (state > 11 || (bluetoothOutput && state !== 7) || (!view && (dash || control))) return null
  return {
    schema: 1,
    playing: Boolean(flags & 1),
    bluetoothOutput,
    autoConnect: Boolean(flags & 4),
    view,
    dash,
    control,
    state,
  }
}

export function requestOutputStatus(pair: Pair, id: number, signal: AbortSignal) {
  return queryDevice(
    pair,
    signal,
    frame(15, id, [], 2),
    (data) => parseOutputStatus(data, id),
    'No output status. Check Link on the FM-1. Older firmware may not support this request.',
  )
}
