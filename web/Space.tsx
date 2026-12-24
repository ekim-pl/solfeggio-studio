import { SlidersHorizontal } from 'lucide-react'
import { flat, type Effects } from '../effects'
import type { Studio } from '../presets'
import { frequencies } from '../settings'

const knobs = [
  ['motion', 'Motion'],
  ['speed', 'Speed'],
  ['noise', 'Noise'],
  ['color', 'Color'],
  ['delay', 'Delay'],
  ['feedback', 'Feedback'],
  ['reverb', 'Reverb'],
  ['decay', 'Decay'],
] as const

export function Space({
  settings,
  patch,
}: {
  settings: Studio
  patch: (s: Partial<Studio>) => void
}) {
  const { fx } = settings
  const active = settings.solo ? [settings.hz] : settings.selected
  function adjust(p: Partial<Effects>) {
    if (fx) patch({ fx: { ...fx, ...p } })
  }
  return (
    <section className="panel stereo">
      <div className="section-head">
        <h2>
          <SlidersHorizontal />
          Stereo effects
        </h2>
        <button
          role="switch"
          aria-label="Stereo effects"
          aria-checked={!!fx}
          className="switch"
          onClick={() => patch({ fx: fx ? undefined : flat() })}
        >
          <span />
        </button>
      </div>
      {fx && (
        <>
          <div className="dials">
            {knobs.map(([key, label]) => (
              <label key={key}>
                {label} <b>{fx[key]}</b>
                <input
                  type="range"
                  min="0"
                  max="100"
                  aria-label={label}
                  value={fx[key]}
                  onChange={(e) => adjust({ [key]: +e.target.value })}
                />
              </label>
            ))}
          </div>
          <h3>Pan per tone</h3>
          {frequencies.map(
            (hz, i) =>
              active.includes(hz) && (
                <label key={hz} className="pan">
                  {hz} Hz
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={fx.pan[i]}
                    aria-label={'Pan for ' + hz + ' Hz'}
                    onChange={(e) =>
                      adjust({ pan: fx.pan.map((v, k) => (i === k ? +e.target.value : v)) })
                    }
                  />
                  <b>
                    {fx.pan[i] === 50
                      ? 'C'
                      : (fx.pan[i] < 50 ? 'L' : 'R') + Math.abs(fx.pan[i] - 50) * 2}
                  </b>
                </label>
              ),
          )}
          <h3>FM-1 session</h3>
          <div className="dials">
            <label>
              Timer
              <select value={fx.session} onChange={(e) => adjust({ session: +e.target.value })}>
                {[0, 1, 5, 15, 30, 60].map((n, i) => (
                  <option key={i} value={i}>
                    {n ? n + ' min' : 'Off'}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Fade <b>{fx.fade} s</b>
              <input
                type="range"
                aria-label="Session fade"
                min="0"
                max="30"
                value={fx.fade}
                onChange={(e) => adjust({ fade: +e.target.value })}
              />
            </label>
          </div>
          <p>
            Timer and fade apply on the FM-1. Stereo preview restarts after edits. Switching effects
            off clears these settings.
          </p>
        </>
      )}
    </section>
  )
}
