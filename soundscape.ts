// SPDX-License-Identifier: MIT
// Array order is the source ID used by core/include/soundscape.h.
export const soundscapeSources = [
  { id: 'stream', family: 'water' },
  { id: 'rain', family: 'water' },
  { id: 'surf', family: 'sea' },
  { id: 'leaves', family: 'wind' },
  { id: 'bonfire', family: 'fire' },
  { id: 'woods', family: 'forest' },
  { id: 'vinyl', family: 'recording' },
  { id: 'tape-hiss', family: 'recording' },
  { id: 'white', family: 'noise' },
  { id: 'pink', family: 'noise' },
  { id: 'brown', family: 'noise' },
  { id: 'orbit', family: 'space' },
] as const

export const soundscapeSchema = 'sol1.soundscape/1'
export type SoundscapeSource = typeof soundscapeSources[number]['id']
export interface SoundscapeConfig {
  schema: typeof soundscapeSchema
  source: [SoundscapeSource, SoundscapeSource]
  level: [number, number]
  cabin: number
  interaction: number
}

export function defaultSoundscape(): SoundscapeConfig {
  return { schema: soundscapeSchema, source: ['surf', 'woods'], level: [0, 0],
    cabin: 100, interaction: 0 }
}

function isLevel(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 100
}

function isSource(id: unknown): id is SoundscapeSource {
  return soundscapeSources.some(entry => entry.id === id)
}

export function parseSoundscape(input: unknown): SoundscapeConfig | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null
  const { schema, source, level, cabin, interaction } = input as Record<string, unknown>
  if (schema !== soundscapeSchema || !isLevel(cabin) || !isLevel(interaction) ||
      !Array.isArray(level) || level.length !== 2 || !isLevel(level[0]) || !isLevel(level[1]) ||
      !Array.isArray(source) || source.length !== 2 || !isSource(source[0]) || !isSource(source[1]))
    return null
  return { schema, source: [source[0], source[1]], level: [level[0], level[1]], cabin, interaction }
}

// Validate before mapping to the six fields in SolSoundscape. No SysEx changes.
export function soundscapeControls(input: unknown): Uint8Array | null {
  const config = parseSoundscape(input)
  if (!config) return null
  const ids = config.source.map(id => soundscapeSources.findIndex(entry => entry.id === id))
  return Uint8Array.of(...ids, ...config.level, config.cabin, config.interaction)
}
