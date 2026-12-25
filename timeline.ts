// SPDX-License-Identifier: MIT
export type ClockMode = 'FREE' | 'SYNC'
export type Curve = 'STEP' | 'LINEAR' | 'SMOOTH' | 'EXP' | 'LOG'

export function duration(mode: ClockMode, steps: number, span: number, bpm: number) {
  if (
    ![steps, span, bpm].every(Number.isInteger) ||
    steps < 1 || steps > 64 || span < 1 || span > 60 || bpm < 30 || bpm > 240 ||
    (mode !== 'FREE' && mode !== 'SYNC')
  ) throw new RangeError('Invalid timeline clock')
  return steps * span * (mode === 'FREE' ? 1 : 60 / bpm)
}

export function interpolate(curve: Curve, from: number, to: number, elapsed: number, length: number) {
  if (elapsed >= length) return to
  if (elapsed <= 0) return from
  const x = elapsed / length
  const weights = {
    STEP: 0,
    LINEAR: x,
    SMOOTH: x * x * (3 - 2 * x),
    EXP: (16 ** x - 1) / 15,
    LOG: Math.log1p(15 * x) / Math.log(16),
  }
  return from + (to - from) * weights[curve]
}
