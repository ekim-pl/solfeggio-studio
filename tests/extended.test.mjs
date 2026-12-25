import { test } from 'node:test'
import assert from 'node:assert/strict'
import { initialStudio as init, makePreset, presetSchema, audioMix } from '../dist/presets.js'
import { setFrame, readState } from '../dist/link.js'
import { mixPath } from '../dist/mix.js'
import { app } from '../dist/api/app.js'
import { execFileSync } from 'node:child_process'
const fx = {
  pan: [50, 50, 50, 50, 0, 50, 50, 50, 50],
  motion: 0,
  speed: 40,
  noise: 0,
  color: 50,
  delay: 0,
  feedback: 35,
  reverb: 0,
  decay: 55,
  session: 2,
  fade: 5,
}
const s = { ...init, fx, seconds: 10 }
test('v2 presets and protocol preserve effects, v1 stays strict', () => {
  const preset = { version: 2, name: 'Space', settings: s }
  assert.deepEqual(presetSchema.parse(preset), preset)
  for (const version of [1, 3])
    assert.equal(presetSchema.safeParse({ ...preset, version }).success, false)
  for (const patch of [{ fade: 31 }, { pan: [50] }, { motion: -1 }, { session: 6 }, { noise: 101 }])
    assert.equal(
      presetSchema.safeParse({ ...preset, settings: { ...s, fx: { ...fx, ...patch } } }).success,
      false,
    )
  const record = setFrame(s, 12, 42)
  assert.equal(record.length, 88)
  assert.deepEqual(record.slice(64, 86), [...fx.pan, 0, 40, 0, 50, 0, 35, 0, 55, 2, 5, 2, 42, 0])
  record[7] = 3
  record[86] = (record[86] + 127) & 127
  const response = readState(Uint8Array.from(record), 12, init)
  assert.deepEqual(response.fx, fx)
  assert.equal(setFrame(init, 12).length, 66)
})
for (const format of ['wav', 'mp3'])
  test('v2 stereo ' + format + ' export keeps a hard-left pan', async () => {
    const path = mixPath(audioMix(s), 10, format, 192)
    const res = await app.request(path)
    assert.equal(res.status, 200)
    const bytes = Buffer.from(await res.arrayBuffer())
    const pcm = execFileSync('ffmpeg', ['-v', 'error', '-i', 'pipe:0', '-f', 'f32le', 'pipe:1'], {
      input: bytes,
      maxBuffer: 5000000,
    })
    assert.ok(pcm.length >= 48000 * 10 * 8)
    let left = 0,
      right = 0
    for (let i = 48000 * 8; i < 2 * 48000 * 8; i += 8) {
      left = Math.max(left, Math.abs(pcm.readFloatLE(i)))
      right = Math.max(right, Math.abs(pcm.readFloatLE(i + 4)))
    }
    assert.ok(left > 0.1 && right < 0.001)
  })
