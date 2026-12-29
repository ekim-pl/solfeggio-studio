// SPDX-License-Identifier: MIT
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { keyLabel, keyTimbres, scaleIds, scaleNames } from '../keys'
import { drums } from '../rhythm'
import { pitches, unpack } from '../tuning'
import { ScoreEditor } from './ScoreEditor'
import { currentPattern, loopAt, drumOn, toggleDrum, scoreMode, score, laneOffset, levelOffset, muteOffset, soloOffset, toneOffset } from '../composer'
import processor from './composer-worklet.js?raw'
import { frequencies } from '../settings'

type Props = {
  bytes: Uint8Array
  module: WebAssembly.Module
  edit: (fn: (b: Uint8Array, v: DataView) => void) => void
  focus: (track: number) => void
  overdub: (key: number, start: number, end: number) => void
}
const shortcuts = 'zxcvbnm,./asdfghjklqwertyui'
const fill = (level: number) => ({ '--fill': level + '%' } as CSSProperties)
const tracks = [...frequencies.map(hz => hz + ' Hz'), ...drums, 'Live keys']

function useTransport(bytes: Uint8Array, module: WebAssembly.Module, overdub: Props['overdub']) {
  const session = useRef<{ context: AudioContext; node?: AudioWorkletNode } | null>(null)
  const latest = useRef(bytes)
  const [heads, setHeads] = useState<number[]>([])
  const [running, setRunning] = useState(false)
  const [error, fail] = useState('')
  const [held, setHeld] = useState<number[]>([])
  const notes = useRef(new Map<string, number>())

  const [armed, arm] = useState(false)
  const recording = useRef(false)
  const tick = useRef(0)
  const starts = useRef(new Map<number, number>())
  const capture = useRef(overdub)
  useEffect(() => { capture.current = overdub }, [overdub])
  const finish = useCallback(() => {
    for (const [key, start] of starts.current) capture.current(key, start, tick.current)
    starts.current.clear()
    recording.current = false
    arm(false)
  }, [])
  const stop = useCallback(() => {
    finish()
    tick.current = 0
    const current = session.current
    session.current = null
    current?.node?.disconnect()
    current?.node?.port.close()
    if (current) void current.context.close()
    notes.current.clear()
    setHeld([])
    setHeads([])
    setRunning(false)
  }, [finish])

  useEffect(() => stop, [stop])
  useEffect(() => {
    latest.current = bytes
    session.current?.node?.port.postMessage({ bytes })
  }, [bytes])

  async function start() {
    if (session.current) return
    fail('')
    let context: AudioContext | undefined
    try {
      context = new AudioContext({ sampleRate: 44100, latencyHint: 'interactive' })
      session.current = { context }
      setRunning(true)
      // Bundle the processor so the installed PWA can start it offline.
      const url = URL.createObjectURL(new Blob([processor], { type: 'text/javascript' }))
      try {
        await Promise.all([context.resume(), context.audioWorklet.addModule(url)])
      } finally { URL.revokeObjectURL(url) }
      if (session.current?.context !== context) return
      const node = new AudioWorkletNode(context, 'sol-composer', {
        numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2],
        processorOptions: { module, bytes: latest.current },
      })
      session.current.node = node
      node.onprocessorerror = () => {
        if (session.current?.node === node) { stop(); fail('Cannot run the audio engine.') }
      }
      node.port.onmessage = ({ data }) => {
        if (session.current?.node !== node) return
        if (data.error) { stop(); fail(data.error) }
        else if (data.ended) stop()
        else {
          tick.current = data.heads[17]
          setHeads(data.heads)
        }
      }
      node.connect(context.destination)
    } catch (e) {
      if (session.current?.context === context) { stop(); fail(String(e)) }
    }
  }

  // A touch and a computer key can hold the same degree simultaneously.
  const gate = useCallback((source: string, key?: number) => {
    const port = session.current?.node?.port
    if (!port) return
    const active = notes.current
    const old = active.get(source)
    if (old === key) return
    active.delete(source)
    const sounding = new Set(active.values())
    if (old !== undefined && !sounding.has(old)) {
      port.postMessage({ key: old, on: false })
      const start = starts.current.get(old)
      if (start !== undefined) capture.current(old, start, tick.current)
      starts.current.delete(old)
    }
    if (key !== undefined) {
      if (!sounding.has(key)) {
        port.postMessage({ key, on: true })
        if (recording.current) starts.current.set(key, tick.current)
      }
      active.set(source, key)
    }
    setHeld([...new Set(active.values())])
  }, [])

  useEffect(() => {
    if (!running) return
    const down = (e: KeyboardEvent) => {
      if (e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.target instanceof HTMLInputElement ||
          e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) return
      const i = shortcuts.indexOf(e.key.toLowerCase())
      if (i >= 0) { e.preventDefault(); gate(e.code, i) }
    }
    const up = (e: KeyboardEvent) => gate(e.code)
    const release = () => { for (const id of notes.current.keys()) gate(id) }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', release)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', release)
    }
  }, [running, gate])
  function record() {
    if (armed) { finish(); return }
    recording.current = true
    arm(true)
    if (!running) void start()
  }
  return { start, stop, running, heads, error, gate, held, armed, record }
}

