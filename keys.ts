// SPDX-License-Identifier: MIT
import { frequencies } from './settings.js'

export const keyScales = {
  'SOL-9': [4, 1, 5, 0, 6, 2, 3, 7, 8],
  'SOL-6': [4, 5, 6, 2, 3, 7],
} as const

export type KeyScale = keyof typeof keyScales
export const keyTimbres = ['pure', 'bowl', 'kalimba', 'pad', 'bass', 'flute'] as const
export const keyboardRange = { first: 53, last: 79, reference: 71, hz: 528 } as const

/** FM-1 F3..G5, C4 = MIDI 60. One consecutive degree per physical key. */
export function keyFrequency(midi: number, scale: KeyScale, octave = 0): number | null {
  if (!Number.isInteger(midi) || midi < keyboardRange.first || midi > keyboardRange.last ||
      !Number.isInteger(octave) || Math.abs(octave) > 1 ||
      (scale !== 'SOL-9' && scale !== 'SOL-6')) return null
  const degrees = keyScales[scale]
  const relative = midi - keyboardRange.reference
  const register = Math.floor(relative / degrees.length)
  const degree = relative - register * degrees.length
  let hz: number = frequencies[degrees[degree]]
  while (hz < keyboardRange.hz) hz *= 2
  return hz * 2 ** (register + octave)
}
