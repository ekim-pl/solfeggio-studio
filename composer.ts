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
  if ((bytes[16] === composerMode) !== (mode === composerMode)) bytes.fill(0, muteOffset, soloOffset + 4)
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