test('reject invalid effects at export boundary', async () => {
  const path = mixPath({ ...audioMix(s), fx: { ...fx, session: 6 } }, 10, 'wav', 128)
  assert.equal((await app.request(path)).status, 400)
})
test('versioned requests reject stale edits and return the new revision', async () => {
  const { transact } = await import('../dist/link.js')
  const input = new EventTarget()
  const send = (request) => {
    const reply = request.slice()
    reply[7] = request[84] === 2 ? 3 : 4
    reply[84] = 3
    reply[86] = -reply.slice(1, 86).reduce((a, b) => a + b, 0) & 127
    input.dispatchEvent(Object.assign(new Event('midimessage'), { data: Uint8Array.from(reply) }))
  }
  const pair = { input, output: { send } }
  const signal = new AbortController().signal
  const ack = await transact(pair, setFrame(s, 12, 2), s, signal, 100)
  assert.equal(ack.revision, 3)
  await assert.rejects(transact(pair, setFrame(s, 13, 1), s, signal, 100), /changed/)
})
test('bank file validates format, exact length and CRC before any transfer', async () => {
  const { bankFile, parseBank, bankCrc } = await import('../dist/bank.js')
  const b = new Uint8Array(2696)
  b.set([83, 76, 66, 2])
  assert.equal(bankCrc(new TextEncoder().encode('123456789')), 0xcbf43926)
  const backup = bankFile(b)
  assert.deepEqual(parseBank(backup), b)
  backup[200] ^= 1
  assert.throws(() => parseBank(backup))
  assert.throws(() => parseBank(backup.slice(1)))
})
test('bank upload stops on disconnect, without sending queued parts', async () => {
  const { transferBank } = await import('../dist/bank.js')
  const b = new Uint8Array(2696)
  b.set([83, 76, 66, 2])
  const input = new EventTarget(),
    ctrl = new AbortController()
  let sent = 0
  const output = {
    send() {
      sent++
      ctrl.abort()
    },
  }
  await assert.rejects(
    transferBank({ input, output }, () => 4, ctrl.signal, b),
    /Disconnect/,
  )
  assert.equal(sent, 1)
})
test('turning effects off restores a valid v1 preset and both Link formats', () => {
  const dry = { ...s, fx: undefined }
  const clean = { ...init, seconds: 10 }
  assert.deepEqual(makePreset('Dry', dry), { version: 1, name: 'Dry', settings: clean })
  assert.deepEqual(setFrame(dry, 9), setFrame(clean, 9))
  assert.deepEqual(setFrame(dry, 9, 2), setFrame(clean, 9, 2))
})
test('a delayed stereo WAV wraps without a discontinuity or extra frames', async () => {
  const mix = audioMix({ ...s, fx: { ...fx, pan: Array(9).fill(50), delay: 100, feedback: 0 } })
  const res = await app.request(mixPath(mix, 10, 'wav', 192))
  assert.equal(res.status, 200)
  const pcm = execFileSync('ffmpeg', ['-v', 'error', '-i', 'pipe:0', '-f', 'f32le', 'pipe:1'], {
    input: Buffer.from(await res.arrayBuffer()),
    maxBuffer: 5000000,
  })
  assert.equal(pcm.length, 48000 * 10 * 8)
  for (const ch of [0, 4]) {
    const seam = Math.abs(pcm.readFloatLE(ch) - pcm.readFloatLE(pcm.length - 8 + ch))
    assert.ok(seam < 0.01, 'wrap step ' + seam)
  }
})
test('motion tags round-trip without changing legacy frames or session controls', () => {
  for (const [mode, tag] of [
    ['drone', 10],
    ['evolve', 18],
    ['random', 26],
  ]) {
    const settings = { ...s, fx: { ...fx, mode, motion: 53, session: 5 } }
    assert.deepEqual(makePreset('Movement', settings).settings, settings)
    const bytes = setFrame(settings, 11, 16383)
    assert.equal(bytes.length, 88)
    assert.equal(bytes[83], tag)
    bytes[7] = 3
    bytes[86] = (bytes[86] + 127) & 127
    assert.deepEqual(readState(Uint8Array.from(bytes), 11, init).fx, settings.fx)
    bytes[83] += 32
    bytes[86] = (bytes[86] + 96) & 127
    assert.equal(readState(Uint8Array.from(bytes), 11, init), null)
  }
  assert.throws(() => makePreset('Bad', { ...s, fx: { ...fx, mode: 'unknown' } }))
  assert.equal(setFrame(s, 1, 1)[83], 2)
})

import { frame, parseDiagnostics, requestDiagnostics } from '../dist/link.js'
test('diagnostic report preserves uint32 values and rejects malformed or unrelated frames', () => {
  const values = [
    0xfedcba98, 0xb36014, 0xffffffff, 22, 25, 0, 9, 10, 11, 12, 13, 14, 15, 16, 17, 16383,
  ]
  const fields = values.flatMap((n) => Array.from({ length: 5 }, (_, i) => (n >>> (7 * i)) & 127))
  const packet = (data) => Uint8Array.from(frame(6, 7, data, 2))
  const payload = [1, 59, ...fields]
  const d = packet(payload)
  const r = parseDiagnostics(d, 7)
  assert.equal(r.source, 'target')
  assert.equal(r.build, 'FEDCBA98')
  assert.equal(r.jedec, 'B36014')
  assert.equal(r.uptimeMs, 4294967295)
  assert.equal(r.peakUs, 2)
  assert.equal(r.revision, 16383)
  assert.equal(r.preferencesReadOnly, true)
  assert.equal(r.usbOut.overruns, 17)
  assert.equal(r.usbIn.missed, 13)
  assert.equal(parseDiagnostics(d, 6), null)
  for (const [index, value] of [
    [0, 2],
    [1, 64],
    [6, 16],
    [11, 1],
    [79, 1],
  ]) {
    assert.equal(parseDiagnostics(packet(payload.with(index, value)), 7), null)
  }
  for (const invalid of [d.slice(0, -1), d.with(91, d[91] ^ 1), d.with(12, 128), d.with(92, 0)])
    assert.equal(parseDiagnostics(invalid, 7), null)
})
test('disconnect cancels diagnostics and clears the MIDI listener', async () => {
  const controller = new AbortController()
  let removed = false
  const input = {
    addEventListener() {},
    removeEventListener() {
      removed = true
    },
  }
  const pending = requestDiagnostics(
    {
      input,
      output: {
        send(bytes) {
          assert.deepEqual(bytes, frame(5, 42, [], 2))
          // Cancel in flight, after the cable lock and listener are acquired.
          controller.abort()
        },
      },
    },
    42,
    controller.signal,
  )
  await assert.rejects(pending, /Disconnected/)
  assert.equal(removed, true)
})

