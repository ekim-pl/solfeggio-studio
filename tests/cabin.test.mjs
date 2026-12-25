import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cabinLayers, parseCabin } from '../dist/cabin.js'

const vector = { schema: 'sol1.cabin/1', seed: 12345, levels: [10, 20, 30, 40, 50, 60, 70, 80] }

test('Cozy Cabin v1 parses the control vector and copies mutable input', () => {
  const input = structuredClone(vector)
  const parsed = parseCabin(input)
  assert.deepEqual(parsed, vector)
  input.levels[0] = 99
  assert.deepEqual(parsed, vector)
  assert.deepEqual(cabinLayers, ['window', 'roof', 'fire', 'wind', 'thunder', 'vinyl', 'tape', 'room'])
  const boundary = { ...vector, seed: 0xffffffff, levels: [0, 100, 0, 100, 0, 100, 0, 100] }
  assert.deepEqual(parseCabin(boundary), boundary)
})

test('Cozy Cabin v1 rejects malformed values before conversion', () => {
  for (const bad of [null, [], {}, ...[0, -1, 0x100000000, 1.5, '1'].map(seed => ({ ...vector, seed })),
    { ...vector, schema: 'sol1.cabin/2' },
    ...[[], [0], [...vector.levels, 0], Array(8), null, ...[101, -1, 0.5, '0', NaN].map(level => [level, ...vector.levels.slice(1)])]
      .map(levels => ({ ...vector, levels })),
  ]) {
    assert.equal(parseCabin(bad), null)
  }
})
