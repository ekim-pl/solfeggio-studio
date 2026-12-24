import { useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { Cable, Download, Upload, X } from 'lucide-react'
import { exchange, getFrame, selectPair, setFrame, type Pair } from '../link'
import type { Studio } from '../presets'

type Session = { controller: AbortController; pair?: Pair }

export function Hardware({ settings, load }: { settings: Studio; load: (s: Studio) => void }) {
  const session = useRef<Session | null>(null)
  const sequence = useRef(0)
  const [connected, setConnected] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const supported = typeof navigator.requestMIDIAccess === 'function'

  function disconnect(reason = '') {
    const current = session.current
    session.current = null
    current?.controller.abort()
    if (current?.pair) {
      void current.pair.input.close().catch(() => {})
      void current.pair.output.close().catch(() => {})
    }
    setConnected(false)
    setBusy(false)
    setMessage('')
    setError(reason)
  }

  async function transfer(action: 'connect' | 'send' | 'read') {
    if (busy) return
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
        current.pair = selectPair(access.inputs.values(), access.outputs.values())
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
      const request = action === 'send' ? setFrame(settings, id) : getFrame(id)
      const result = await exchange(current.pair, request, settings, signal)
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

  return (
    <Dialog.Root
      onOpenChange={(open) => {
        if (!open) disconnect()
      }}
    >
      <Dialog.Trigger
        className="preset-trigger hardware"
        aria-label="SOL-1"
        title="SOL-1 Studio Link"
      >
        <Cable size={17} />
        <span>SOL-1</span>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="dialog presets hardware-dialog">
          <Dialog.Title>SOL-1 Studio Link</Dialog.Title>
          <Dialog.Close className="close" aria-label="Close">
            <X size={20} />
          </Dialog.Close>
          <Dialog.Description>
            Connect one FM-1 running SOL-1 by USB. Press GLO until the screen shows LINK ON. Studio
            only requests MIDI access when you choose Connect.
          </Dialog.Description>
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
              {error && <div role="alert">{error}</div>}
              {message && <p role="status">{message}</p>}
              {connected && (
                <>
                  <div className="flex flex-wrap gap-2">
                    <button disabled={busy} onClick={() => transfer('read')}>
                      <Download size={16} />
                      Read from FM-1
                    </button>
                    <button disabled={busy} onClick={() => transfer('send')}>
                      <Upload size={16} />
                      Send to FM-1
                    </button>
                  </div>
                  <p>
                    Read replaces the current Studio mix. Send replaces the unsaved device scene.
                    Neither action saves a preset. Closing this window disconnects Studio.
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
