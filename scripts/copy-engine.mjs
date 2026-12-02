import { cpSync, mkdirSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dest = join(root, 'public', 'engine')
mkdirSync(dest, { recursive: true })

for (const name of ['stockfish-19-lite-single.js', 'stockfish-19-lite-single.wasm']) {
  rmSync(join(dest, name), { force: true })
}

for (const file of [
  ['stockfish/bin/stockfish-19-single.js', 'stockfish-19-single.js'],
  ['stockfish/bin/stockfish-19-single.wasm', 'stockfish-19-single.wasm'],
  ['stockfish/Copying.txt', 'COPYING.txt'],
]) {
  cpSync(require.resolve(file[0]), join(dest, file[1]))
}
