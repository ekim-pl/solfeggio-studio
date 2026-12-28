import { label as pitchLabel, type Voice } from './tuning.js'
import type { Effects } from './effects.js'
import { amplitude, frequencies, type Format } from './settings.js'

export type Modulation = {
  depth: number // tenths of a Hz
  stepMs: number
  seed: number
}

export type Mix = Modulation & {
  levels: number[]
  tuning?: Voice[]
  fx?: Effects
  overrides?: Record<number, Modulation>
}
export function channelMod(mix: Mix, hz: number): Modulation {
  return mix.overrides?.[hz] ?? mix
}
export function hasModulation(mix: Mix) {
  return (
    mix.fx?.mode !== 'drone' &&
    frequencies.some((hz, i) => mix.levels[i] > 0 && channelMod(mix, hz).depth > 0)
  )
}

export function exportName(mix: Mix, seconds: number, format: Format, kbps: number) {
  const tones = frequencies.filter((_, i) => mix.levels[i])
    .map(hz => pitchLabel(hz, mix.tuning).replace(' + ', '+')).join('-')
  const custom = Object.keys(mix.overrides ?? {}).length > 0
  const label = tones + 'Hz' + (hasModulation(mix) ? (custom ? '-mod-mix' : '-mod' + mix.seed) : '')
  return `solfeggio-${label}-${seconds}s${format === 'mp3' ? '-' + kbps + 'kbps' : ''}.${format}`
}

export function mixPath(mix: Mix, seconds: number, format: string, kbps: number) {
  const params = new URLSearchParams({
    levels: mix.levels.join(','),
    depth: String(mix.depth),
    stepMs: String(mix.stepMs),
    seed: String(mix.seed),
  })
  if (mix.overrides && Object.keys(mix.overrides).length)
    params.set('overrides', JSON.stringify(mix.overrides))
  if (mix.tuning) params.set('tuning', JSON.stringify(mix.tuning))
  if (mix.fx) params.set('fx', JSON.stringify(mix.fx))
  if (format === 'mp3') params.set('kbps', String(kbps))
  return '/api/v1/mix/' + seconds + '.' + format + '?' + params
}

// Each channel has a stable independent sequence, even if other channels are removed.
// Zero-mean offsets guarantee a whole number of cycles over the loop.
export function drift(mix: Modulation, hz: number, seconds: number) {
  const count = Math.max(4, Math.round((seconds * 1000) / mix.stepMs))
  const span = seconds / count
  let state = (mix.seed << 12) | hz
  const offsets = Float64Array.from({ length: count }, () => {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    return state / 2147483648
  })
  const mean = offsets.reduce((a, b) => a + b, 0) / count
  const peak = offsets.reduce((max, x) => Math.max(max, Math.abs(x - mean)), 0)
  const phase = new Float64Array(count + 1)
  for (let i = 0; i < count; i++) offsets[i] = ((offsets[i] - mean) * mix.depth) / (10 * peak)
  for (let i = 0; i < count; i++)
    phase[i + 1] = phase[i] + (span * (offsets[i] + offsets[(i + 1) % count])) / 2
  // Integral of smoothstep between adjacent offsets. Phase and pitch match at both ends.
  return (time: number) => {
    const t = time / span
    const index = Math.min(count - 1, Math.floor(t))
    const u = t - index
    const a = offsets[index]
    const b = offsets[(index + 1) % count]
    return phase[index] + span * (a * u + (b - a) * u * u * u * (1 - u / 2))
  }
}

// Random access by sample index makes preview seeks independent of render block size.
export function mixer(mix: Mix, seconds: number, rate: number) {
  const scale = amplitude / Math.max(100, mix.levels.reduce((sum, n) => sum + n, 0) / 6)
  const channels = frequencies.flatMap((hz, i) => {
    if (!mix.levels[i]) return []
    const mod = channelMod(mix, hz)
    return [{ hz, gain: mix.levels[i] * scale, shift: mod.depth ? drift(mod, hz, seconds) : null }]
  })
  const length = seconds * rate
  return (output: Float32Array, start: number) => {
    output.fill(0)
    for (const { hz, gain, shift } of channels) {
      let frame = start % length
      for (let j = 0; j < output.length; j++) {
        const cycles = (hz * (frame % rate)) / rate + (shift ? shift(frame / rate) : 0)
        output[j] += gain * Math.sin(2 * Math.PI * cycles)
        if (++frame === length) frame = 0
      }
    }
  }
}
