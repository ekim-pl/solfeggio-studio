import { z } from 'zod'
export const profiles = ['classic', 'drone', 'evolve', 'random'] as const
const dial = z.int().min(0).max(100)
export const effectsSchema = z.strictObject({
  mode: z.enum(profiles).optional(),
  pan: z.array(dial).length(9),
  motion: dial,
  speed: dial,
  noise: dial,
  color: dial,
  delay: dial,
  feedback: dial,
  reverb: dial,
  decay: dial,
  session: z.int().min(0).max(5),
  fade: z.int().min(0).max(30),
})
export type Effects = z.infer<typeof effectsSchema>
export function flat(): Effects {
  return {
    pan: Array(9).fill(50),
    motion: 0,
    speed: 40,
    noise: 0,
    color: 50,
    delay: 0,
    feedback: 35,
    reverb: 0,
    decay: 55,
    session: 0,
    fade: 5,
  }
}
export function fxBytes(f: Effects) {
  return [
    ...f.pan,
    f.motion,
    f.speed,
    f.noise,
    f.color,
    f.delay,
    f.feedback,
    f.reverb,
    f.decay,
    f.session,
    f.fade,
    2 + 8 * profiles.indexOf(f.mode ?? 'classic'),
  ]
}
export function parseFx(bytes: Uint8Array) {
  if (bytes.length !== 20 || (bytes[19] & 7) !== 2) return null
  const mode = profiles[bytes[19] >> 3]
  if (!mode) return null
  const [motion, speed, noise, color, delay, feedback, reverb, decay, session, fade] =
    bytes.subarray(9)
  const result = effectsSchema.safeParse({
    ...(mode === 'classic' ? {} : { mode }),
    pan: Array.from(bytes.subarray(0, 9)),
    motion,
    speed,
    noise,
    color,
    delay,
    feedback,
    reverb,
    decay,
    session,
    fade,
  })
  return result.success ? result.data : null
}