import { parseSessionReport, requestSessionReport } from '../dist/link.js'
test('last PLAY counts frames, keeps raw FX ticks and rejects inconsistent reports', () => {
  const values = [
    0x8123abcd,
    0x856014,
    1,
    310079,
    79380000,
    1,
    310079,
    310079,
    100,
    150,
    84,
    5,
    7,
    9,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    4640 * 24,
  ]
  const encode = (numbers, flags = 2) =>
    Uint8Array.from(
      frame(
        14,
        7,
        [
          1,
          flags,
          ...numbers.flatMap((n) => Array.from({ length: 5 }, (_, i) => (n >>> (7 * i)) & 127)),
        ],
        2,
      ),
    )
  const d = encode(values)
  const r = parseSessionReport(d, 7)
  assert.equal(r.build, '8123ABCD')
  assert.equal(r.jedec, '856014')
  assert.equal(r.activeFrames / r.sampleRate, 1800)
  assert.equal(r.timerEnded, true)
  assert.equal(r.fxPeaks[0].peakUs, null)
  assert.deepEqual(r.fxPeaks[7], {
    noise: true,
    delay: true,
    reverb: true,
    peakTicks: 111360,
    peakUs: 4640,
  })
  assert.equal(r.recentSceneBlocks, 84)
  assert.equal(r.usbOutErrors, 9)
  assert.equal(parseSessionReport(d, 6), null)
  for (const [index, n] of [
    [1, 0x1000000],
    [3, 310078],
    [4, 0],
    [5, 0],
    [8, 310080],
    [10, 151],
    [21, 111359],
  ])
    assert.equal(parseSessionReport(encode(values.with(index, n)), 7), null)
  for (const invalid of [
    encode(values, 3),
    encode(values, 8),
    encode(values, 16),
    d.subarray(1),
    d.with(7, 6),
    d.with(121, d[121] ^ 1),
  ])
    assert.equal(parseSessionReport(invalid, 7), null)
  const near = encode(values.with(5, 0).with(21, 111359))
  assert.equal(parseSessionReport(near, 7).fxPeaks[7].peakUs, 4640)
  assert.equal(parseSessionReport(near, 7).overBudget, 0)
})
test('session report sends only a read and ignores unrelated replies', async () => {
  const input = new EventTarget()
  const send = (data) =>
    input.dispatchEvent(Object.assign(new Event('midimessage'), { data: Uint8Array.from(data) }))
  const output = {
    send(bytes) {
      assert.deepEqual(bytes, frame(13, 127, [], 2))
      send(frame(14, 126, [1, 0, ...Array(110).fill(0)], 2))
      send(frame(14, 127, [1, 4, ...Array(110).fill(0)], 2))
    },
  }
  const report = await requestSessionReport({ input, output }, 127, new AbortController().signal)
  assert.equal(report.source, 'host')
  assert.equal(report.activeBlocks, 0)
})

import { parseOutputStatus, requestOutputStatus } from '../dist/link.js'
test('output status separates Bluetooth connection from the audio route', () => {
  const snapshot = (flags, state, schema = 1) =>
    Uint8Array.from(frame(16, 42, [schema, flags, state], 2))
  const valid = snapshot(63, 7)
  assert.deepEqual(parseOutputStatus(valid, 42), {
    schema: 1,
    playing: true,
    bluetoothOutput: true,
    autoConnect: true,
    view: true,
    dash: true,
    control: true,
    state: 7,
  })
  for (let state = 0; state < 12; state++) {
    const report = parseOutputStatus(snapshot(0, state), 42)
    assert.equal(report.state, state)
    assert.equal(report.bluetoothOutput, false)
  }
  assert.equal(parseOutputStatus(valid, 1), null)
  for (const invalid of [
    snapshot(64, 7),
    snapshot(0, 12),
    snapshot(0, 0, 2),
    snapshot(2, 0),
    snapshot(16, 7),
    snapshot(32, 7),
    valid.subarray(1),
    valid.with(6, 1),
    valid.with(7, 14),
    valid.with(12, valid[12] ^ 1),
    valid.with(12, valid[12] | 128),
    valid.with(13, 0),
  ])
    assert.equal(parseOutputStatus(invalid, 42), null)
})

test('output status uses one read-only request and ignores unrelated frames', async () => {
  const input = new EventTarget()
  const send = (data) =>
    input.dispatchEvent(Object.assign(new Event('midimessage'), { data: Uint8Array.from(data) }))
  const output = {
    send(bytes) {
      assert.deepEqual(bytes, frame(15, 127, [], 2))
      send(frame(14, 127, [1, 0, 0], 2))
      send(frame(16, 126, [1, 0, 0], 2))
      send(frame(16, 127, [1, 28, 7], 2))
    },
  }
  const status = await requestOutputStatus({ input, output }, 127, new AbortController().signal)
  assert.equal(status.state, 7)
  assert.equal(status.bluetoothOutput, false)
  assert.equal(status.view, true)
  assert.equal(status.dash, true)
  assert.equal(status.control, false)
})
