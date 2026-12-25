import test from 'node:test'
import assert from 'node:assert/strict'
import { duration, interpolate } from '../dist/timeline.js'

test('timeline limits and endpoints', () => {
  assert.equal(duration('FREE', 64, 60, 90), 3840)
  assert.equal(duration('SYNC', 60, 30, 90), 1200)
  for (const n of [0, 65, 1.5]) assert.throws(() => duration('FREE', n, 1, 120))
  for (const curve of ['STEP', 'LINEAR', 'SMOOTH', 'EXP', 'LOG']) {
    assert.equal(interpolate(curve, 100, 0, 0, 0), 0)
    assert.equal(interpolate(curve, 100, 0, 0, 64), 100)
    assert.equal(interpolate(curve, 100, 0, 64, 64), 0)
  }
})
