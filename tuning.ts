import { frequencies } from './settings.js'

// Keep IDs in lockstep with Core include/tuning.h and SLP1.
export const forks = [
  'Sun',
  'Earth year',
  'Pluto',
  'Mercury',
  'Mars',
  'Saturn',
  'Precession',
  'Jupiter',
  'Earth day',
  'Uranus',
  'Synodic Moon',
  'Neptune',
  'Venus',
  'Sidereal day',
  'Sidereal Moon',
  'Lunar day',
  'Metonic cycle',
  'Saros',
  'Apsides',
  'Lunar nodes',
]
export const cosmic = [
  126.22, 136.1, 140.64, 141.27, 144.72, 147.85, 172.06, 183.58, 194.18, 207.36, 210.42, 211.44,
  221.23, 194.71, 227.43, 187.61, 229.22, 241.56, 246.04, 234.16,
]
export const names = ['Solfeggio', 'Hybrid', 'Harmonic', ...forks]
export const octaves = [0, 1, 2, -2, -1]
export const trims = [0, 1, 5, -5, -1]
export type Voice = { tone: number; octave: number; cents: number; warm: boolean }
export const plain: Voice = { tone: 0, octave: 0, cents: 0, warm: false }
export function shape(v: Voice) {
  return octaves.indexOf(v.octave) + 5 * trims.indexOf(v.cents) + 25 * Number(v.warm)
}
export function unpack(tone: number, k: number): Voice {
  return { tone, octave: octaves[k % 5], cents: trims[Math.floor(k / 5) % 5], warm: k >= 25 }
}
export function pack(v: Voice = plain, on: boolean, step: number) {
  const k = shape(v)
  return [Number(on) + 2 * k, step + (k || v.tone ? 32 + 4 * v.tone : 0)]
}
export function decode(on: number, step: number) {
  const k = on >> 1,
    code = step >> 2
  if (k >= 50 || (code && (code < 8 || code > 30)) || (!code && k) || (code === 8 && !k))
    return null
  return unpack(code ? code - 8 : 0, k)
}

function nearest(hz: number, ratios: number[]) {
  return cosmic
    .flatMap((f, index) =>
      ratios.map((ratio) => {
        const pitch = f * 2 ** Math.round(Math.log2(hz / (f * ratio)))
        return { index, pitch, ratio, error: Math.abs(Math.log2((pitch * ratio) / hz)) }
      }),
    )
    .sort((a, b) => a.error - b.error)[0]
}
const pairs = frequencies.map((hz) => [
  nearest(hz, [1]),
  nearest(hz, [6 / 5, 5 / 4, 4 / 3, 3 / 2, 8 / 5, 5 / 3]),
])
export function pitches(i: number, v: Voice = plain) {
  const pair = pairs[i][v.tone - 1]
  const base = cosmic[v.tone - 3] ?? frequencies[i]
  return (pair ? [base, pair.pitch] : [base]).map((n) =>
    Number((n * 2 ** (v.octave + v.cents / 1200)).toFixed(4)),
  )
}
export function label(hz: number, tuning?: Voice[]) {
  const i = frequencies.findIndex((n) => n === hz)
  return pitches(i, tuning?.[i])
    .map((n) => +n.toFixed(2))
    .join(' + ')
}
export function description(i: number, v: Voice) {
  const pair = pairs[i][v.tone - 1]
  if (!pair) return names[v.tone]
  const [a, b] = pitches(i, v)
  const interval =
    v.tone === 1
      ? Math.abs(a - b).toFixed(2) + ' Hz apart'
      : new Map([
          [6 / 5, 'minor third'],
          [5 / 4, 'major third'],
          [4 / 3, 'fourth'],
          [3 / 2, 'fifth'],
          [8 / 5, 'minor sixth'],
          [5 / 3, 'major sixth'],
        ]).get(pair.ratio)
  return forks[pair.index] + ' · ' + interval
}
