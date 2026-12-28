import { version } from '../package.json'
import { Tuning } from './Tuning'
import { label } from '../tuning'
import { Space } from './Space'
import { useState, useMemo, type CSSProperties } from 'react'
import { createRoot } from 'react-dom/client'
import * as Dialog from '@radix-ui/react-dialog'
import {
  AudioLines,
  Check,
  ChevronDown,
  CircleHelp,
  Download,
  Headphones,
  LoaderCircle,
  Moon,
  SlidersHorizontal,
  Sun,
  Shuffle,
  Waves,
  X,
} from 'lucide-react'
import '@fontsource-variable/manrope'
import './styles.css'
import { frequencies, bitrates, durations, loopPath, sampleRate, type Format } from '../settings'
import { exportName, mixPath, hasModulation, type Mix } from '../mix'
import { audioMix, initialStudio, type Studio, type Control } from '../presets'
import { Presets } from './Presets'
import { Hardware } from './Hardware'
import { Player } from './Player'
import { Offline } from './Offline'
import { colors, Rosette } from './Rosette'

function Help() {
  return (
    <Dialog.Root>
      <Dialog.Trigger className="help flex items-center gap-2" aria-label="How it works">
        <CircleHelp size={18} />
        <span>How it works</span>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="dialog">
          <Dialog.Title>How it works</Dialog.Title>
          <Dialog.Close aria-label="Close" className="close">
            <X size={20} />
          </Dialog.Close>
          <Dialog.Description>Build a loop from one or more sine tones.</Dialog.Description>
          <h3>1. Choose your tones</h3>
          <p>
            Use Solo for a single tone. In Mix, select tiles to add or remove tones. Switching to
            Solo preserves your mix. Channel levels affect the exported file. At high combined
            levels, the mixer reduces all channels proportionally.
          </p>
          <h3>2. Add pitch modulation</h3>
          <p>
            Depth sets the maximum pitch change in Hz. Randomize the seed or enter a number from 1
            to 9999 to repeat a pattern with the same settings. Select a frequency to adjust its
            depth, rate and seed or disable modulation for that tone. Choose Use shared settings to
            undo the override.
          </p>
          <h3>3. Preview your loop</h3>
          <p>
            Start at low volume. Toggle repeat with the two arrows. Preview volume only affects what
            you hear in the browser.
          </p>
          <h3>4. Save a preset</h3>
          <p>
            Open Presets, enter a name and select Save. Load restores your mix, modulation and
            export settings. A dot beside the name indicates unsaved changes.
          </p>
          <h3>5. Download your loop</h3>
          <p>
            Choose the length and format. MP3 keeps files small. Choose lossless WAV for editing or
            precise looping, as some players add a gap between MP3 repeats. Both formats use 48 kHz,
            in stereo when effects are enabled.
          </p>
          {browserEdition && (
            <p>
              Exports run on this device. The first MP3 download loads the{' '}
              <a className="underline" href="https://github.com/ekim-pl/solfeggio-studio#licensing">
                FFmpeg WebAssembly encoder
              </a>
              . WAV works without it.
            </p>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function depthLabel(value: Control) {
  return value.enabled ? '±' + (value.depth / 10).toLocaleString('en-US') + ' Hz' : 'Off'
}

type Patch = (settings: Partial<Studio>) => void

function Modulator({
  settings,
  patch,
  target,
  focus,
}: {
  settings: Studio
  patch: Patch
  target: number
  focus: (hz: number) => void
}) {
  const { solo, hz, selected, mod, overrides } = settings
  const tones = solo ? [hz] : selected
  const custom = overrides[target]
  const value = custom ?? mod
  const update = (changes: Partial<Control>) => {
    const next = { ...value, ...changes }
    if (target) patch({ overrides: { ...overrides, [target]: next } })
    else patch({ mod: next })
  }
  const [draft, setDraft] = useState<string>()
  const range = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 1 })
  return (
    <section className="panel modulation" id="modulation">
      <div className="section-head">
        <h2>
          <Waves />
          Pitch modulation
        </h2>
        <button
          role="switch"
          aria-checked={value.enabled}
          aria-label={target ? 'Modulation ' + target + ' Hz' : 'Shared modulation'}
          className="switch"
          onClick={() => update({ enabled: !value.enabled })}
        >
          <span />
        </button>
      </div>
      <div className="scopes" role="group" aria-label="Edit modulation">
        <button aria-pressed={!target} onClick={() => focus(0)}>
          Shared
        </button>
        {tones.map((n) => (
          <button
            key={n}
            aria-label={'Modulation for ' + label(n,settings.tuning) + ' Hz'}
            aria-pressed={target === n}
            onClick={() => focus(n)}
          >
            {label(n,settings.tuning)} Hz{overrides[n] && <i title="Custom settings" />}
          </button>
        ))}
      </div>
      {target !== 0 && (
        <div className="scope-info">
          <span>
            {custom ? 'Custom' : 'Shared'} ·{' '}
            {value.enabled
              ? settings.tuning ? depthLabel(value) : range(target - value.depth / 10) + '–' + range(target + value.depth / 10) + ' Hz'
              : 'fixed pitch'}
          </span>
          {custom && (
            <button
              onClick={() => {
                const next = { ...overrides }
                delete next[target]
                patch({ overrides: next })
              }}
            >
              Use shared settings
            </button>
          )}
        </div>
      )}
      {settings.fx?.mode === 'drone' && <p className="scope-info">Drone holds pitch steady.</p>}
      {(value.enabled || settings.fx?.mode === 'random') && (
        <div className="mod-options">
          {value.enabled && (
            <label className="block">
              <span className="flex justify-between">
                Depth <b>{depthLabel(value)}</b>
              </span>
              <input
                type="range"
                min="1"
                max="100"
                step="1"
                value={value.depth}
                aria-label="Modulation depth"
                aria-valuetext={value.depth / 10 + ' Hz'}
                style={fill(value.depth)}
                onChange={(e) => {
                  update({ depth: +e.target.value })
                }}
              />
            </label>
          )}
          <div className="selectors grid grid-cols-2 gap-4">
            {value.enabled && (
              <label>
                Change rate
                <span>
                  <select
                    value={value.stepMs}
                    onChange={(e) => update({ stepMs: +e.target.value })}
                  >
                    <option value="5000">Very slow</option>
                    <option value="2000">Slow</option>
                    <option value="1000">Medium</option>
                    <option value="500">Fast</option>
                  </select>
                  <ChevronDown />
                </span>
              </label>
            )}
            <div className="variant-field">
              <label htmlFor="seed">Seed</label>
              <span className="variant">
                <input
                  id="seed"
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  value={draft ?? value.seed}
                  aria-label="Modulation seed"
                  onChange={(e) => {
                    const next = e.target.value
                    if (!/^\d{0,4}$/.test(next)) return
                    setDraft(next)
                    if (+next > 0) update({ seed: +next })
                  }}
                  onBlur={() => setDraft(undefined)}
                />
                <button
                  type="button"
                  aria-label="Randomize seed"
                  title="Randomize seed"
                  onClick={() => {
                    const next = 1 + ((value.seed + Math.floor(Math.random() * 9998)) % 9999)
                    setDraft(undefined)
                    update({ seed: next })
                  }}
                >
                  <Shuffle />
                </button>
              </span>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}

function fill(level: number) {
  return { '--fill': level + '%' } as CSSProperties
}

const browserEdition = import.meta.env.MODE === 'pages'

function ExportPanel({ mix, settings, patch }: { mix: Mix; settings: Studio; patch: Patch }) {
  const { seconds, format, kbps } = settings
  const [job, setJob] = useState<AbortController>()
  const busy = !!job
  const [progress, setProgress] = useState({ label: 'Preparing', percent: 0 })
  const [error, setError] = useState('')
  const bytes = seconds * (format === 'mp3' ? kbps * 125 : sampleRate * (mix.fx ? 4 : 2))
  const size =
    bytes < 1000000
      ? Math.round(bytes / 1000) + ' KB'
      : (bytes / 1000000).toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' MB'
  async function download() {
    const controller = new AbortController()
    setJob(controller)
    setProgress({ label: 'Preparing', percent: 0 })
    setError('')
    try {
      const active = frequencies.filter((_, i) => mix.levels[i] > 0)
      let filename = exportName(mix, seconds, format, kbps)
      let blob: Blob
      if (import.meta.env.MODE === 'pages') {
        const { browserExport } = await import('./browserExport')
        blob = await browserExport(mix, seconds, format, kbps, controller.signal, (label, percent) =>
          setProgress({ label, percent: Math.floor(percent) }),
        )
      } else {
        const single = !mix.fx && active.length === 1 && mix.levels.includes(100) && !hasModulation(mix)
        const result = await fetch(
          single ? loopPath(active[0], seconds, format, kbps) : mixPath(mix, seconds, format, kbps),
          {
            signal: AbortSignal.timeout(60000),
          },
        )
        if (!result.ok) {
          const { error } = await result.json()
          setError(error || 'Could not download the file.')
          return
        }
        blob = await result.blob()
        filename =
          result.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1] ?? filename
      }
      controller.signal.throwIfAborted()
      if (!blob.type.startsWith('audio/') || !blob.size) throw Error()
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = filename
      document.body.append(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(a.href), 30000)
    } catch {
      if (!controller.signal.aborted)
        setError(
          browserEdition
            ? 'Local export failed. Try a shorter loop or WAV.'
            : 'Download failed. Please try again.',
        )
    } finally {
      setJob(undefined)
    }
  }
  return (
    <section className="panel export">
      <h2>
        <SlidersHorizontal />
        Export settings
      </h2>
      <fieldset disabled={busy}>
        <legend>Loop length</legend>
        <div className="durations grid grid-cols-4">
          {durations.map((n) => (
            <button key={n} aria-pressed={seconds === n} onClick={() => patch({ seconds: n })}>
              {n < 60 ? n + ' s' : n / 60 + ' min'}
            </button>
          ))}
        </div>
        <div className="selectors grid grid-cols-2 gap-4">
          <label>
            Format
            <span>
              <select value={format} onChange={(e) => patch({ format: e.target.value as Format })}>
                <option value="mp3">MP3</option>
                <option value="wav">WAV</option>
              </select>
              <ChevronDown />
            </span>
          </label>
          <label>
            {format === 'mp3' ? 'Bitrate' : 'Bit depth'}
            <span>
              {format === 'mp3' ? (
                <>
                  <select value={kbps} onChange={(e) => patch({ kbps: Number(e.target.value) })}>
                    {bitrates.map((k) => (
                      <option key={k} value={k}>
                        {k} kbps
                      </option>
                    ))}
                  </select>
                  <ChevronDown />
                </>
              ) : (
                <strong>16-bit</strong>
              )}
            </span>
          </label>
        </div>
        <button
          disabled={!mix.levels.some(Boolean)}
          className="download flex items-center justify-center gap-2.5"
          onClick={download}
        >
          {busy ? (
            <>
              <LoaderCircle className="animate-spin" size={19} />
              {browserEdition ? progress.label + '…' : 'Preparing…'}
            </>
          ) : (
            <>
              <Download size={19} />
              Download {format.toUpperCase()}
              <span>~{size}</span>
            </>
          )}
        </button>
      </fieldset>
      {browserEdition && job && (
        <div className="export-progress">
          <progress aria-label="Export progress" max="100" value={progress.percent} />
          <span>{progress.percent}%</span>
          <button onClick={() => job.abort()}>Cancel</button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  )
}

function App() {
  const [dark, setDark] = useState(() => {
    try {
      return localStorage.getItem('theme') === 'dark'
    } catch {
      return false
    }
  })
  const [settings, setSettings] = useState(initialStudio)
  const { solo, hz, selected, levels, seconds, overrides, mod } = settings
  const [target, setTarget] = useState(0)
  const patch: Patch = (values) => setSettings((prev) => ({ ...prev, ...values }))
  const mix = useMemo(() => audioMix(settings), [settings])
  function choose(n: number) {
    if (solo) {
      patch({ hz: n })
      setTarget(0)
      return
    }
    if (selected.includes(n)) {
      if (selected.length === 1) return
      if (target === n) setTarget(0)
      patch({ selected: selected.filter((v) => v !== n) })
    } else patch({ selected: [...selected, n] })
  }
  return (
    <div className="page" data-dark={dark}>
      <header>
        <div className="wrap flex items-center justify-between">
          <div className="brand flex items-center">
            <img width="37" height="37" src={import.meta.env.BASE_URL + 'mark.svg'} alt="" />
            Solfeggio<h1>Loop generator</h1>
          </div>
          <div className="actions flex items-center">
            <Hardware
              settings={settings}
              load={(s) => {
                setTarget(0)
                setSettings(s)
              }}
            />
            <Presets
              settings={settings}
              load={(preset) => {
                setTarget(0)
                setSettings(preset)
              }}
            />
            <Help />
            <button
              className="theme grid place-items-center"
              aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
              onClick={() => {
                try {
                  localStorage.setItem('theme', dark ? 'light' : 'dark')
                } catch {
                  /* Session-only theme. */
                }
                setDark(!dark)
              }}
            >
              {dark ? <Sun size={19} /> : <Moon size={19} />}
            </button>
          </div>
        </div>
      </header>
      <main className="wrap">
        <Player mix={mix} seconds={seconds} />
        {browserEdition && <Offline />}
        <div className="panels grid">
          <section className="panel options">
            <div className="section-head">
              <h2>
                <AudioLines />
                Frequencies
              </h2>
              <div className="modes" role="group" aria-label="Mode">
                <button
                  aria-pressed={solo}
                  onClick={() => {
                    patch({ solo: true })
                    setTarget(0)
                  }}
                >
                  Solo
                </button>
                <button
                  aria-pressed={!solo}
                  onClick={() => {
                    setTarget(0)
                    patch(
                      selected.length
                        ? { solo: false }
                        : { solo: false, selected: [hz], levels: { [hz]: 100 } },
                    )
                  }}
                >
                  Mix
                </button>
              </div>
            </div>
            <Tuning settings={settings} patch={changes => {
              if (changes.selected) setTarget(0)
              patch(changes)
            }} />
            <div className="tones grid grid-cols-3">
              {frequencies.map((n, i) => (
                <button
                  key={n}
                  aria-pressed={solo ? hz === n : selected.includes(n)}
                  className="relative flex items-center justify-center"
                  onClick={() => choose(n)}
                >
                  <Rosette index={i} />
                  <span className={label(n,settings.tuning).length > 5 ? 'pitch-pair' : undefined}>
                    {label(n,settings.tuning)} <small>Hz</small>
                  </span>
                  {(solo ? hz === n : selected.includes(n)) && (
                    <i className="grid place-items-center">
                      <Check size={10} strokeWidth={3.5} />
                    </i>
                  )}
                </button>
              ))}
            </div>
            {!solo && (
              <div className="channels">
                <h3>Channel levels</h3>
                {selected.map((n) => {
                  const amount = levels[n] ?? 70
                  return (
                    <div className="channel" key={n}>
                      <span>
                        <i
                          style={{
                            background:
                              colors[frequencies.indexOf(n as (typeof frequencies)[number])],
                          }}
                        />
                        <span className="pitch-label">{label(n,settings.tuning)} Hz</span>
                      </span>
                      <input
                        type="range"
                        value={amount}
                        aria-label={'Volume for ' + label(n,settings.tuning) + ' Hz'}
                        min={0}
                        max={100}
                        aria-valuetext={amount + '%'}
                        style={fill(amount)}
                        onChange={(e) => patch({ levels: { ...levels, [n]: +e.target.value } })}
                      />
                      <b>{amount}%</b>
                      <button
                        className="mod-link"
                        aria-label={'Edit modulation for ' + label(n,settings.tuning) + ' Hz'}
                        title="Edit modulation"
                        data-custom={Boolean(overrides[n])}
                        onClick={() => {
                          setTarget(n)
                          document
                            .getElementById('modulation')
                            ?.scrollIntoView({ block: 'nearest' })
                        }}
                      >
                        <Waves size={14} />
                        {depthLabel(overrides[n] ?? mod)}
                      </button>
                    </div>
                  )
                })}
                {!mix.levels.some(Boolean) && <p role="status">Turn up at least one channel.</p>}
              </div>
            )}
          </section>
          <div className="right-stack">
            <Modulator settings={settings} patch={patch} target={target} focus={setTarget} />
            <Space settings={settings} patch={patch} />
            <ExportPanel mix={mix} settings={settings} patch={patch} />
          </div>
        </div>
        <footer className="flex items-center justify-center gap-2">
          <Headphones size={16} />
          Start listening at a low volume. <small>v{version}</small>
        </footer>
      </main>
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
