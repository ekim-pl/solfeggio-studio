import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { projectEngine, projectWav } from '../dist/projectAudio.js'
import { inspectProject } from '../dist/project.js'
import { keyPitches, keyLabel, scaleIds, scaleNames } from '../dist/keys.js'
import { cosmic } from '../dist/tuning.js'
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

test('FM-1 keyboard layouts, pitch pairs and SLP1 scale round trips',()=>{
  const ascending=[...cosmic].sort((a,b)=>a-b)
  assert.deepEqual(ascending,Array.from({length:20},(_,i)=>keyPitches(53+i,'COS-20')[0]))
  assert.equal(keyLabel(1,'COS-20',0),'Earth year · 136.1 Hz')
  assert.equal(keyLabel(5,'HAR-6',-1),'53.25 + 35.3175 Hz')
  assert.equal(keyPitches(52,'COS-20'),null)
  assert.equal(keyPitches(80,'HYB-6'),null)
  assert.equal(keyPitches(60,'unknown'),null)
  for(const name of scaleNames) {
    for(let oct=-1;oct<=1;oct++) {
      let last=0
      for(let midi=53;midi<=79;midi++) {
        const hz=keyPitches(midi,name,oct)
        assert.ok(hz[0]>last)
        last=hz[0]
        if(name.startsWith('HYB')||name.startsWith('HAR')) {
          assert.equal(hz.length,2)
          assert.equal(hz[0],keyPitches(midi,'SOL-'+name.at(-1),oct)[0])
        }
      }
    }
    const edited=projectEngine(wasm,file).edit((_,v)=>v.setUint32(48,scaleIds[name],true))
    const engine=projectEngine(wasm,edited)
    assert.equal(edited[48],scaleIds[name])
    assert.notDeepEqual(engine.render(1,18),engine.render(1))
  }
  assert.throws(()=>projectEngine(wasm,file).edit(b=>{b[48]=30}))
})
