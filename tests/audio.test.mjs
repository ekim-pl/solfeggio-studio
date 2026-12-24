import { drift, mixer, mixPath } from '../dist/mix.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { app } from '../dist/api/app.js'
import { loopPath, frequencies, sampleRate } from '../dist/settings.js'

const request = (path) =>
  process.env.APP_URL ? fetch(new URL(path, process.env.APP_URL)) : app.request(path)

test('health and preset list', async () => {
  assert.equal((await request('/healthz')).status, 200)
  assert.deepEqual((await (await request('/api/v1/frequencies')).json()).frequencies, frequencies)
})
test('reject invalid options before encoding', async () => {
  for (const path of [
    '528/301.mp3',
    '528/30.ogg',
    '528/10.mp3?kbps=32',
    '-174/30.wav',
    '432/10.wav',
    '528/30.wav.',
    '528/030.mp3',
  ]) {
    const res = await request('/api/v1/loops/' + path)
    assert.equal(res.status, 400, path)
    assert.equal(res.headers.get('cache-control'), 'no-store')
    assert.deepEqual(await res.json(), { error: 'Invalid export settings.' })
  }
})

test('unknown API paths return an English JSON error', async () => {
  const res = await request('/api/v1/unknown')
  assert.equal(res.status, 404)
  assert.deepEqual(await res.json(), { error: 'Resource not found.' })
})

