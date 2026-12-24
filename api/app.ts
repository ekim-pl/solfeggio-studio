import { effectsSchema } from '../effects.js'
import { stereo } from '../renderer.js'
import { renderRecord } from '../record.js'
let wasm: Promise<WebAssembly.Module> | undefined
import { Hono } from 'hono'
import { z } from 'zod'
import { execFile } from 'node:child_process'
import { pipeline } from 'node:stream/promises'
import { setImmediate } from 'node:timers/promises'
import { overridesSchema } from '../presets.js'
import { hasModulation, mixer, type Mix } from '../mix.js'
import { promisify } from 'node:util'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { frequencies, durations, bitrates, sampleRate, type Format } from '../settings.js'

const run = promisify(execFile)
const allowed = (values: readonly number[]) =>
  z
    .string()
    .refine((value) => values.some((n) => String(n) === value))
    .transform(Number)
const options = z.object({
  mix: z.object({
    fx: z
      .string()
      .max(512)
      .transform((raw): unknown => {
        try {
          return JSON.parse(raw)
        } catch {
          return null
        }
      })
      .pipe(effectsSchema)
      .optional(),
    overrides: z
      .string()
      .max(1024)
      .transform((raw): unknown => {
        try {
          return JSON.parse(raw)
        } catch {
          return null
        }
      })
      .pipe(overridesSchema)
      .optional(),
    levels: z
      .string()
      .max(35)
      .transform((v) => v.split(','))
      .pipe(
        z
          .array(
            z
              .string()
              .regex(/^(?:100|[1-9]?[0-9])$/)
              .transform(Number),
          )
          .length(frequencies.length)
          .refine((values) => values.some(Boolean)),
      ),
    depth: z
      .string()
      .regex(/^(?:100|[1-9]?[0-9])$/)
      .transform(Number),
    stepMs: allowed([500, 1000, 2000, 5000]),
    seed: z
      .string()
      .regex(/^[1-9][0-9]{0,3}$/)
      .transform(Number),
  }),
  seconds: allowed(durations),
  format: z.enum(['mp3', 'wav']),
  kbps: allowed(bitrates),
})
type Options = z.output<typeof options>

// Keep only the first 20 ms. Rotate these frames to the tail and blend
// the continuing effects into them, so the file wraps to the adjacent sample.
function stereoLoop(render: (n: number) => Float32Array, total: number) {
  const overlap = Math.round(sampleRate * 0.02)
  const head = new Float32Array(2 * overlap)
  function fill(block: Float32Array) {
    for (let j = 0; j < block.length; j += 512) {
      const n = Math.min(256, (block.length - j) / 2)
      block.set(render(n).subarray(0, n * 2), j)
    }
  }
  fill(head)
  return (block: Float32Array, offset: number) => {
    fill(block)
    const start = total - overlap - offset
    for (let j = Math.max(0, start); j < block.length / 2; j++) {
      const i = j - start
      const t = i / (overlap - 1)
      const w = t * t * (3 - 2 * t)
      for (let ch = 0; ch < 2; ch++) block[2 * j + ch] += (head[2 * i + ch] - block[2 * j + ch]) * w
    }
  }
}

async function* pcm(mix: Mix, seconds: number, signal: AbortSignal) {
  const render = mixer(mix, seconds, sampleRate)
  if (mix.fx && !wasm)
    wasm = readFile('public/sol.wasm').then((bytes) => WebAssembly.compile(new Uint8Array(bytes)))
  const total = seconds * sampleRate
  const next = mix.fx
    ? stereoLoop(stereo(await wasm!, renderRecord(mix, seconds), sampleRate), total)
    : null
  for (let offset = 0; offset < total; offset += 16384) {
    signal.throwIfAborted()
    const frames = Math.min(16384, total - offset)
    const block = new Float32Array(frames * (next ? 2 : 1))
    if (next) next(block, offset)
    else render(block, offset)
    yield Buffer.from(block.buffer)
    await setImmediate()
  }
}

