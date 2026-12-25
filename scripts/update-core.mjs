import { execFileSync } from 'node:child_process'
import { chmodSync, copyFileSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const studio = fileURLToPath(new URL('../', import.meta.url))
const firmware = ['../solfeggio-fm1', '../sol-1'].map(dir => resolve(studio, dir))
  .find(dir => statSync(dir, { throwIfNoEntry: false })?.isDirectory()) ?? resolve(studio, '../solfeggio-fm1')
const override = process.env.SOL_CORE_DIR
const candidates = override === undefined
  ? [resolve(studio, '../solfeggio-core'), join(firmware, 'core')]
  : [resolve(override)]
const isFile = (file) => statSync(file, { throwIfNoEntry: false })?.isFile()
const git = (cwd, ...args) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const core = override !== '' && candidates.find((candidate) =>
  isFile(join(candidate, 'Makefile')) && isFile(join(candidate, 'render.c')))
if (!core || git(core, 'rev-parse', '--show-toplevel') !== core) {
  throw new Error(`SOL_CORE_DIR must point to a Core checkout: ${candidates.join(', ')}`)
}

const revision = git(core, 'rev-parse', 'HEAD')
if (statSync(join(firmware, '.git'), { throwIfNoEntry: false })) {
  const pinned = git(firmware, 'rev-parse', 'HEAD:core')
  if (revision !== pinned) throw new Error(`Core revision ${revision} differs from firmware pin ${pinned}`)
}
if (git(core, 'status', '--porcelain')) throw new Error(`Core has uncommitted changes: ${core}`)
execFileSync('make', ['wasm'], { cwd: core, stdio: 'inherit' })

const artifact = join(core, 'build/sol.wasm')
if (!WebAssembly.validate(readFileSync(artifact))) throw new Error(`Invalid WASM: ${artifact}`)
const publicDir = join(studio, 'public')
const staging = mkdtempSync(join(publicDir, '.sol-wasm-'))
try {
  const ready = join(staging, 'sol.wasm')
  copyFileSync(artifact, ready)
  chmodSync(ready, 0o644)
  renameSync(ready, join(publicDir, 'sol.wasm'))
} finally {
  rmSync(staging, { recursive: true, force: true })
}
console.log(`Updated public/sol.wasm from Core ${revision}`)
