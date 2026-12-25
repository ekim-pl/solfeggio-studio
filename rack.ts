// SPDX-License-Identifier: MIT
import { frequencies } from './settings.js'
import { drums } from './rhythm.js'

export const rackSchema = 'sol1.rack/1'
export const rackBuses = [
  ...frequencies.map(hz => String(hz)), ...drums, 'keys', 'env-a', 'env-b', 'cabin', 'master',
] as const
export const rackTypes = [
  'off', 'filter', 'tape', 'compressor', 'sidechain', 'pan', 'delay', 'reverb',
  'shimmer', 'chorus', 'wow', 'freeze',
] as const
export const rackCost = [0, 1, 1, 2, 1, 1, 2, 4, 6, 3, 3, 4] as const
export const rackLimits = { slots: 3, cost: 24, banks: 4, frames: 8192 } as const
export interface Insert {
  type: typeof rackTypes[number]
  mix: number
  amount: number
  bypass: boolean
}
export interface RackConfig {
  schema: typeof rackSchema
  chains: [Insert, Insert, Insert][]
}
export function emptyRack(): RackConfig {
  const off = (): Insert => ({ type: 'off', mix: 35, amount: 50, bypass: false })
  return { schema: rackSchema, chains: rackBuses.map(() => [off(), off(), off()]) }
}

function percent(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 100
}

// The renderer assigns physical memory banks locally. Never accept bank IDs
// or state from a project. Bypassed effects still reserve their full cost.
export function parseRack(input: unknown): RackConfig | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null
  const { schema, chains } = input as Record<string, unknown>
  if (schema !== rackSchema || !Array.isArray(chains) || chains.length !== rackBuses.length)
    return null
  const result = emptyRack()
  let cost = 0, banks = 0
  for (const [bus, chain] of chains.entries()) {
    if (!Array.isArray(chain) || chain.length !== rackLimits.slots) return null
    for (const [slot, entry] of chain.entries()) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null
      const { type, mix, amount, bypass } = entry as Record<string, unknown>
      const index = rackTypes.findIndex(name => name === type)
      if (index < 0 || !percent(mix) || !percent(amount) || typeof bypass !== 'boolean')
        return null
      cost += rackCost[index]
      if (index >= rackTypes.indexOf('delay')) banks++
      if (banks > rackLimits.banks || cost > rackLimits.cost) return null
      result.chains[bus][slot] = { type: rackTypes[index], mix, amount, bypass }
    }
  }
  return result
}
