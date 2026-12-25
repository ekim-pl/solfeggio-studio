import test from 'node:test'
import assert from 'node:assert/strict'
import { defaultMood, parseMood } from '../dist/mood.js'
import { keyFrequency } from '../dist/keys.js'
import { emptyRack, parseRack } from '../dist/rack.js'
import { defaultRhythm, rhythmControls } from '../dist/rhythm.js'
import { defaultSoundscape, soundscapeControls } from '../dist/soundscape.js'

test('Mood controls isolate locks and reject invalid snapshots', () => {
  const m = defaultMood()
  m.locks[0] = 'hard'
  m.locks[13] = 'adaptive'
  const snapshot = parseMood(m)
  assert.deepEqual(snapshot, m)
  m.locks[0] = 'open'
  assert.equal(snapshot.locks[0], 'hard')
  for (const bad of [{ locks: Array(14) }, { energy: 101 }, { evolution: -1 }, { mood: 0.1 },
    { density: NaN }, { evolve: 1 }, { theme: '?' }, { view: null }])
    assert.equal(parseMood({ ...m, ...bad }), null)
})
test('Studio instruments, rack and soundscape controls', () => {
  for (const scale of ['SOL-9', 'SOL-6']) {
    assert.equal(keyFrequency(71, scale), 528)
    assert.equal(keyFrequency(52, scale), null)
  }
  assert.ok(parseRack(emptyRack()))
  assert.ok(rhythmControls(defaultRhythm()))
  assert.ok(soundscapeControls(defaultSoundscape()))
})
