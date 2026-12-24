export const cabinLayers = ['window', 'roof', 'fire', 'wind', 'thunder', 'vinyl', 'tape', 'room'] as const
const schema = 'sol1.cabin/1'

export interface CabinConfig {
  schema: typeof schema
  seed: number
  levels: [number, number, number, number, number, number, number, number]
}

export function parseCabin(value: unknown): CabinConfig | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const scene = value as Record<string, unknown>
  const { seed, levels } = scene
  if (scene.schema !== schema || typeof seed !== 'number' ||
      !Number.isInteger(seed) || seed < 1 || seed > 0xffffffff ||
      !Array.isArray(levels) || levels.length !== cabinLayers.length) return null

  const validated = Array.from(levels)
  if (validated.some(level => !Number.isInteger(level) || level < 0 || level > 100)) return null
  return { schema, seed, levels: validated as CabinConfig['levels'] }
}
