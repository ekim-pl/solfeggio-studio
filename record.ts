import { pack } from './tuning.js'
import { type Mix, channelMod } from './mix.js'
import { frequencies, durations } from './settings.js'
import { fxBytes } from './effects.js'
export function renderRecord(mix: Mix, seconds: number) {
  if (!mix.fx) throw Error('Missing effects')
  const b = [125, 83, 79, 76, 49, 1, 3, 0, durations.findIndex((n) => n === seconds)]
  for (const [i, hz] of frequencies.entries()) {
    const m = channelMod(mix, hz)
    const [on, step] = pack(mix.tuning?.[i], mix.levels[i] > 0,
      [500, 1000, 2000, 5000].indexOf(m.stepMs))
    b.push(
      on,
      mix.levels[i],
      m.depth,
      step,
      m.seed & 127,
      m.seed >> 7,
    )
  }
  // A silent transition is valid when the user turns the last slider down.
  if (!mix.levels.some(Boolean)) b[9] |= 1
  return Uint8Array.from([...b, -b.reduce((a, n) => a + n, 0) & 127, ...fxBytes(mix.fx)])
}
