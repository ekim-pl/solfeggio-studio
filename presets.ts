import { octaves, trims } from './tuning.js'
import { flat } from './effects.js'
import { effectsSchema, type Effects } from './effects.js'
import { z } from 'zod'
import { frequencies, durations, bitrates } from './settings.js'
import type { Mix, Modulation } from './mix.js'

const member = (values: readonly number[]) => z.number().refine((n) => values.includes(n))
const hz = member(frequencies)
const key = z.string().refine((s) => frequencies.some((n) => String(n) === s))
const modulation = z.strictObject({
  depth: z.int().min(0).max(100),
  stepMs: member([500, 1000, 2000, 5000]),
  seed: z.int().min(1).max(9999),
})
export const overridesSchema = z.record(key, modulation)

// Store the dial position even when a switch is off.
const control = modulation.extend({ enabled: z.boolean(), depth: z.int().min(1).max(100) })
export const tuningSchema = z.array(z.strictObject({
  tone: z.int().min(0).max(22), octave: member(octaves), cents: member(trims), warm: z.boolean(),
})).length(frequencies.length)
const studio = z
  .strictObject({
    tuning: tuningSchema.optional(),
    solo: z.boolean(),
    hz,
    selected: z
      .array(hz)
      .max(frequencies.length)
      .refine((a) => a.length === new Set(a).size),
    levels: z.record(key, z.int().min(0).max(100)),
    mod: control,
    overrides: z.record(key, control),
    seconds: member(durations),
    format: z.enum(['mp3', 'wav']),
    kbps: member(bitrates),
  })
  .refine((value) => value.solo || value.selected.length > 0)
const name = z.string().trim().min(1).max(60)
export const presetSchema = z.discriminatedUnion('version', [
  z.strictObject({ version: z.literal(1), name, settings: studio }),
  z.strictObject({
    version: z.literal(2),
    name,
    settings: studio.safeExtend({ fx: effectsSchema }),
  }),
])
export type Studio = z.infer<typeof studio> & { fx?: Effects }
export function makePreset(name: string, settings: Studio) {
  const { fx, ...base } = settings
  return presetSchema.parse(
    fx === undefined ? { name, version: 1, settings: base } : { name, version: 2, settings },
  )
}
export type Control = z.infer<typeof control>
export type Preset = z.infer<typeof presetSchema>
export const initialStudio: Studio = {
  solo: true,
  hz: 528,
  selected: [],
  levels: { 528: 100 },
  mod: { enabled: false, depth: 20, stepMs: 2000, seed: 1 },
  overrides: {},
  seconds: 30,
  format: 'mp3',
  kbps: 192,
}
function effective({ depth, stepMs, seed, enabled }: Control): Modulation {
  return { depth: enabled ? depth : 0, stepMs, seed }
}
export function audioMix({ solo, hz, levels, selected, mod, overrides, fx, tuning }: Studio): Mix {
  const active = solo ? [hz] : selected
  return {
    ...effective(mod),
    ...(tuning ? { tuning, fx: fx ?? flat() } : fx ? { fx } : {}),
    levels: frequencies.map((n) => (active.includes(n) ? (solo ? 100 : (levels[n] ?? 70)) : 0)),
    overrides: Object.fromEntries(
      active.filter((n) => overrides[n]).map((n) => [n, effective(overrides[n])]),
    ),
  }
}
