import { test } from 'node:test'
import assert from 'node:assert/strict'
import { initialStudio, makePreset, audioMix } from '../dist/presets.js'
import {
  deviceBank,
  devicePresets,
  addPresets,
  studioBank,
  bankFile,
  parseBank,
} from '../dist/bank.js'
import { plain, pitches, cosmic } from '../dist/tuning.js'
import { app } from '../dist/api/app.js'
import { mixPath } from '../dist/mix.js'
import { renderRecord } from '../dist/record.js'
import { stereo } from '../dist/renderer.js'
import { readFileSync } from 'node:fs'

const tuned = (tone, i = 4) => ({
  ...initialStudio,
  tuning: Array.from({ length: 9 }, (_, j) => ({ ...plain, tone: j === i ? tone : 0 })),
})
test('paired oscillators, 20 forks and all 9 layer assignments agree with WASM', () => {
  const wasm = new WebAssembly.Module(readFileSync('public/sol.wasm'))
  for (let tone = 1; tone <= 22; tone++) {
    for (let i = 0; i < (tone < 3 ? 9 : 1); i++) {
      const scene = tuned(tone, i)
      scene.hz = [174, 285, 396, 417, 528, 639, 741, 852, 963][i]
      const f = pitches(i, scene.tuning[i])
      if (tone >= 3) assert.deepEqual(f, [cosmic[tone - 3]])
      const render = stereo(wasm, renderRecord(audioMix(scene), 10), 48000)
      for (let n = 0; n < 48; n++) {
        const sample = render(256)[0]
        if (n < 16) continue
        const expected =
          (f.reduce((sum, hz) => sum + Math.sin((2 * Math.PI * hz * n * 256) / 48000), 0) * 0.125) /
          f.length
        assert.ok(Math.abs(sample - expected) < 0.00001, [tone, i, n, sample, expected].join(','))
      }
    }
  }
})
test('Studio and SOL-1 banks retain tuning, silent slots, inactive layers and FX', () => {
  const s = tuned(2)
  s.tuning[6] = { tone: 14, octave: -2, cents: 1, warm: true }
  const presets = [makePreset('U03', s), makePreset('U32', tuned(1))]
  const saved = studioBank.parse(
    JSON.parse(JSON.stringify({ type: 'Solfeggio Studio bank', version: 1, presets })),
  )
  assert.deepEqual(saved.presets, presets)
  const file = deviceBank(presets)
  const loaded = devicePresets(file)
  assert.deepEqual(
    loaded.map((p) => p.name),
    ['U03', 'U32'],
  )
  assert.deepEqual(loaded[0].settings.tuning, s.tuning)
  assert.deepEqual(deviceBank(loaded), file)
  const bad = parseBank(file)
  bad[8 + 84 * 2 + 10] ^= 1
  assert.throws(() => devicePresets(bankFile(bad)))
  assert.throws(() => deviceBank(Array(33).fill(presets[0])))
  assert.throws(() => makePreset('Bad', tuned(23)))
})
test('bank merge avoids collisions and rolls new entries back if storage fills', () => {
  const m = new Map([['mix', 'old']])
  const storage = {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => {
      if (m.size === 3) throw Error('quota')
      m.set(k, v)
    },
    removeItem: (k) => m.delete(k),
  }
  const p = makePreset('Mix', initialStudio),
    key = (n) => n.toLowerCase()
  assert.throws(() => addPresets(storage, [p, p, p], key))
  assert.deepEqual([...m], [['mix', 'old']])
  assert.equal(addPresets(storage, [p, p], key), 2)
  assert.deepEqual([...m.keys()], ['mix', 'mix (2)', 'mix (3)'])
})
test('server WAV contains both 528 and 422.88 Hz and rejects malformed tuning', async () => {
  const mix = audioMix(tuned(2))
  const path = mixPath(mix, 10, 'wav', 128)
  const res = await app.request(path)
  assert.equal(res.status, 200)
  const pcm = Buffer.from(await res.arrayBuffer())
  function magnitude(hz) {
    let a = 0,
      b = 0
    for (let j = 0; j < 48000; j++) {
      const v = pcm.readInt16LE(pcm.length - 4 * (96000 - j)) / 32768
      a += v * Math.cos((2 * Math.PI * hz * j) / 48000)
      b += v * Math.sin((2 * Math.PI * hz * j) / 48000)
    }
    return Math.hypot(a, b) / 24000
  }
  for (const f of [528, 422.88]) assert.ok(magnitude(f) > 0.06)
  assert.ok(magnitude(440) < 0.001)
  assert.equal((await app.request(mixPath({ ...mix, tuning: [] }, 10, 'wav', 128))).status, 400)
})
