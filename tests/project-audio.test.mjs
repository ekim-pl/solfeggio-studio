import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { projectEngine, projectWav } from '../dist/projectAudio.js'
import { inspectProject } from '../dist/project.js'
const wasm=new WebAssembly.Module(readFileSync('public/sol.wasm'))
const file=readFileSync('public/example.slp')
test('SLP1 editor, key preview and stereo WAV use the same project renderer',()=>{
  const x=projectEngine(wasm,file)
  const pcm=x.render(1)
  assert.equal(pcm.length,88200)
  assert.ok(pcm.some(v=>Math.abs(v)>0.001))
  assert.ok(pcm.every(Number.isFinite))
  const wav=Buffer.from(projectWav(pcm))
  assert.deepEqual(Buffer.from(x.wav(1)), wav)
  assert.deepEqual(x.wav(1,18), projectWav(x.render(1,18)))
  assert.throws(()=>x.wav(601))
  assert.equal(wav.readUInt32LE(24),44100)
  assert.equal(wav.readUInt16LE(22),2)
  assert.equal(wav.length,44+2*pcm.length)
  assert.notDeepEqual(x.render(1,18),pcm)
  assert.deepEqual(x.render(1),pcm)
  const edited=x.edit(b=>{b[180]=88})
  assert.ok(inspectProject(edited))
  assert.notDeepEqual(projectEngine(wasm,edited).render(1),pcm)
  edited[5]^=1
  assert.throws(()=>projectEngine(wasm,edited))
})