async function check(hz, seconds, format, bitrate) {
  const res = await request(loopPath(hz, seconds, format, bitrate))
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('content-type'), format === 'wav' ? 'audio/wav' : 'audio/mpeg')
  assert.match(res.headers.get('content-disposition'), /^attachment;/)
  const data = Buffer.from(await res.arrayBuffer())
  assert.equal(data.length, Number(res.headers.get('content-length')))
  const dir = await mkdtemp(join(tmpdir(), 'loop-verify-'))
  try {
    const file = join(dir, 'test.' + format)
    await writeFile(file, data)
    const info = JSON.parse(
      execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', file]),
    )
    assert.equal(info.streams.length, 1)
    const stream = info.streams[0]
    assert.equal(stream.channels, 1)
    assert.equal(+stream.sample_rate, sampleRate)
    assert.equal(stream.codec_name, format === 'wav' ? 'pcm_s16le' : 'mp3')
    if (format === 'mp3') assert.equal(+stream.bit_rate, bitrate * 1000)
    const pcm = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 's16le', 'pipe:1'], {
      maxBuffer: 32 * 1024 * 1024,
    })
    assert.equal(pcm.length, seconds * sampleRate * 2)
    if (format === 'wav') {
      const first = pcm.subarray(0, sampleRate * 2)
      for (let i = 1; i < seconds; i++)
        assert.ok(first.equals(pcm.subarray(i * first.length, (i + 1) * first.length)))
    }
    // Count rising zero crossings away from encoder edges.
    let cycles = 0,
      peak = 0
    for (let i = sampleRate + 1; i <= sampleRate * 2; i++) {
      const x = pcm.readInt16LE(2 * i)
      peak = Math.max(peak, Math.abs(x))
      if (x > 0 && pcm.readInt16LE(2 * i - 2) <= 0) cycles++
    }
    assert.ok(Math.abs(cycles - hz) <= 1)
    assert.ok(peak > 3600 && peak < 4300)
    // Check amplitude and phase against the reference at both sides of the seam.
    for (let i = -480; i < 480; i++) {
      const reference = Math.sin((i * 2 * Math.PI * hz) / sampleRate)
      const actual = pcm.readInt16LE(i < 0 ? pcm.length + 2 * i : 2 * i) / peak
      assert.ok(
        Math.abs(reference - actual) < (format === 'mp3' ? 0.09 : 0.001),
        'seam mismatch at ' + i,
      )
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
for (const [i, hz] of frequencies.entries()) {
  for (const format of ['wav', 'mp3']) {
    test(hz + ' Hz ' + format, () => check(hz, 10, format, [128, 192, 320][i % 3]))
  }
}
for (const seconds of [30, 60, 300]) {
  test(seconds + ' seconds MP3', () => check(528, seconds, 'mp3', 192))
}
test('largest WAV', () => check(963, 300, 'wav', 128))

test('two simultaneous exports, overload and recovery', async () => {
  const results = await Promise.all(
    [174, 528, 963].map(async (hz) => {
      const result = await request(loopPath(hz, 300, 'mp3', 128))
      await result.arrayBuffer()
      return result.status
    }),
  )
  assert.deepEqual(results.sort(), [200, 200, 429])
  const retry = await request(loopPath(528, 10, 'mp3', 128))
  assert.equal(retry.status, 200)
  await retry.arrayBuffer()
})

const mix = { levels: [0, 0, 0, 0, 80, 0, 0, 0, 20], depth: 30, stepMs: 2000, seed: 125 }
test('invalid mix, volume and drift settings', async () => {
  for (const patch of [
    { levels: [] },
    { levels: Array(9).fill(0) },
    { levels: Array(9).fill(101) },
    { depth: -1 },
    { depth: 101 },
    { seed: 0 },
    { seed: 10000 },
    { stepMs: 1 },
  ]) {
    const res = await request(mixPath({ ...mix, ...patch }, 10, 'wav', 128))
    assert.equal(res.status, 400)
  }
})
test('continuous loop phase, bounded pitch, independent reproducible variants', () => {
  const delta = drift(mix, 528, 10)
  const eps = 0.00001
  assert.ok(Math.abs(delta(10) - delta(0)) < 1e-10)
  assert.ok(Math.abs(delta(eps) - delta(0) - (delta(10) - delta(10 - eps))) < 1e-9)
  assert.notEqual(delta(3), drift({ ...mix, seed: 126 }, 528, 10)(3))
  assert.notEqual(delta(3), drift(mix, 963, 10)(3))
  assert.equal(delta(3), drift(mix, 528, 10)(3))
  for (let n = 0; n < 1000; n++) {
    const t = n / 100
    assert.ok(Math.abs(delta(t + eps) - delta(t)) <= 3.0001 * eps)
  }
})
test('all channels at maximum, sample-accurate seeking across a loop', () => {
  const render = mixer({ ...mix, levels: Array(9).fill(100), depth: 100 }, 10, sampleRate)
  const block = new Float32Array(sampleRate * 10 + 128)
  render(block, 0)
  assert.ok(block.every((v) => Math.abs(v) < 0.76))
  const seek = new Float32Array(256)
  render(seek, 10 * sampleRate - 128)
  assert.deepEqual(seek, block.slice(-256))
  assert.deepEqual(block.slice(-128), block.slice(0, 128))
})
async function decodedMix(config, format) {
  const res = await request(mixPath(config, 10, format, 192))
  assert.equal(res.status, 200)
  const dir = await mkdtemp(join(tmpdir(), 'mix-verify-'))
  try {
    const file = join(dir, 'loop.' + format)
    await writeFile(file, Buffer.from(await res.arrayBuffer()))
    const data = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'f32le', 'pipe:1'], {
      maxBuffer: 3000000,
    })
    assert.equal(data.length, 10 * sampleRate * 4)
    return new Float32Array(data.buffer, data.byteOffset, data.length / 4)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
test('WAV has the selected amplitude for each unmodulated channel', async () => {
  const pcm = await decodedMix({ ...mix, depth: 0 }, 'wav')
  for (const [i, hz] of frequencies.entries()) {
    let sum = 0
    for (let n = 0; n < sampleRate; n++) sum += pcm[n] * Math.sin((2 * Math.PI * hz * n) / sampleRate)
    assert.ok(Math.abs((2 * sum) / sampleRate - (0.125 * mix.levels[i]) / 100) < 0.00001)
  }
})
for (const format of ['wav', 'mp3']) {
  test('modulated ' + format + ' export matches preview across block boundaries', async () => {
    const pcm = await decodedMix(mix, format)
    const preview = new Float32Array(pcm.length)
    mixer(mix, 10, sampleRate)(preview, 0)
    let err = 0
    for (let i = 0; i < pcm.length; i++) err += (pcm[i] - preview[i]) ** 2
    assert.ok(Math.sqrt(err / pcm.length) < (format === 'wav' ? 0.00002 : 0.005))
  })
}

test('five-minute export with nine modulated channels', async () => {
  const config = { levels: Array(9).fill(100), depth: 100, stepMs: 500, seed: 9999 }
  const res = await request(mixPath(config, 300, 'mp3', 320))
  assert.equal(res.status, 200)
  const data = await res.arrayBuffer()
  assert.ok(data.byteLength >= 12000000 && data.byteLength < 12008192)
})

test('reject malformed modulation overrides', async () => {
  const valid = { depth: 15, stepMs: 500, seed: 1 }
  for (const overrides of [
    { 432: valid },
    { 528: { ...valid, depth: 101 } },
    { 528: { ...valid, stepMs: 123 } },
    { 528: { ...valid, seed: 0 } },
    { 963: null },
  ]) {
    const res = await request(mixPath({ ...mix, overrides }, 10, 'wav', 128))
    assert.equal(res.status, 400, JSON.stringify(overrides))
  }
  assert.equal((await request(mixPath(mix, 10, 'wav', 128) + '&overrides=invalid')).status, 400)
})
test('overrides isolate channels and apply with global modulation off', async () => {
  const mod = { depth: 75, stepMs: 500, seed: 72 }
  const index = frequencies.indexOf(528)
  const levels = frequencies.map((_, i) => (i === index ? 100 : 0))
  for (const [global, local] of [
    [{ ...mix, depth: 0 }, mod],
    [mix, { ...mod, depth: 0 }],
  ]) {
    const pcm = await decodedMix({ ...global, levels, overrides: { 528: local } }, 'wav')
    const reference = new Float32Array(pcm.length)
    mixer({ ...local, levels }, 10, sampleRate)(reference, 0)
    assert.ok(pcm.every((x, i) => Math.abs(x - reference[i]) < 0.00002))
  }
  const config = { ...mix, overrides: { 528: mod, 963: { ...mod, depth: 0 } } }
  const pcm = await decodedMix(config, 'mp3')
  const ref = new Float32Array(pcm.length)
  mixer(config, 10, sampleRate)(ref, 0)
  assert.ok(pcm.every((x, i) => Math.abs(x - ref[i]) < 0.02))
})

test('preset round trip keeps disabled ranges, muted tones and solo mode', async () => {
  const { presetSchema, initialStudio, audioMix } = await import('../dist/presets.js')
  const settings = {
    ...initialStudio,
    solo: false,
    selected: [528, 174, 963],
    levels: { 528: 0, 174: 100, 963: 47 },
    overrides: {
      174: { depth: 93, stepMs: 500, seed: 9, enabled: false },
      963: { depth: 14, stepMs: 2000, seed: 765, enabled: true },
    },
  }
  const item = { version: 1, name: 'Test', settings }
  const loaded = presetSchema.parse(JSON.parse(JSON.stringify(item))).settings
  assert.deepEqual(loaded, settings)
  const rendered = audioMix(loaded)
  assert.equal(rendered.overrides[174].depth, 0)
  assert.equal(rendered.overrides[963].depth, 14)
  assert.deepEqual(rendered.levels, [100, 0, 0, 0, 0, 0, 0, 0, 47])
  assert.deepEqual(audioMix({ ...loaded, solo: true }).levels, [0, 0, 0, 0, 100, 0, 0, 0, 0])
  for (const patch of [
    { selected: [528, 528] },
    { levels: { 528: -1 } },
    { hz: 400 },
    { overrides: { 963: { depth: 5 } } },
  ])
    assert.equal(presetSchema.safeParse({ ...item, settings: { ...settings, ...patch } }).success, false)
})
