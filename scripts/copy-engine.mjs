import { cpSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dest = join(root, 'public', 'engine')
mkdirSync(dest, { recursive: true })

for (const file of [
  'stockfish/bin/stockfish-19-lite-single.js',
  'stockfish/bin/stockfish-19-lite-single.wasm',
  'stockfish/Copying.txt',
]) {
  const source = require.resolve(file)
  const name = file.endsWith('Copying.txt') ? 'COPYING.txt' : file.split('/').pop()
  cpSync(source, join(dest, name))
}
