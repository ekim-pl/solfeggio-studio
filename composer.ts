// SPDX-License-Identifier: MIT
import { setFrame } from './link.js'
import type { Studio } from './presets.js'

export const composerMode = 4
export const muteOffset = 40, soloOffset = 44
export const toneOffset = (i: number) => 84 + 6 * i
export const laneOffset = (i: number) => 2992 + 458 * i
export const levelOffset = (i: number) => i < 9 ? toneOffset(i) + 1 : i === 15 ? 64 : laneOffset(i - 9) + 457

export function changeMode(bytes: Uint8Array, mode: number) {
  // The two words hold evolution state in the other modes.
  if ((bytes[16] >= composerMode) !== (mode >= composerMode)) bytes.fill(0, muteOffset, soloOffset + 4)
  bytes[16] = mode
}

export function importMix(bytes: Uint8Array, view: DataView, settings: Studio) {
  // Use the same selection, tuning and solo rules as Studio Link v2.
  const scene = setFrame(settings, 0, 0).slice(9)
  for (let i = 0; i < 9; i++) {
    const source = 1 + 6 * i, at = toneOffset(i)
    bytes.set(scene.slice(source, source + 4), at)
    // Link encodes tuned voices with a +32 marker and splits seeds at bit 7.
    if (bytes[at + 3] >= 32) bytes[at + 3] -= 32
    view.setUint16(at + 4, scene[source + 4] + 128 * scene[source + 5], true)
  }
  bytes[138] = scene[0]
  bytes.set(scene.slice(55, 75), 140)
}

// SLP1 mode 5 offsets are fixed by Core include/score.h and include/project.h.
export const scoreMode = 5, score = 10860
export const patternAt = (p: number) => score + 64 + 920 * p
export const currentPattern = (b: Uint8Array) => patternAt(b[score + 4])
export const loopAt = (b: Uint8Array) => currentPattern(b) + 612
export const laneSteps = (b: Uint8Array, i: number) => currentPattern(b) + 68 * i
const drumRow = (b: Uint8Array, i: number) => currentPattern(b) + 868 + 8 * i

export function drumOn(b: Uint8Array, i: number, step: number) {
  if (b[16] !== scoreMode || !(b[currentPattern(b) + 917] & (1 << i)))
    return !!b[laneOffset(i) + step * 7]
  return !!(b[drumRow(b, i) + (step >> 3)] & (1 << (step % 8)))
}

export function toggleDrum(b: Uint8Array, i: number, step: number) {
  if (b[16] !== scoreMode) { b[laneOffset(i) + step * 7] ^= 1; return }
  const flags = currentPattern(b) + 917, row = drumRow(b, i)
  if (!(b[flags] & (1 << i))) {
    b.fill(0, row, row + 8)
    for (let j = 0; j < 64; j++)
      if (drumOn(b, i, j)) b[row + (j >> 3)] |= 1 << (j % 8)
    b[flags] |= 1 << i
  }
  b[row + (step >> 3)] ^= 1 << (step % 8)
}
