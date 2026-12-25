// SPDX-License-Identifier: MIT
import { frequencies } from './settings.js'

export const rhythmSchema = 'sol1.rhythm/1'
export const drums = ['kick', 'snare', 'hat', 'clap', 'tom', 'bell'] as const
export const kits = ['classic', 'lofi', 'organic'] as const
export const directions = ['forward', 'reverse', 'pingpong', 'random'] as const
export const divisions = [1, 2, 3, 4, 6, 8] as const
type Tuning = typeof frequencies[number]
export interface DrumStep {
  on: boolean
  velocity: number
  chance: number
  hits: number
  tune: Tuning | null
  decay: number | null
  protect: boolean
}
export interface DrumTrack {
  steps: DrumStep[]
  length: number
  division: typeof divisions[number]
  direction: typeof directions[number]
  clock: 'SYNC' | 'FREE'
  swing: number
  human: number
  mutation: number
  tune: Tuning
  decay: number
  level: number
}
export interface Rhythm {
  schema: typeof rhythmSchema
  tracks: DrumTrack[]
  kit: typeof kits[number]
  intensity: number
}

export function defaultRhythm(): Rhythm {
  const notes = [528, 741, 963, 852, 396, 639] as const
  return {
    schema: rhythmSchema, kit: 'classic', intensity: 75,
    tracks: drums.map((_, i) => ({
      length: 64, division: 4, direction: 'forward', clock: 'SYNC',
      swing: 0, human: 0, mutation: 0, tune: notes[i], decay: 50, level: 80,
      steps: Array.from({ length: 64 }, () => ({
        on: false, velocity: 85, chance: 100, hits: 1, tune: null, decay: null, protect: false,
      })),
    })),
  }
}

function integer(n: unknown, min: number, max: number): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max
}
function object(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v)
}
function index(values: readonly unknown[], value: unknown) {
  return values.indexOf(value)
}

// Byte order follows SolRhythm, with BPM owned separately by the session.
// Return only a complete validated buffer. No device writes or SysEx here.
export function rhythmControls(v: unknown): Uint8Array | null {
  if (!object(v) || v.schema !== rhythmSchema || !Array.isArray(v.tracks) ||
      v.tracks.length !== drums.length || index(kits, v.kit) < 0 ||
      !integer(v.intensity, 0, 100)) return null
  const out: number[] = []
  for (const t of v.tracks) {
    if (!object(t) || !Array.isArray(t.steps) || t.steps.length !== 64 ||
        !integer(t.length, 1, 64) || index(divisions, t.division) < 0 ||
        index(directions, t.direction) < 0 || (t.clock !== 'SYNC' && t.clock !== 'FREE') ||
        !integer(t.swing, 0, 50) || !integer(t.human, 0, 100) || !integer(t.mutation, 0, 100) ||
        index(frequencies, t.tune) < 0 || !integer(t.decay, 0, 100) || !integer(t.level, 0, 100))
      return null
    for (const s of t.steps) {
      if (!object(s) || typeof s.on !== 'boolean' || !integer(s.velocity, 1, 100) ||
          !integer(s.chance, 0, 100) || !integer(s.hits, 1, 8) ||
          (s.tune !== null && index(frequencies, s.tune) < 0) ||
          (s.decay !== null && !integer(s.decay, 0, 100)) || typeof s.protect !== 'boolean')
        return null
      out.push(+s.on, s.velocity, s.chance, s.hits, index(frequencies, s.tune) + 1,
        s.decay === null ? 0 : s.decay + 1, +s.protect)
    }
    out.push(t.length, index(divisions, t.division), index(directions, t.direction),
      +(t.clock === 'FREE'), t.swing, t.human, t.mutation, index(frequencies, t.tune), t.decay, t.level)
  }
  out.push(index(kits, v.kit), v.intensity)
  return Uint8Array.from(out)
}
