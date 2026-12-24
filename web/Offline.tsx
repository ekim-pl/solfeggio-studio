import { useEffect, useState } from 'react'
import { CloudCheck, Download } from 'lucide-react'

interface InstallEvent extends Event {
  prompt(): Promise<unknown>
}

type Status = 'starting' | 'basic' | 'saving' | 'full' | 'error' | 'unavailable'
const labels: Record<Status, string> = {
  starting: 'Preparing offline access…',
  basic: 'Mixer and WAV ready offline',
  saving: 'Saving the MP3 encoder…',
  full: 'Ready offline · WAV and MP3',
  error: 'Could not save MP3. Check your connection and free space.',
  unavailable: 'Offline storage unavailable in this browser.',
}

async function offlineStatus(save = false): Promise<Status> {
  const registration = await navigator.serviceWorker.ready
  return new Promise((resolve) => {
    const channel = new MessageChannel()
    const timer = setTimeout(() => {
      channel.port1.close()
      resolve('error')
    }, 120000)
    channel.port1.onmessage = (event) => {
      clearTimeout(timer)
      channel.port1.close()
      resolve(event.data)
    }
    registration.active?.postMessage(save ? 'save-mp3' : 'status', [channel.port2])
  })
}

export function Offline() {
  const [status, setStatus] = useState<Status>('starting')
  const [prompt, setPrompt] = useState<InstallEvent>()
  const [tips, setTips] = useState(false)
  const [installed, setInstalled] = useState(() => matchMedia('(display-mode: standalone)').matches)

  useEffect(() => {
    const offer = (event: Event) => {
      event.preventDefault()
      setPrompt(event as InstallEvent)
    }
    const installed = () => {
      setInstalled(true)
      setTips(false)
    }
    const update = (event: MessageEvent) => {
      if (event.data === 'mp3-ready') setStatus('full')
    }
    window.addEventListener('beforeinstallprompt', offer)
    window.addEventListener('appinstalled', installed)
    const sw = navigator.serviceWorker
    sw?.addEventListener('message', update)
    async function start() {
      if (!sw) return setStatus('unavailable')
      const existing = await sw.getRegistration()
      if (
        !existing?.active ||
        existing.scope !== new URL(import.meta.env.BASE_URL, location.href).href
      ) {
        const registration = await sw.register(import.meta.env.BASE_URL + 'sw.js', {
          updateViaCache: 'none',
        })
        const worker = registration.installing
        worker?.addEventListener('statechange', () => {
          if (worker.state === 'redundant' && !registration.active) setStatus('unavailable')
        })
      }
      setStatus(await offlineStatus())
    }
    start().catch(() => setStatus('unavailable'))
    return () => {
      window.removeEventListener('beforeinstallprompt', offer)
      window.removeEventListener('appinstalled', installed)
      sw?.removeEventListener('message', update)
    }
  }, [])

  async function install() {
    if (!prompt) return setTips(!tips)
    setPrompt(undefined)
    try {
      await prompt.prompt()
    } catch {
      setTips(true)
    }
  }

  return (
    <section className="offline-bar" aria-label="Offline access">
      <span role="status">
        {(status === 'full' || status === 'basic') && <CloudCheck size={17} />}
        {labels[status]}
      </span>
      {(status === 'basic' || status === 'error') && (
        <button
          onClick={async () => {
            setStatus('saving')
            setStatus(await offlineStatus(true).catch(() => 'error' as const))
          }}
        >
          Save MP3 offline (~35 MB)
        </button>
      )}
      {!installed && (
        <button onClick={install}>
          <Download size={15} /> Install app
        </button>
      )}
      {tips && (
        <p>
          In your browser menu, choose Install app or Add to Home Screen. On iPhone or iPad, use Share →
          Add to Home Screen. If neither option appears, bookmark this page.
        </p>
      )}
    </section>
  )
}
