// SPDX-License-Identifier: MIT
import { frequencies } from './settings.js'
import { cosmic, forks, pitches, plain } from './tuning.js'

const nine = [4, 1, 5, 0, 6, 2, 3, 7, 8] as const
const six = [4, 5, 6, 2, 3, 7] as const
const ascending = cosmic.map((_, i) => i).sort((a, b) => cosmic[a] - cosmic[b])
export const keyScales = {
  'SOL-9': nine, 'SOL-6': six, 'COS-20': ascending,
  'HYB-9': nine, 'HAR-9': nine, 'HYB-6': six, 'HAR-6': six,
} as const

export type KeyScale = keyof typeof keyScales
// SLP1 scale IDs from Core include/keys.h, independent of the menu position.
export const scaleIds: Record<KeyScale, number> = {
  'SOL-9': 9, 'SOL-6': 6, 'COS-20': 20, 'HYB-9': 29, 'HAR-9': 39, 'HYB-6': 26, 'HAR-6': 36,
}
export const scaleNames = Object.keys(keyScales) as KeyScale[]
export const keyTimbres = ['pure', 'bowl', 'kalimba', 'pad', 'bass', 'flute'] as const
export const keyboardRange = { first: 53, last: 79, reference: 71, hz: 528 } as const

/** FM-1 F3..G5, C4 = MIDI 60. One consecutive degree per physical key. */
export function keyPitches(midi: number, scale: KeyScale, octave = 0): number[] | null {
  if (!Number.isInteger(midi) || midi < keyboardRange.first || midi > keyboardRange.last ||
      !Number.isInteger(octave) || Math.abs(octave) > 1 || !scaleNames.includes(scale)) return null
  const degrees = keyScales[scale]
  const key = midi - keyboardRange.first
  const src = degrees[key % degrees.length]
  let shift = Math.floor(key / degrees.length) + octave
  if (scale === 'COS-20') return [cosmic[src] * 2 ** shift]
  shift -= (keyboardRange.reference - keyboardRange.first) / degrees.length
  for (let hz: number = frequencies[src]; hz < keyboardRange.hz; hz *= 2) shift++
  const tone = scale.startsWith('HYB') ? 1 : scale.startsWith('HAR') ? 2 : 0
  return pitches(src, { ...plain, tone, octave: shift })
}

export function keyFrequency(midi: number, scale: KeyScale, octave = 0): number | null {
  return keyPitches(midi, scale, octave)?.[0] ?? null
}

export function keyLabel(index: number, scale: KeyScale, octave: number) {
  const hz = keyPitches(index + keyboardRange.first, scale, octave)
  if (!hz) return ''
  const fork = scale === 'COS-20' ? forks[ascending[index % ascending.length]] + ' · ' : ''
  return fork + hz.join(' + ') + ' Hz'
}
