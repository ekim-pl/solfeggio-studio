// SPDX-License-Identifier: MIT
import { useState } from 'react'
import { currentPattern, laneSteps, loopAt, score } from '../composer'
import { frequencies } from '../settings'
import { drums, divisions, directions } from '../rhythm'

type Props = {
  b: Uint8Array
  edit: (fn: (a: Uint8Array, v: DataView) => void) => void
  heads: number[]
  running: boolean
  armed: boolean
  pitch: (key: number) => string
  snapshot: () => void
  undo?: () => void
}
const patterns = ['A','B','C','D']
const tones = frequencies.map(hz => hz + ' Hz')
const labels = [...tones, ...drums, 'Keys']
const range = (n: number) => Array.from({length: n}, (_, i) => i + 1)

export function ScoreEditor({ b, edit, heads, running, armed, pitch, snapshot, undo }: Props) {
  const [lane, select] = useState(4)
  const [step, cursor] = useState(0)
  const selected = b[score+4], count = b[score+6], base = currentPattern(b)
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const local = view.getUint16(base + 918, true)
  const keys = lane === 9
  const at = laneSteps(b, lane)
  const length = keys ? base + 916 : at + 64
  const loop = loopAt(b)
  const chord = (j: number) => view.getUint32(loop + j*4, true)
  const page = step >> 4
  const set = (offset: number, value: number) => edit(a => { a[offset] = value })
  const head = keys ? Math.floor(heads[17]/24) % b[length] : heads[lane + 6]
  function choice(name: string, offset: number, options: readonly (string | number)[], first=0, disabled=false) {
    return <label>{name}<select disabled={disabled} value={b[offset]} onChange={e => set(offset, +e.target.value)}>
      {options.map((label, i) => <option key={i} value={first+i}>{label}</option>)}
    </select></label>
  }
  return <section className="score-editor" aria-label="Score">
    <div className="composer-title">
      <strong>Pattern</strong>
      {patterns.map((name,i) => <button key={i} aria-label={'Pattern '+name} disabled={armed}
        aria-pressed={selected === i} aria-current={heads[15] === i ? 'step' : undefined}
        onClick={() => set(score+4,i)}>{name}</button>)}
      <output>{count ? 'Chain · '+count : running && selected !== heads[15] ? 'Next bar' : 'Manual'}</output>
    </div>
    <div className="project-fields">
      <label>Sequence<select value={lane} onChange={e => {select(+e.target.value);cursor(0)}}>
        {[...tones,'Key loop'].map((name,i) => <option key={i} value={i}>{name}</option>)}
      </select></label>
      {choice('Loop steps', length, range(64), 1, armed)}
      <label>Quantize<select disabled={armed} value={b[score+5]} onChange={e => set(score+5,+e.target.value)}>
        {[1,2,4].map(q => <option key={q} value={q}>1/{16/q}</option>)}
      </select></label>
      {!keys && <>
        {choice('Steps / beat', at+65, divisions)}
        {choice('Motion', at+66, directions)}
        {choice('Gate %', at+67, ['Continuous',...range(100)])}
        {choice('Level · step '+(step+1), at+step, [0,...range(100)])}
      </>}
      <label>Page<select value={page} onChange={e => cursor(+e.target.value*16)}>
        {[0,1,2,3].map(p => <option key={p} value={p}>{p*16+1}–{p*16+16}</option>)}
      </select></label>
    </div>
    <div className="score-grid">
      {range(16).map(n => {
        const j = page*16+n-1
        return <button key={j} aria-label={'Sequence step '+(j+1)} disabled={j>=b[length]}
          aria-pressed={keys ? !!chord(j) : !!b[at+j]} data-selected={step===j}
          aria-current={heads[15]===selected && head===j?'step':undefined}
          onClick={() => {
            cursor(j)
            if (!keys) edit(a => { a[at+j]=a[at+j]?0:100; a[at+67] ||= 85 })
          }}>{j+1}</button>
      })}
    </div>
    {!keys && <small>{b[84+lane*6]&1?'':'Enable this tone in the mixer. '}Step buttons toggle the tone. Set Gate to Continuous to bypass.</small>}
    {keys && <details>
      <summary>Chord · step {step+1}</summary>
      <div className="score-grid chord">{range(27).map(n => <button key={n}
        title={pitch(n-1)} aria-label={'Chord key '+n} disabled={armed || step>=b[length]}
        aria-pressed={!!(chord(step)&(1<<(n-1)))} onClick={() => {
          snapshot()
          edit((_,d) => d.setUint32(loop+step*4,chord(step)^(1<<(n-1)),true))
        }}>{n}</button>)}</div>
    </details>}
    <div className="composer-title">
      <output>{range(b[base+916]).filter(i=>chord(i-1)).length} steps with notes</output>
      <button disabled={armed || !undo} onClick={undo}>Undo take</button>
      <button disabled={armed} onClick={()=>{snapshot();edit(a=>a.fill(0,loop,loop+256))}}>Clear notes</button>
    </div>
    <details>
      <summary>Pattern {patterns[selected]} · track mutes</summary>
      <div className="score-grid mutes">{labels.map((name,i) => <button key={name}
        aria-pressed={!!(local & (1<<i))} onClick={()=>edit((_,d)=>d.setUint16(base+918,local^(1<<i),true))}>{name}</button>)}</div>
    </details>
    <details>
      <summary>Arrangement · {count ? count+' parts' : 'manual launch'}</summary>
      <div className="project-fields">
        {choice('Parts', score+6, ['Manual',...range(16)],0,running)}
        {choice('End', score+7, ['Stop','Loop'],0,running)}
      </div>
      {range(count).map(n => <div key={n} className="composer-title" data-playing={heads[16]===n-1}>
        <strong>Part {n}</strong>
        {choice('Pattern '+n, score+8+(n-1)*2, patterns,0,running)}
        {choice('Bars '+n, score+9+(n-1)*2, range(16),1,running)}
      </div>)}
      <small>Stop to edit the chain. Choose Manual to overdub or launch a pattern on the next bar.</small>
    </details>
  </section>
}
