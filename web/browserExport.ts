import { FFmpeg } from '@ffmpeg/ffmpeg'
import coreURL from '@ffmpeg/core?url'
import wasmURL from '@ffmpeg/core/wasm?url'
import type { Mix } from '../mix'
import type { Format } from '../settings'

type Report = (label: string, percent: number) => void

async function render(
  mix: Mix,
  seconds: number,
  signal: AbortSignal,
  progress: (fraction: number) => void,
) {
  const worker = new Worker(new URL('./render.worker.ts', import.meta.url), { type: 'module' })
  try {
    return await new Promise<ArrayBuffer>((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      worker.onerror = () => reject(new Error('Rendering failed'))
      worker.onmessage = ({ data }) => (typeof data === 'number' ? progress(data) : data instanceof ArrayBuffer ? resolve(data) : reject(Error('Rendering failed')))
      worker.postMessage({ mix, seconds })
    })
  } finally {
    worker.terminate()
  }
}

export async function browserExport(
  mix: Mix,
  seconds: number,
  format: Format,
  kbps: number,
  signal: AbortSignal,
  report: Report,
) {
  signal.throwIfAborted()
  const share = format === 'wav' ? 100 : 40
  const wav = await render(mix, seconds, signal, (fraction) => report('Rendering', fraction * share))
  if (format === 'wav') return new Blob([wav], { type: 'audio/wav' })

  const encoder = new FFmpeg()
  const stop = () => encoder.terminate()
  signal.addEventListener('abort', stop, { once: true })
  try {
    report('Loading MP3 encoder', share)
    await encoder.load({ coreURL, wasmURL })
    await encoder.writeFile('loop.wav', new Uint8Array(wav), { transfer: true })
    report('Encoding MP3', share)
    encoder.on('progress', ({ progress }) => {
      if (Number.isFinite(progress) && progress >= 0)
        report('Encoding MP3', share + Math.min(1, progress) * (100 - share))
    })
    const code = await encoder.exec([
      '-i',
      'loop.wav',
      '-c:a',
      'libmp3lame',
      '-b:a',
      kbps + 'k',
      '-write_xing',
      '1',
      'loop.mp3',
    ])
    if (code !== 0) throw new Error('MP3 encoding failed')
    const bytes = await encoder.readFile('loop.mp3')
    if (typeof bytes === 'string') throw new Error('Invalid MP3')
    return new Blob([new Uint8Array(bytes)], { type: 'audio/mpeg' })
  } finally {
    signal.removeEventListener('abort', stop)
    stop()
  }
}
