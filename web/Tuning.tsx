import { useState } from 'react'
import { frequencies } from '../settings'
import { cosmic, forks, label, description, plain, shape, type Voice } from '../tuning'
import type { Studio } from '../presets'

const modes = ['Solfeggio', 'Cosmic', 'Hybrid', 'Harmonic']
const modeOf = (v: Voice) => (v.tone >= 3 ? 1 : v.tone ? v.tone + 1 : 0)
// Default fork index for each of the nine Cosmic tiles.
const defaults = [6, 3, 13, 9, 11, 10, 7, 12, 17]

export function Tuning({
  settings,
  patch,
}: {
  settings: Studio
  patch: (s: Partial<Studio>) => void
}) {
  const { tuning, solo, hz, selected } = settings
  const layers = tuning ?? frequencies.map(() => plain)
  const common =
    tuning && layers.every((v) => !v.tone)
      ? -1
      : layers.every((v) => modeOf(v) === modeOf(layers[0]))
        ? modeOf(layers[0])
        : -1
  const [focus, setFocus] = useState(0)
  const current = solo ? hz : selected.includes(focus) ? focus : selected[0]
  const i = frequencies.findIndex((n) => n === current)
  const v = layers[i]
  function update(changes: Partial<Voice>) {
    const next = layers.map((voice, k) => (i === k ? { ...voice, ...changes } : voice))
    patch({ tuning: next.some((x) => x.tone || shape(x)) ? next : undefined })
  }
  function apply(mode: number) {
    patch({
      tuning:
        mode === 0
          ? undefined
          : layers.map((_, k) => ({
              ...plain,
              tone: mode === 1 ? 3 + defaults[k] : mode - 1,
            })),
    })
  }
  function neptune() {
    patch({
      solo: false,
      hz: 528,
      selected: [174, 285, 396, 417, 528, 852],
      levels: { 174: 25, 285: 40, 396: 65, 417: 48, 528: 80, 852: 30 },
      tuning: frequencies.map((_, k) => (k < 4 ? { ...plain, tone: 14, octave: k - 2 } : plain)),
      mod: { ...settings.mod, enabled: false },
      overrides: {},
    })
    setFocus(528)
  }
  return (
    <div className="tuning">
      <div className="tuning-row">
        <label>
          All layers
          <select aria-label="Tuning mode" value={common} onChange={(e) => apply(+e.target.value)}>
            {common < 0 && (
              <option disabled value={-1}>
                Custom
              </option>
            )}
            {modes.map((name, k) => (
              <option key={name} value={k}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <button onClick={neptune} title="Load six layers with fixed pitch">
          Neptune 528
        </button>
      </div>
      <details key={common === 0 ? 'standard' : 'custom'} open={common !== 0}>
        <summary>Layer tuning · {label(current, tuning)} Hz</summary>
        <div className="tuning-fields">
          {!solo && (
            <label className="fork">
              Layer
              <select value={current} onChange={(e) => setFocus(+e.target.value)}>
                {selected.map((h) => (
                  <option key={h} value={h}>
                    {frequencies.findIndex((n) => n === h) + 1} · {label(h, tuning)} Hz
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="fork">
            Source
            <select value={v.tone} onChange={(e) => update({ tone: +e.target.value })}>
              <option value={0}>Solfeggio · {current} Hz</option>
              <option value={1}>Hybrid · nearest pitch</option>
              <option value={2}>Harmonic · nearest interval</option>
              {forks.map((name, k) => (
                <option key={name} value={3 + k}>
                  {name} · {cosmic[k]} Hz
                </option>
              ))}
            </select>
          </label>
          <label>
            Octave
            <select value={v.octave} onChange={(e) => update({ octave: +e.target.value })}>
              {[-2, -1, 0, 1, 2].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <label>
            Cents
            <select value={v.cents} onChange={(e) => update({ cents: +e.target.value })}>
              {[-5, -1, 0, 1, 5].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <label>
            Timbre
            <select value={+v.warm} onChange={(e) => update({ warm: !!+e.target.value })}>
              <option value="0">Sine</option>
              <option value="1">Warm</option>
            </select>
          </label>
        </div>
        <p>
          {description(i, v)} · {label(current, tuning)} Hz
        </p>
      </details>
    </div>
  )
}
