import { Projects } from "./Projects"
import { bankFile, parseBank, transferBank } from '../bank'
import { useEffect, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { Cable, Download, RefreshCw, Upload, X } from 'lucide-react'
import {
  requestOutputStatus,
  requestSessionReport,
  requestDiagnostics,
  transact,
  getFrame,
  selectPair,
  setFrame,
  type Pair,
} from '../link'
import type { Studio } from '../presets'

type Session = { controller: AbortController; pair?: Pair; revision?: number; synced?: string }

// PLAT_BTA_* values, independent of the selected output.
const bluetoothStates = [
  'Off', 'Scanning', 'Devices found', 'No devices', 'Connecting', 'Pairing',
  'Setting up', 'Connected', 'Refused', 'No saved device', 'Connection failed', 'Ready',
]

type OutputSnapshot = Awaited<ReturnType<typeof requestOutputStatus>> & { time: string }

function OutputDetails({ snapshot }: { snapshot: OutputSnapshot }) {
  return (
    <>
      <dl className="output-details">
        <div><dt>Audio route</dt><dd>{snapshot.bluetoothOutput ? 'Bluetooth' : 'Local FM-1'}</dd></div>
        <div><dt>Playback</dt><dd>{snapshot.playing ? 'Playing' : 'Stopped'}</dd></div>
        <div><dt>Bluetooth link</dt><dd>{bluetoothStates[snapshot.state]}</dd></div>
        <div><dt>Auto-connect</dt><dd>{snapshot.autoConnect ? 'On' : 'Off'}</dd></div>
        <div><dt>Big Screen</dt><dd>{snapshot.control ? 'Control' : snapshot.view ? 'View' : 'Off'}</dd></div>
        <div><dt>DASH</dt><dd>{snapshot.dash ? 'On' : 'Off'}</dd></div>
      </dl>
      <p>Snapshot at {snapshot.time}. Refresh after changing the FM-1.</p>
    </>
  )
}

// Only compare the effective payload. JSON-only edits do not belong on the wire.
function signature(s: Studio) {
  return setFrame(s, 0, 0).slice(9, 84).join(',')
}

export function Hardware({ settings, load }: { settings: Studio; load: (s: Studio) => void }) {
  const session = useRef<Session | null>(null)
  const latest = useRef(settings)
  latest.current = settings
  const [live, setLive] = useState(false)
  const [open, setOpen] = useState(false)
  const [ready, setReady] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const sequence = useRef(0)
  const [connected, setConnected] = useState(false)
  const [busy, setBusy] = useState(false)
  const [snapshot, setSnapshot] = useState<OutputSnapshot>()
  const [outputError, setOutputError] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [ports, setPorts] = useState<{inputs: MIDIInput[], outputs: MIDIOutput[]}>()
  const [inputId, setInputId] = useState('')
  const [outputId, setOutputId] = useState('')
  const supported = typeof navigator.requestMIDIAccess === 'function'

  function disconnect(reason = '') {
    const current = session.current
    session.current = null
    current?.controller.abort()
    if (reason) setOpen(true)
    if (current?.pair) {
      void current.pair.input.close().catch(() => {})
      void current.pair.output.close().catch(() => {})
    }
    setSnapshot(undefined)
    setOutputError('')
    setLive(false)
    setReady(false)
    setConnected(false)
    setBusy(false)
    setMessage('')
    setError(reason)
  }

  function download(blob: Blob, name: string) {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 30000)
  }

  async function deviceAction(
    action: 'backup' | 'restore' | 'diagnostics' | 'session' | 'output',
    file?: File,
  ) {
    const current = session.current
    if (!current?.pair || busy || live) return
    const signal = current.controller.signal
    setBusy(true)
    setMessage('')
    setError('')
    try {
      if (action === 'output') {
        setSnapshot(undefined)
        setOutputError('')
        const report = await requestOutputStatus(current.pair, ++sequence.current & 127, signal)
        if (!signal.aborted) setSnapshot({ ...report, time: new Date().toLocaleTimeString() })
        return
      }
      if (action === 'session') {
        const report = await requestSessionReport(current.pair, ++sequence.current & 127, signal)
        if (signal.aborted) return
        if (!report.activeBlocks) throw Error('No session data. Press PLAY on the FM-1 first.')
        const json = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' })
        download(json, 'SOL-1-' + report.build + '-play-' + report.playNumber + '.json')
        setMessage(
          `${report.playing ? 'Snapshot' : 'Session'} saved. ${Math.floor(report.activeFrames / 44100)} s, ${report.overBudget} over budget, ${report.xruns} xruns, ${report.usbInErrors + report.usbOutErrors} USB errors.`,
        )
        return
      }
      if (action === 'diagnostics') {
        const report = await requestDiagnostics(current.pair, ++sequence.current & 127, signal)
        if (signal.aborted) return
        const json = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' })
        download(json, 'SOL-1-' + report.build + '-' + report.uptimeMs + '.json')
        setMessage(
          `Diagnostics saved. ${report.activeBlocks} blocks, ${report.overBudget} over budget, ${report.xruns} xruns.`,
        )
        return
      }
      if (file && file.size !== 2700) throw Error('Choose a SOL-1 bank backup.')
      const upload = file ? parseBank(new Uint8Array(await file.arrayBuffer())) : undefined
      const result = await transferBank(
        current.pair,
        () => ++sequence.current & 127,
        signal,
        upload,
      )
      if (signal.aborted) return
      if (file) {
        disconnect()
        setMessage(
          'Bank staged. Within 20 seconds, press SEL then SAVE on the stopped FM-1 to replace all 32 slots. HOME cancels.',
        )
      } else {
        download(
          new Blob([bankFile(result)]),
          'SOL-1-' + new Date().toISOString().slice(0, 10) + '.solbank',
        )
        setMessage('Saved a backup of all 32 user slots.')
      }
    } catch (e) {
      if (!signal.aborted) {
        const reason = e instanceof Error ? e.message : 'Device request failed.'
        if (action === 'output') setOutputError(reason)
        else setError(reason)
      }
    } finally {
      if (!signal.aborted) setBusy(false)
    }
  }

  async function transfer(action: 'connect' | 'send' | 'read') {
    if (busy || live) return
    const current: Session = session.current ?? { controller: new AbortController() }
    session.current = current
    const { signal } = current.controller
    setBusy(true)
    setError('')
    setMessage('')
    try {
      if (action === 'connect') {
        const access = await navigator.requestMIDIAccess({ sysex: true })
        if (signal.aborted) return
        const matches = (p: MIDIPort) => p.state === 'connected' && /\bSOL-1\b/i.test(p.name ?? '')
        const inputs = Array.from(access.inputs.values()).filter(matches)
        const outputs = Array.from(access.outputs.values()).filter(matches)
        if (inputs.length > 1 || outputs.length > 1) {
          setPorts({inputs, outputs})
          if (!inputs.some(p => p.id === inputId) || !outputs.some(p => p.id === outputId)) {
            setMessage('Select the input and output of the same FM-1, then connect again.')
            return
          }
          current.pair = selectPair(inputs.filter(p => p.id === inputId), outputs.filter(p => p.id === outputId))
        } else {
          setPorts(undefined)
          current.pair = selectPair(inputs, outputs)
        }
        try {
          await current.pair.input.open?.()
          await current.pair.output.open?.()
        } catch {
          throw Error('MIDI port busy or unavailable. Close the other client and reconnect.')
        }
        access.addEventListener(
          'statechange',
          () => {
            if (
              current.pair?.input.state === 'disconnected' ||
              current.pair?.output.state === 'disconnected'
            )
              disconnect('USB disconnected. Your mix is unchanged.')
          },
          { signal },
        )
      }
      if (!current.pair) throw Error('Connect to SOL-1 first.')
      const id = ++sequence.current & 127
      const request =
        action === 'send'
          ? setFrame(settings, id, current.revision)
          : getFrame(id, action === 'connect' || current.revision !== undefined ? 2 : 1)
      let response
      try {
        response = await transact(
          current.pair,
          request,
          settings,
          signal,
          action === 'connect' ? 450 : 1500,
        )
      } catch (e) {
        if (
          signal.aborted ||
          action !== 'connect' ||
          !(e instanceof Error) ||
          !e.message.startsWith('No reply')
        )
          throw e
        response = await transact(
          current.pair,
          getFrame(++sequence.current & 127),
          settings,
          signal,
        )
      }
      const result = response.settings
      current.revision = response.revision
      if (action !== 'connect' && current.revision !== undefined) {
        current.synced = signature(result)
        setReady(true)
      }
      if (signal.aborted) return
      setConnected(true)
      if (action === 'read') {
        load(result)
        setMessage('Loaded into Studio as a Mix.')
      } else if (action === 'send') {
        setMessage('Sent to RAM. Stop playback and press SAVE on the FM-1 to keep it.')
      } else {
        setMessage('SOL-1 responded. Choose a transfer direction.')
      }
    } catch (e) {
      if (!signal.aborted)
        disconnect(
          e instanceof DOMException
            ? 'MIDI access failed. Check USB and allow MIDI with SysEx in your browser.'
            : e instanceof Error
              ? e.message
              : 'Connection failed.',
        )
    } finally {
      if (!signal.aborted) setBusy(false)
    }
  }

  useEffect(() => {
    const current = session.current
    if (!live || !current?.pair) return
    const pair = current.pair
    const ctrl = new AbortController()
    let wake: number
    async function tick() {
      if (ctrl.signal.aborted || !current || current.revision === undefined) return
      try {
        const captured = latest.current
        const local = signature(captured)
        const push = local !== current.synced
        const id = ++sequence.current & 127
        const response = await transact(
          pair,
          push ? setFrame(captured, id, current.revision) : getFrame(id, 2),
          captured,
          ctrl.signal,
        )
        if (ctrl.signal.aborted || current !== session.current) return
        if (!push && current.revision !== response.revision) {
          if (local !== signature(latest.current))
            throw Error('Both mixes changed. Live Sync stopped to preserve both edits.')
          load({ ...response.settings, format: latest.current.format, kbps: latest.current.kbps })
        }
        current.revision = response.revision
        current.synced = signature(response.settings)
        wake = window.setTimeout(tick, push ? 75 : 150)
      } catch (e) {
        if (!ctrl.signal.aborted) disconnect(e instanceof Error ? e.message : 'Live Sync stopped.')
      }
    }
    wake = window.setTimeout(tick, 100)
    return () => {
      clearTimeout(wake)
      ctrl.abort()
    }
  }, [live])

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next && !live) disconnect()
      }}
    >
      <Dialog.Trigger
        className="preset-trigger hardware"
        aria-label="SOL-1"
        title="SOL-1 Studio Link · Composer"
      >
        <Cable size={17} />
        <span>{live ? 'Live' : 'SOL-1 · Composer'}</span>
        {live && <i aria-label="Live Sync active" />}
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="dialog presets hardware-dialog">
          <Dialog.Title>SOL-1 Studio Link</Dialog.Title>
          <Dialog.Close className="close" aria-label="Close">
            <X size={20} />
          </Dialog.Close>
          <Dialog.Description>
            Connect one FM-1 running SOL-1 by USB. Tap GLO to enable Link. Studio
            only requests MIDI access when you choose Connect.
          </Dialog.Description>
          <Projects settings={settings} pair={connected?session.current?.pair:undefined} signal={session.current?.controller.signal} disabled={busy||live} busy={setBusy}/>
          {!supported ? (
            <p>
              Web MIDI is unavailable. Use a compatible browser on HTTPS or localhost. You can keep
              using Studio without hardware.
            </p>
          ) : (
            <>
              <div className="section-head">
                <h3>{busy ? 'Waiting for SOL-1…' : connected ? 'Connected' : 'Offline'}</h3>
                {connected || busy ? (
                  <button onClick={() => disconnect()}>Disconnect</button>
                ) : (
                  <button className="primary" onClick={() => transfer('connect')}>
                    Connect
                  </button>
                )}
              </div>
              {ports && !connected && <div className="project-fields">
                <label>Input<select value={inputId} onChange={e=>setInputId(e.target.value)}>
                  <option value="">Select input</option>
                  {ports.inputs.map(p=><option key={p.id} value={p.id}>{p.name} · {p.id}</option>)}
                </select></label>
                <label>Output<select value={outputId} onChange={e=>setOutputId(e.target.value)}>
                  <option value="">Select output</option>
                  {ports.outputs.map(p=><option key={p.id} value={p.id}>{p.name} · {p.id}</option>)}
                </select></label>
              </div>}
              {error && <div role="alert">{error}</div>}
              {message && <p role="status">{message}</p>}
              {connected && (
                <>
                  <div className="flex flex-wrap gap-2">
                    <button disabled={busy || live} onClick={() => transfer('read')}>
                      <Download size={16} />
                      Read from FM-1
                    </button>
                    <button disabled={busy || live} onClick={() => transfer('send')}>
                      <Upload size={16} />
                      Send to FM-1
                    </button>
                  </div>
                  {session.current?.revision !== undefined && (
                    <div className="section-head">
                      <h3>Live Sync</h3>
                      <button
                        className="switch"
                        aria-label="Live Sync"
                        role="switch"
                        aria-checked={live}
                        disabled={!ready || busy}
                        onClick={() => setLive(!live)}
                      >
                        <span />
                      </button>
                    </div>
                  )}
                  {session.current?.revision !== undefined && (
                    <>
                      <section className="output-status" aria-label="FM-1 output">
                        <div className="section-head">
                          <h3>FM-1 output</h3>
                          <button disabled={busy || live} onClick={() => deviceAction('output')}>
                            <RefreshCw size={15} aria-hidden="true" />
                            Refresh status
                          </button>
                        </div>
                        <div aria-live="polite">
                          {snapshot && <OutputDetails snapshot={snapshot} />}
                          {outputError && <p role="alert">{outputError}</p>}
                        </div>
                        <p>
                          {live && 'Turn off Live Sync to refresh. '}
                          To pair headphones or a speaker, stop playback on the FM-1, hold GLO
                          for BT Audio and turn K2 right. Choose a device with SELECT and press SEL.
                        </p>
                      </section>
                      <div className="flex flex-wrap gap-2">
                        <button disabled={busy || live} onClick={() => deviceAction('backup')}>
                          Backup bank
                        </button>
                        <button disabled={busy || live} onClick={() => picker.current?.click()}>
                          Restore bank
                        </button>
                        <button disabled={busy || live} onClick={() => deviceAction('diagnostics')}>
                          Download diagnostics
                        </button>
                        <button disabled={busy || live} onClick={() => deviceAction('session')}>
                          Download session report
                        </button>
                        <input
                          type="file"
                          ref={picker}
                          accept=".solbank"
                          hidden
                          aria-label="SOL-1 bank file"
                          onChange={(event) => {
                            const f = event.target.files?.[0]
                            event.target.value = ''
                            if (f) void deviceAction('restore', f)
                          }}
                        />
                      </div>
                      <p>
                        Restore requires stopped playback and confirmation on the FM-1. It replaces
                        all 32 saved scenes.
                      </p>
                    </>
                  )}
                  <p>
                    Read replaces the current Studio mix. Send replaces the unsaved device scene.
                    Neither action saves a preset.{' '}
                    {live
                      ? 'Live Sync stays active when this window closes. Open SOL-1 to disconnect.'
                      : session.current?.revision !== undefined
                        ? 'Read or send once before enabling Live Sync. Closing disconnects unless Live Sync is on.'
                        : 'Legacy firmware supports manual transfer without effects.'}
                  </p>
                </>
              )}
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