async function encode({ mix, seconds, format, kbps }: Options, signal: AbortSignal) {
  const dir = await mkdtemp(join(tmpdir(), 'solfeggio-'))
  try {
    const file = join(dir, 'loop.' + format)
    const codec =
      format === 'mp3'
        ? ['-c:a', 'libmp3lame', '-b:a', kbps + 'k', '-write_xing', '1']
        : ['-c:a', 'pcm_s16le']
    const task = run(
      'ffmpeg',
      [
        '-nostdin',
        '-v',
        'error',
        '-f',
        'f32le',
        '-ar',
        String(sampleRate),
        '-ac',
        mix.fx ? '2' : '1',
        '-i',
        'pipe:0',
        '-ac',
        mix.fx ? '2' : '1',
        ...codec,
        file,
      ],
      { signal, timeout: 45000, killSignal: 'SIGKILL' },
    )
    const input = pipeline(pcm(mix, seconds, signal), task.child.stdin!, { signal })
    try {
      await Promise.all([input, task])
    } catch (error) {
      task.child.kill('SIGKILL')
      await Promise.allSettled([task, input])
      throw error
    }
    // Bound by the preset list (at most 57.6 MB). Finalize Xing before serving.
    const bytes = await readFile(file, { signal })
    const expected = seconds * (format === 'wav' ? sampleRate * (mix.fx ? 4 : 2) : kbps * 125)
    if (bytes.length < expected || bytes.length > expected + 8192)
      throw Error('Invalid export size')
    return bytes
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

const media: Record<Format, string> = { wav: 'audio/wav', mp3: 'audio/mpeg' }
let active = 0
export const app = new Hono()
app.get('/healthz', (c) => c.json({ status: 'ok' }))
app.get('/api/v1/frequencies', (c) => c.json({ frequencies, durations, bitrates, sampleRate }))
app.on('GET', ['/api/v1/loops/:hz/:file', '/api/v1/mix/:file'], async (c) => {
  const [seconds, format, extra] = c.req.param('file')!.split('.')
  const parsed = options.safeParse({
    mix:
      c.req.param('hz') !== undefined
        ? {
            levels: frequencies.map((hz) => (String(hz) === c.req.param('hz') ? 100 : 0)).join(','),
            depth: '0',
            stepMs: '2000',
            seed: '1',
          }
        : c.req.query(),
    seconds,
    format,
    kbps: c.req.query('kbps') ?? '128',
  })
  c.header('Cache-Control', 'no-store')
  if (!parsed.success || extra !== undefined)
    return c.json({ error: 'Invalid export settings.' }, 400)
  if (active >= 2) {
    c.header('Retry-After', '3')
    return c.json({ error: 'Both encoders are busy. Try again in a few seconds.' }, 429)
  }
  active++
  try {
    const data = await encode(parsed.data, c.req.raw.signal)
    const { mix, seconds, format, kbps } = parsed.data
    const tones = frequencies.filter((_, i) => mix.levels[i]).join('-')
    const custom = Object.keys(mix.overrides ?? {}).length > 0
    const label =
      tones + 'Hz' + (hasModulation(mix) ? (custom ? '-mod-mix' : '-mod' + mix.seed) : '')
    const name = `solfeggio-${label}-${seconds}s${format === 'mp3' ? '-' + kbps + 'kbps' : ''}.${format}`
    c.header('Content-Type', media[format])
    c.header('Content-Length', String(data.length))
    c.header('Content-Disposition', `attachment; filename="${name}"`)
    c.header('Cache-Control', 'public, max-age=86400')
    return c.body(data)
  } catch (error) {
    if (!c.req.raw.signal.aborted) console.error(error)
    return c.json({ error: 'Could not prepare the file. Please try again.' }, 503)
  } finally {
    active--
  }
})
app.all('/api/*', (c) => c.json({ error: 'Resource not found.' }, 404))
