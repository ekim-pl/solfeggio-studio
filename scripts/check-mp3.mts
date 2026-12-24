// Check decoded length using silent PCM input.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const rate = 48_000
const dir = mkdtempSync(join(tmpdir(), 'mp3-check-'))

function ffmpeg(args: string[], input?: Buffer) {
  return execFileSync('ffmpeg', ['-nostdin', '-v', 'error', ...args], {
    input,
    maxBuffer: 8 * 1024 * 1024,
  })
}

try {
  console.log(ffmpeg(['-version']).toString().split('\n')[0])
  const results = []
  for (const seconds of [10, 30, 60]) {
    const expected = seconds * rate
    const silence = Buffer.alloc(expected * 2)
    for (const mode of ['file', 'stdout']) {
      const file = join(dir, mode + seconds + '.mp3')
      const bytes = ffmpeg(
        [
          '-f',
          's16le',
          '-ar',
          String(rate),
          '-ac',
          '1',
          '-i',
          'pipe:0',
          '-c:a',
          'libmp3lame',
          '-b:a',
          '128k',
          '-write_xing',
          '1',
          '-f',
          'mp3',
          mode === 'file' ? file : 'pipe:1',
        ],
        silence,
      )
      // Decode both results from seekable files.
      if (mode === 'stdout') writeFileSync(file, bytes)
      const pcm = ffmpeg(['-i', file, '-f', 's16le', '-ac', '1', '-ar', String(rate), 'pipe:1'])
      const samples = pcm.length / 2
      const extra = samples - expected
      results.push({
        seconds,
        mode,
        bytes: statSync(file).size,
        samples,
        extra,
        deltaMs: (extra * 1000) / rate,
      })
      if (mode === 'file' && extra !== 0) process.exitCode = 1
    }
  }
  console.table(results)
} finally {
  rmSync(dir, { recursive: true, force: true })
}
