import { exerciseConflict } from './conflict-scenario.mjs'

await exerciseConflict()
console.log('Two Studio editors preserved their respective changes, one accepted SET.')
