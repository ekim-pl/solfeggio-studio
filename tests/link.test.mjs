import { test } from 'node:test'
import assert from 'node:assert/strict'
import { initialStudio as init, audioMix } from '../dist/presets.js'
import { getFrame, setFrame, readState, selectPair, exchange } from '../dist/link.js'

test('GET matches the firmware reference frame and Solo uses full level', () => {
  assert.deepEqual(getFrame(1), [240, 125, 83, 79, 76, 49, 1, 1, 1, 97, 247])
  const data = setFrame({ ...init, levels: { 528: 0 } }, 17)
  assert.equal(data.length, 66)
  assert.deepEqual(data.slice(34, 40), [1, 100, 0, 2, 1, 0])
  assert.throws(() => getFrame(128))
})
function state(data) {
  const b = [...data]
  b[7] = 3
  b[64] = -b.slice(1, 64).reduce((a, v) => a + v, 0) & 127
  return Uint8Array.from(b)
}
test('effective scene preserves muted layers, overrides, timing and local export options', () => {
  const mix = {
    ...init,
    solo: false,
    selected: [174, 963],
    seconds: 300,
    levels: { 174: 0, 963: 37 },
    overrides: { 963: { enabled: true, depth: 100, stepMs: 500, seed: 9999 } },
  }
  const msg = state(setFrame(mix, 127))
  assert.deepEqual([...msg.slice(58, 64)], [1, 37, 100, 0, 15, 78])
  const result = readState(msg, 127, { ...init, format: 'wav' })
  assert.deepEqual(result.selected, [174, 963])
  assert.equal(result.format, 'wav')
  assert.equal(result.seconds, 300)
  assert.deepEqual(audioMix(result), audioMix(mix))
  assert.deepEqual(setFrame(result, 127), setFrame(mix, 127))
})
test('invalid, stale and truncated replies are ignored', () => {
  const msg = state(setFrame(init, 5))
  assert.equal(readState(msg, 6, init), null)
  assert.equal(readState(msg.slice(1), 5, init), null)
  for (const [at, value] of [
    [6, 2],
    [9, 4],
    [10, 2],
    [11, 101],
    [12, 101],
    [13, 4],
    [14, 0],
    [34, 0],
    [62, 128],
  ]) {
    const bad = msg.slice()
    bad[at] = value
    assert.equal(readState(state(bad), 5, init), null)
  }
  msg[64] ^= 1
  assert.equal(readState(msg, 5, init), null)
})
test('ambiguous and unrelated devices are excluded', () => {
  const unit = { name: 'SOL-1 FM-1 MIDI', state: 'connected' }
  const other = { name: 'Keyboard', state: 'connected' }
  assert.equal(selectPair([unit, other], [unit]).input, unit)
  assert.throws(() => selectPair([unit, unit], [unit]))
  assert.throws(() => selectPair([other], [other]))
})
test('exchange ignores old replies, times out and releases a cancelled request', async () => {
  const input = new EventTarget()
  const respond = (id) =>
    input.dispatchEvent(
      Object.assign(new Event('midimessage'), { data: state(setFrame(init, id)) }),
    )
  const output = {
    send() {
      respond(5)
      respond(6)
    },
  }
  const signal = new AbortController()
  const scene = await exchange({ input, output }, getFrame(6), init, signal.signal, 30)
  assert.deepEqual(scene.selected, [528])
  await assert.rejects(
    exchange({ input, output }, getFrame(7), init, signal.signal, 15),
    /No reply/,
  )
  const pending = exchange({ input, output }, getFrame(8), init, signal.signal, 100)
  signal.abort()
  await assert.rejects(pending, /Disconnect/)
})

test('a cancelled tab waiting for the cable never sends its request', async t => {
  if (!globalThis.navigator?.locks) return t.skip('Web Locks unavailable')
  const ctrl = new AbortController()
  let sent = 0
  const pair = { input: new EventTarget(), output: { send() { sent++ } } }
  await navigator.locks.request('sol-1:sysex', async () => {
    const pending = exchange(pair, getFrame(1), init, ctrl.signal)
    ctrl.abort()
    await assert.rejects(pending, /Disconnected/)
  })
  assert.equal(sent, 0)
})
