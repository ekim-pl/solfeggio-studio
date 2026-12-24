import { copyFileSync } from 'node:fs'
copyFileSync('../solfeggio-core/build/sol.wasm', 'public/sol.wasm')
