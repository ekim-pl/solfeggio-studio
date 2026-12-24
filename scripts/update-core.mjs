import { chmodSync, copyFileSync } from 'node:fs'
copyFileSync('../solfeggio-core/build/sol.wasm', 'public/sol.wasm')
chmodSync('public/sol.wasm', 0o644)
