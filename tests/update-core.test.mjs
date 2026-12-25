import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

for (const repo of ['solfeggio-fm1', 'sol-1']) test('WASM update finds Core in ' + repo + ' and preserves Studio on failure', (t) => {
  const temp = mkdtempSync(join(tmpdir(), 'sol sources '))
  t.after(() => rmSync(temp, { recursive: true, force: true }))
  const studio = join(temp, 'solfeggio-studio')
  const core = join(temp, repo, 'core')
  mkdirSync(join(studio, 'public'), { recursive: true })
  mkdirSync(join(studio, 'scripts'))
  mkdirSync(core, { recursive: true })
  const dest = join(studio, 'public/sol.wasm')
  writeFileSync(dest, 'previous')
  writeFileSync(join(core, 'Makefile'), 'wasm:\n\tmkdir -p build\n\tprintf "\\000asm\\001\\000\\000\\000" > build/sol.wasm\n')
  writeFileSync(join(core, '.gitignore'), 'build/\n')
  writeFileSync(join(core, 'render.c'), '')
  const git = (...args) => execFileSync('git', args, { cwd: core })
  git('init', '-q')
  git('add', 'Makefile', '.gitignore', 'render.c')
  git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.test', 'commit', '-qm', 'Fixture')
  const script = join(studio, 'scripts/update-core.mjs')
  copyFileSync(new URL('../scripts/update-core.mjs', import.meta.url), script)
  const env = { ...process.env }
  delete env.SOL_CORE_DIR
  const run = (extraEnv = {}) => spawnSync(process.execPath, [script], { cwd: studio, env: { ...env, ...extraEnv }, encoding: 'utf8' })
  const invalid = run({ SOL_CORE_DIR: join(temp, 'missing') })
  assert.notEqual(invalid.status, 0)
  assert.equal(readFileSync(dest, 'utf8'), 'previous')
  const ok = run()
  assert.equal(ok.status, 0, ok.stderr)
  assert.ok(WebAssembly.validate(readFileSync(dest)))
  writeFileSync(join(core, 'Makefile'), 'wasm:\n\tfalse\n')
  git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.test', 'commit', '-qam', 'Broken build')
  assert.notEqual(run().status, 0)
  assert.ok(WebAssembly.validate(readFileSync(dest)))
})