export function Composer({ bytes: b, module, edit, focus, overdub }: Props) {
  const { running, start, stop, heads, error, held, gate, armed, record } = useTransport(b, module, overdub)
  const enabledScore = b[16] === scoreMode
  const [undo, remember] = useState<{ at:number; bytes:Uint8Array }>()
  function snapshot() {
    const at = loopAt(b)
    remember({ at, bytes: b.slice(at, at + 256) })
  }
  const [page, setPage] = useState(0)
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const scale = scaleNames.find(name => scaleIds[name] === b[48])!
  const pitch = (index: number) => keyLabel(index, scale, view.getInt32(80, true))
  const muted = view.getUint32(muteOffset, true), soloed = view.getUint32(soloOffset, true)
  const toggle = (at: number, bit: number) => edit((_, d) => d.setUint32(at, d.getUint32(at, true) ^ bit, true))

  return <section className="composer" aria-label="Composer">
    <div className="composer-bar">
      <strong>COMPOSER</strong>
      <span>{view.getUint32(36, true)} BPM</span>
      {enabledScore && <button aria-pressed={armed}
        disabled={!!b[score+6] || (running && heads[15] !== b[score+4])}
        onClick={() => { if (!armed) snapshot(); record() }}>{armed ? 'Finish take' : 'Overdub'}</button>}
      <button className="primary" onClick={running ? stop : start}>{running ? 'Stop mix' : 'Play mix'}</button>
    </div>
    {error && <p role="alert">{error}</p>}
    <div className="composer-title"><button onClick={() => focus(15)}>Live · {scale} · {keyTimbres[b[60]]}</button>
      <output>{held.length ? pitch(held[held.length - 1]) : running ? 'Touch or type to play' : 'Play mix to use the keys'}</output>
    </div>
    <div className="composer-keys">
      {[...shortcuts].map((letter, i) => <button key={i} title={pitch(i)} aria-label={'Key ' + (i + 1) + ' · ' + pitch(i)}
        disabled={!heads.length} aria-pressed={held.includes(i)}
        onPointerDown={e => {
          e.currentTarget.setPointerCapture(e.pointerId)
          gate('touch' + e.pointerId, i)
        }}
        onPointerUp={e => gate('touch' + e.pointerId)}
        onPointerCancel={e => gate('touch' + e.pointerId)}
        onLostPointerCapture={e => gate('touch' + e.pointerId)}
        onKeyDown={e => { if (e.key === ' ' || e.key === 'Enter') gate('button' + i, i) }}
        onKeyUp={() => gate('button' + i)} onBlur={() => gate('button' + i)}
      >{letter.toUpperCase()}</button>)}
    </div>
    {enabledScore ? <ScoreEditor b={b} edit={edit} heads={heads} running={running} armed={armed}
      pitch={pitch} snapshot={snapshot}
      undo={undo?.at === loopAt(b) ? () => { edit(a => a.set(undo.bytes, undo.at)); remember(undefined) } : undefined}/>
      : <small>This legacy take exceeds 512 events. Open a new project to sequence tones or record keys.</small>}
    <div className="composer-title">
      <strong>Beat</strong>
      <label>Steps<select value={page} onChange={e => setPage(+e.target.value)}>
        {[0,1,2,3].map(p => <option key={p} value={p}>{p * 16 + 1}–{p * 16 + 16}</option>)}
      </select></label>
      <label>Intensity<input type="range" min="0" max="100" value={b[5741]} style={fill(b[5741])}
        onChange={e => edit(a => { a[5741] = +e.target.value })}/></label>
    </div>
    {drums.map((name, i) => {
      const lane = laneOffset(i)
      return <div key={name} className="composer-lane">
        <button onClick={() => focus(9 + i)}>{name}</button>
        {Array.from({ length: 16 }, (_, j) => {
          const step = page * 16 + j
          return <button key={j} aria-label={name + ' step ' + (step + 1)}
            aria-current={heads[i] === step ? 'step' : undefined}
            aria-pressed={drumOn(b,i,step)} disabled={step >= b[lane + 448]}
            onClick={() => edit(a => toggleDrum(a,i,step))}/>
        })}
      </div>
    })}
    <div className="composer-title"><strong>Mixer</strong><small>M mute · S solo · select a track to edit</small></div>
    <div className="composer-mixer">
      {tracks.map((name, i) => {
        const at = levelOffset(i), bit = 1 << i, tone = i < 9
        const enabled = !tone || !!(b[toneOffset(i)] & 1)
        const localMute = enabledScore && (view.getUint16(currentPattern(b)+918,true) & bit)
        const audible = enabled && !localMute && !(muted & bit) && (!soloed || !!(soloed & bit))
        const hz = tone && pitches(i, unpack(b[toneOffset(i)+3] >> 2, b[toneOffset(i)] >> 1))
        return <div className="composer-track" key={name} data-audible={audible}>
          {tone ? <button aria-pressed={enabled}
            disabled={enabled && !frequencies.some((_, j) => i !== j && (b[toneOffset(j)] & 1))}
            title="Keep one tone enabled. Use mute for silence." aria-label={'Enable ' + name}
            onClick={() => edit(a => { a[toneOffset(i)] ^= 1 })}>{enabled ? '●' : '○'}</button> : <span/>}
          <button onClick={() => focus(i)} title={hz ? hz.join(' + ') + ' Hz' : name}>{hz ? +hz[0].toFixed(2) + ' Hz' : name}</button>
          <input type="range" aria-label={name + ' level'} min="0" max="100" value={b[at]} style={fill(b[at])}
            onChange={e => edit(a => { a[at] = +e.target.value })}/>
          <span>{b[at]}</span>
          <button aria-label={'Mute ' + name} aria-pressed={!!(muted & bit)} onClick={() => toggle(muteOffset, bit)}>M</button>
          <button aria-label={'Solo ' + name} aria-pressed={!!(soloed & bit)} onClick={() => toggle(soloOffset, bit)}>S</button>
        </div>
      })}
    </div>
    <small>Save stores patterns, beat and recorded notes. FM-1 sequencer projects require firmware 0.5.3 or later.</small>
  </section>
}
