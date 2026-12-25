// SPDX-License-Identifier: MIT
import { readFileSync, writeFileSync } from 'node:fs'
import { projectBackup } from '../dist/project.js'
const [, , source, slot, dest] = process.argv
if (!source || !['1', '2'].includes(slot) || !dest) throw Error('Usage: project-backup.mjs flash.bin 1|2 project.slp')
const backup = projectBackup(readFileSync(source), Number(slot))
if (!backup) throw Error('No complete SLP1 project in this slot')
const { data, ...summary } = backup
writeFileSync(dest, data, { mode: 0o600, flag: 'wx' })
console.log(summary)
