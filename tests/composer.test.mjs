import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { projectEngine } from '../dist/projectAudio.js'
import { inspectProject } from '../dist/project.js'
import { changeMode, importMix, laneOffset, levelOffset, toneOffset } from '../dist/composer.js'
import { initialStudio } from '../dist/presets.js'
import { plain } from '../dist/tuning.js'

const wasm = new WebAssembly.Module(readFileSync('public/sol.wasm'))
const demo = readFileSync('public/composer.slp')
const engine = data => projectEngine(wasm, data)
const sounds = pcm => pcm.some(x => Math.abs(x) > 0.0001)

test('Composer SLP1 demo plays tones, beat and live keyboard independently', () => {
  assert.equal(inspectProject(demo).mode, 'COMPOSER')
  assert.equal(demo.readUInt32LE(36), 80)
  const isolate = track => engine(demo).edit((_, d) => d.setUint32(44, 1 << track, true))
  for (const track of [2, 4, 9, 10, 11]) assert(sounds(engine(isolate(track)).render(1)))
  const keys = isolate(15)
  assert(!sounds(engine(keys).render(1)))
  assert(sounds(engine(keys).render(1, 18)))
  const muted = engine(keys).edit((_, d) => d.setUint32(40, 65535, true))
  assert(!sounds(engine(muted).render(1, 18)))
  assert.equal(muted[levelOffset(9)], demo[laneOffset(0) + 457])
  assert.equal(muted[levelOffset(15)], demo[64])
  assert.throws(() => engine(demo).edit((_, d) => d.setUint32(44, 65536, true)))
})

test('Converting a project clears overlapping mode fields and retains its drum grid', () => {
  const live = engine(demo).edit((b, d) => {
    changeMode(b, 0)
    d.setUint32(40, 1, true)
    d.setUint32(44, 120000, true)
  })
  const restored = engine(live).edit(b => changeMode(b, 4))
  assert.deepEqual(restored, new Uint8Array(demo))
  const back = engine(demo).edit((b, d) => { d.setUint32(40, 65535, true); changeMode(b, 1) })
  assert.equal(back[40], 0)
})

test('Studio generator tuning, levels, seed and FX survive conversion to the FM-1 scene layout', () => {
  const tuning = Array.from({length: 9}, () => plain)
  tuning[2] = {...plain, tone: 22, octave: -1}
  const settings = {...initialStudio, solo: false, selected: [396, 528], levels: {396: 33, 528: 22},
    mod: {...initialStudio.mod, seed: 9998}, tuning}
  const b = engine(demo).edit((bytes, d) => importMix(bytes, d, settings))
  const at = toneOffset(2)
  assert.equal(b[at], 9)
  assert.equal(b[at + 3] >> 2, 22)
  assert.equal(b[levelOffset(2)], 33)
  assert.equal(b[levelOffset(4)], 22)
  assert.equal(b[at + 4] + 256 * b[at + 5], 9998)
  assert.equal(b[140 + 2], 50)
  assert(sounds(engine(b).render(1)))
})

import { currentPattern, score, loopAt, drumOn, toggleDrum } from '../dist/composer.js'

test('Composer 0.5.3 stores independent drum gates, polyphonic overdubs and a bounded chain', () => {
  const b = engine(demo).enableScore()
  assert.equal(b[16], 5)
  assert.equal(inspectProject(b).mode, 'COMPOSER')
  const loop = loopAt(b)
  const note = engine(b).overdub(18, 0, 40)
  const withChord = engine(note).overdub(12, 0, 24)
  const notes = new DataView(withChord.buffer, withChord.byteOffset)
  assert.equal(notes.getUint32(loop,true), (1<<18)|(1<<12))
  assert.equal(notes.getUint32(loop+4,true), 1<<18)
  const arrangement = engine(withChord).edit((a, d) => {
    toggleDrum(a, 0, 0)
    assert.equal(drumOn(a,0,0), false)
    a[score+4] = 1
    assert.equal(drumOn(a,0,0), true)
    a[score+4] = 0
    d.setUint32(44, 1<<15, true)
    d.setUint32(36, 120, true)
    a[score+6] = 2
    a[score+7] = 0
  })
  const pcm = engine(arrangement).render(6)
  assert(Math.abs(pcm.length/2-44100*4)<256)
  assert(sounds(pcm.slice(0,44100)))
  assert(!sounds(pcm.slice(-44100)))
  assert.throws(() => engine(b).edit(a=>{a[score+6]=17}))
  assert.throws(() => engine(b).edit(a=>{a[currentPattern(a)+64]=0}))
  assert.throws(() => engine(b).edit(a=>{a[loop+3]=255}))
})

test('Independent tone step levels, gate and bypass are audible in WAV rendering', () => {
  const b = engine(demo).enableScore()
  const tone = currentPattern(b) + 4*68
  const rest = engine(b).edit((a,d) => {d.setUint32(44,16,true);a[tone+67]=75})
  assert(!sounds(engine(rest).render(1)))
  const pulse = engine(rest).edit(a=>{a[tone]=75})
  const pcm = engine(pulse).render(1)
  assert(sounds(pcm.slice(0,5000)))
  assert(!sounds(pcm.slice(-5000)))
  const bypass = engine(pulse).edit(a=>{a[tone+67]=0})
  assert(sounds(engine(bypass).render(1).slice(-5000)))
})
