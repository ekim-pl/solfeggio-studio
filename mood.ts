// SPDX-License-Identifier: MIT
export const moodLanes = ['glass', 'roof', 'fire', 'wind', 'thunder', 'vinyl', 'tape',
  'room', 'sol', 'envA', 'envB', 'rhythm', 'keys', 'automation'] as const
export const moodLocks = ['open', 'hard', 'adaptive'] as const
export const moodThemes = ['dark', 'light', 'night'] as const
export const moodViews = ['wave', 'spectrum', 'organic', 'frequencies', 'rhythm'] as const
export interface MoodControls {
  mood: number
  energy: number
  density: number
  evolution: number
  evolve: boolean
  locks: (typeof moodLocks[number])[]
  theme: typeof moodThemes[number]
  view: typeof moodViews[number]
}

export function defaultMood(): MoodControls {
  return { mood: 50, energy: 50, density: 50, evolution: 25, evolve: false,
    locks: moodLanes.map(() => 'open'), theme: 'dark', view: 'wave' }
}

// Local control state only. Restoring it must never issue GENERATE or PLAY.
export function parseMood(value: unknown): MoodControls | null {
  if (!value || typeof value !== 'object') return null
  const { mood, energy, density, evolution, evolve, locks, theme, view } = value as MoodControls
  if (![mood, energy, density, evolution].every(n => Number.isInteger(n) && n >= 0 && n <= 100) ||
      typeof evolve !== 'boolean' || !moodThemes.includes(theme) || !moodViews.includes(view) ||
      !Array.isArray(locks) || locks.length !== moodLanes.length ||
      !moodLanes.every((_, i) => moodLocks.includes(locks[i]))) return null
  return { mood, energy, density, evolution, evolve, locks: [...locks], theme, view }
}
