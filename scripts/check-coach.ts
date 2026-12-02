import { Chess } from 'chess.js'
import { explain, whiteScore } from '../src/lib/coach.ts'

const start = new Chess()
const opening = explain({
  fen: start.fen(),
  lastMove: null,
  lines: [
    {
      multipv: 1,
      depth: 12,
      score: { kind: 'cp', value: 28 },
      pv: ['e2e4', 'e7e5', 'g1f3'],
    },
    {
      multipv: 2,
      depth: 12,
      score: { kind: 'cp', value: 22 },
      pv: ['d2d4', 'd7d5'],
    },
  ],
  previous: null,
})

if (!opening.headline.includes('White')) throw new Error(`headline: ${opening.headline}`)
if (!opening.paragraphs.some((line) => line.includes('e4'))) {
  throw new Error(`missing e4: ${opening.paragraphs.join(' | ')}`)
}
if (opening.arrows[0]?.endSquare !== 'e4') throw new Error('arrow should point at e4')

start.move('e4')
const afterE4 = start.history({ verbose: true }).at(-1) ?? null
const blackToMove = explain({
  fen: start.fen(),
  lastMove: afterE4,
  lines: [
    {
      multipv: 1,
      depth: 12,
      score: { kind: 'cp', value: 20 },
      pv: ['e7e5', 'g1f3', 'b8c6'],
    },
  ],
  previous: { score: whiteScore({ kind: 'cp', value: 28 }, 'w'), depth: 12 },
})

if (blackToMove.headline !== 'White played e4') throw new Error(blackToMove.headline)
if (!blackToMove.paragraphs[0]?.includes('bishop')) throw new Error(blackToMove.paragraphs[0] ?? '')
if (!blackToMove.paragraphs.some((line) => line.includes('e5'))) {
  throw new Error(blackToMove.paragraphs.join(' | '))
}

const mate = new Chess('7k/5Q2/6K1/8/8/8/8/8 w - - 0 1')
mate.move('Qg7')
const over = explain({
  fen: mate.fen(),
  lastMove: mate.history({ verbose: true }).at(-1) ?? null,
  lines: [],
  previous: null,
})
if (!over.over || over.headline !== 'White wins') throw new Error(over.headline)

console.log('coach checks passed')
