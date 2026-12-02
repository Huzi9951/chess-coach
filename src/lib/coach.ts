import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'
import type { CpScore, EngineLine } from './engine.ts'

export type StoredEval = {
  score: CpScore
  depth: number
}

export type CoachArrow = {
  startSquare: string
  endSquare: string
  color: string
}

export type CoachReport = {
  headline: string
  paragraphs: string[]
  evalLabel: string
  whiteShare: number
  variation: string[]
  alternatives: string[]
  arrows: CoachArrow[]
  over: boolean
}

const PIECE_NAME: Record<PieceSymbol, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
}

const PIECE_VALUE: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 100,
}

const HOME: Record<string, PieceSymbol> = {
  b1: 'n',
  g1: 'n',
  c1: 'b',
  f1: 'b',
  b8: 'n',
  g8: 'n',
  c8: 'b',
  f8: 'b',
}

const OPENING: Record<string, string> = {
  e4: 'It opens diagonals for the queen and the light-squared bishop.',
  d4: 'It claims central space and keeps the queen’s bishop flexible.',
  c4: 'It fights for the center from the flank.',
  Nf3: 'It develops the knight toward the center without fixing the pawns.',
  Nc3: 'It develops the knight and adds a defender to the center.',
  e5: 'It answers in the center and frees the dark-squared bishop.',
  c5: 'It fights for the d4 square from the flank.',
  e6: 'It prepares a pawn strike in the center.',
  c6: 'It prepares d5 with the pawn already supported.',
  Nf6: 'It develops the knight and eyes the center.',
  d5: 'It challenges the center directly.',
  g3: 'It prepares to fianchetto the light-squared bishop.',
  b3: 'It prepares to fianchetto the dark-squared bishop.',
}

const ARROW_COLORS = ['#1f7a4d', '#2a628a', '#8d6a32']

export function whiteScore(score: CpScore, turn: Color): CpScore {
  if (turn === 'w') return score
  if (score.kind === 'cp') return { kind: 'cp', value: -score.value }
  return { kind: 'mate', value: -score.value }
}

export function formatEval(score: CpScore): string {
  if (score.kind === 'mate') {
    const marks = `M${Math.abs(score.value)}`
    return score.value > 0 ? marks : `-${marks}`
  }
  const pawns = score.value / 100
  const rounded = (Math.round(Math.abs(pawns) * 10) / 10).toFixed(1)
  if (pawns > 0) return `+${rounded}`
  if (pawns < 0) return `-${rounded}`
  return '0.0'
}

export function whiteShare(score: CpScore): number {
  if (score.kind === 'mate') return score.value > 0 ? 1 : 0
  const clamped = Math.max(-1000, Math.min(1000, score.value))
  const win = 2 / (1 + Math.exp(-0.004 * clamped)) - 1
  return (win + 1) / 2
}

function pieceName(piece: PieceSymbol): string {
  return PIECE_NAME[piece]
}

function sideName(color: Color): string {
  return color === 'w' ? 'White' : 'Black'
}

function isDevelopment(move: Move): boolean {
  return HOME[move.from] === move.piece && !move.isCapture()
}

function givesCheck(move: Move): boolean {
  return move.san.includes('+') || move.san.includes('#')
}

function moveIdea(move: Move): string {
  const opening = OPENING[move.san]
  if (opening) return opening
  if (move.isKingsideCastle()) {
    return 'The king castles kingside, and the rook moves toward the center.'
  }
  if (move.isQueensideCastle()) {
    return 'The king castles queenside, and the rook slides toward the center.'
  }
  if (move.isPromotion()) {
    const made = `The pawn promotes to a ${pieceName(move.promotion ?? 'q')}`
    return givesCheck(move) ? `${made} and gives check.` : `${made}.`
  }
  if (move.isCapture()) {
    const taken = pieceName(move.captured ?? 'p')
    return givesCheck(move)
      ? `This captures the ${taken} on ${move.to} and gives check.`
      : `This captures the ${taken} on ${move.to}.`
  }
  if (move.isBigPawn()) return 'This pushes the pawn two squares and claims space.'
  if (isDevelopment(move)) return `This develops the ${pieceName(move.piece)}.`
  if (givesCheck(move)) return 'This gives check.'
  if (move.piece === 'p') return `This advances the pawn to ${move.to}.`
  if (move.piece === 'k') return 'The king steps to a new square.'
  return `The ${pieceName(move.piece)} moves to ${move.to}.`
}

function threatSentence(move: Move): string | null {
  const chess = new Chess(move.after)
  const moved = chess.get(move.to)
  if (!moved || moved.type === 'k' || moved.type === 'p') return null
  const enemy: Color = moved.color === 'w' ? 'b' : 'w'
  const hits: string[] = []
  for (const row of chess.board()) {
    for (const piece of row) {
      if (!piece || piece.color !== enemy || piece.type === 'k' || piece.type === 'p') continue
      const attackers = chess.attackers(piece.square, moved.color)
      if (!attackers.includes(move.to)) continue
      hits.push(`${pieceName(piece.type)} on ${piece.square}`)
    }
  }
  if (hits.length === 0) return null
  return `From ${move.to} that ${pieceName(moved.type)} attacks the ${hits.slice(0, 2).join(' and ')}.`
}

function swingSentence(lastMove: Move, previous: StoredEval | null, current: StoredEval | null): string {
  if (!previous || !current || previous.depth < 10 || current.depth < 10) return ''
  const before = centipawns(previous.score)
  const after = centipawns(current.score)
  const whiteGain = after - before
  const gain = lastMove.color === 'w' ? whiteGain : -whiteGain
  if (gain >= 9000) return 'That decides the game.'
  if (gain <= -9000) return 'That loses by force.'
  if (gain >= 180) return 'That is a strong move and clearly improves the position.'
  if (gain >= 70) return 'That is a useful move and leaves them a little better off.'
  if (gain >= -40) return 'That keeps the position in balance.'
  if (gain >= -140) return 'That is a little loose and gives something back.'
  return 'That is a mistake and hands over the advantage.'
}

function centipawns(score: CpScore): number {
  if (score.kind === 'mate') return score.value > 0 ? 10000 : -10000
  return score.value
}

function assessment(score: CpScore): string {
  if (score.kind === 'mate') {
    if (score.value > 0) return `White has a forced mate in ${score.value}.`
    return `Black has a forced mate in ${Math.abs(score.value)}.`
  }
  const cp = score.value
  if (cp > 300) return 'White is clearly better.'
  if (cp > 120) return 'White has the better chances.'
  if (cp > 40) return 'White is slightly better.'
  if (cp >= -40) return 'The chances are about level.'
  if (cp >= -120) return 'Black is slightly better.'
  if (cp >= -300) return 'Black has the better chances.'
  return 'Black is clearly better.'
}

function sanLine(fen: string, pv: string[]): { san: string[]; from: string; to: string } | null {
  const chess = new Chess(fen)
  const san: string[] = []
  let from = ''
  let to = ''
  for (const uci of pv) {
    if (uci.length < 4) break
    try {
      const move = chess.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length > 4 ? uci[4] : undefined,
      })
      if (!from) {
        from = move.from
        to = move.to
      }
      san.push(move.san)
    } catch {
      break
    }
  }
  if (!san[0] || !from || !to) return null
  return { san, from, to }
}

function replySentence(fen: string, san: string[], uci: string[], score: CpScore): string {
  const chess = new Chess(fen)
  let move: Move
  try {
    move = chess.move({
      from: uci[0].slice(0, 2),
      to: uci[0].slice(2, 4),
      promotion: uci[0].length > 4 ? uci[0][4] : undefined,
    })
  } catch {
    return `The best reply is ${san[0]}.`
  }
  if (score.kind === 'mate' && score.value > 0) {
    const steps = score.value === 1 ? 'one move' : `${score.value} moves`
    return `There is a forced mate in ${steps}. Start with ${san[0]}.`
  }
  if (score.kind === 'mate' && score.value < 0) {
    return `The opponent has a forced mate. The toughest defense starts with ${san[0]}.`
  }
  let action = 'a steady continuation'
  if (move.isKingsideCastle() || move.isQueensideCastle()) action = 'castling to safety'
  else if (move.isCapture()) action = `capturing the ${pieceName(move.captured ?? 'p')} on ${move.to}`
  else if (givesCheck(move)) action = 'giving check'
  else if (isDevelopment(move)) action = `developing the ${pieceName(move.piece)}`
  else if (move.piece === 'p') action = 'advancing a pawn'
  const preview = san.slice(0, 4).join(' ')
  const line = san.length > 1 ? ` The line runs ${preview}.` : ''
  return `The best reply is ${san[0]}, ${action}.${line}`
}

function hangingNotes(fen: string, ignoreSquare: string | null): string[] {
  const chess = new Chess(fen)
  const notes: { text: string; value: number }[] = []
  for (const row of chess.board()) {
    for (const piece of row) {
      if (!piece || piece.type === 'k' || piece.type === 'p') continue
      if (piece.square === ignoreSquare) continue
      const enemy: Color = piece.color === 'w' ? 'b' : 'w'
      const attackers = chess.attackers(piece.square, enemy)
      if (attackers.length === 0) continue
      const defenders = chess.attackers(piece.square, piece.color)
      const cheapest = Math.min(...attackers.map((square) => PIECE_VALUE[chess.get(square)?.type ?? 'q']))
      const value = PIECE_VALUE[piece.type]
      const owner = sideName(piece.color)
      const name = pieceName(piece.type)
      if (defenders.length === 0 && value >= 3) {
        notes.push({
          value,
          text: `The ${owner} ${name} on ${piece.square} is attacked and has no defender.`,
        })
      } else if (cheapest < value) {
        notes.push({
          value,
          text: `The ${owner} ${name} on ${piece.square} can be taken by a less valuable piece.`,
        })
      }
    }
  }
  notes.sort((a, b) => b.value - a.value)
  return notes.slice(0, 2).map((note) => note.text)
}

function terminal(chess: Chess, lastMove: Move | null): CoachReport | null {
  if (chess.isCheckmate()) {
    const winner = sideName(chess.turn() === 'w' ? 'b' : 'w')
    return {
      headline: `${winner} wins`,
      paragraphs: [lastMove ? moveIdea(lastMove) : 'The king is caught.', 'That is checkmate.'].filter(Boolean),
      evalLabel: winner === 'White' ? '1–0' : '0–1',
      whiteShare: winner === 'White' ? 1 : 0,
      variation: [],
      alternatives: [],
      arrows: [],
      over: true,
    }
  }
  if (chess.isDraw()) {
    let why = 'The game is a draw.'
    if (chess.isStalemate()) why = 'Stalemate. Neither side wins.'
    else if (chess.isThreefoldRepetition()) why = 'Draw by threefold repetition.'
    else if (chess.isInsufficientMaterial()) why = 'Draw by insufficient material.'
    else why = 'Draw by the fifty-move rule or a dead position.'
    return {
      headline: 'Draw',
      paragraphs: [lastMove ? moveIdea(lastMove) : '', why].filter((line) => line.length > 0),
      evalLabel: '½–½',
      whiteShare: 0.5,
      variation: [],
      alternatives: [],
      arrows: [],
      over: true,
    }
  }
  return null
}

export function explain(args: {
  fen: string
  lastMove: Move | null
  lines: EngineLine[]
  previous: StoredEval | null
}): CoachReport {
  const chess = new Chess(args.fen)
  const done = terminal(chess, args.lastMove)
  if (done) return done

  const turn = chess.turn()
  const top = args.lines[0]
  const current: StoredEval | null = top ? { score: whiteScore(top.score, turn), depth: top.depth } : null
  const paragraphs: string[] = []

  if (args.lastMove) {
    const parts = [
      moveIdea(args.lastMove),
      threatSentence(args.lastMove),
      swingSentence(args.lastMove, args.previous, current),
    ].filter((part): part is string => Boolean(part))
    paragraphs.push(parts.join(' '))
  }

  const read: { san: string[]; from: string; to: string }[] = []
  for (const line of args.lines) {
    const parsed = sanLine(args.fen, line.pv)
    if (parsed) read.push(parsed)
  }

  const arrows: CoachArrow[] = []
  const seen = new Set<string>()
  read.forEach((line, index) => {
    const key = `${line.from}${line.to}`
    if (seen.has(key) || index > 2) return
    seen.add(key)
    arrows.push({
      startSquare: line.from,
      endSquare: line.to,
      color: ARROW_COLORS[index] ?? ARROW_COLORS[0],
    })
  })

  if (current) paragraphs.push(assessment(current.score))
  if (read[0] && top) paragraphs.push(replySentence(args.fen, read[0].san, top.pv, top.score))

  const alternatives = read.slice(1, 3).map((line) => line.san[0]).filter((san): san is string => Boolean(san))
  if (alternatives.length === 1) paragraphs.push(`Another try is ${alternatives[0]}.`)
  if (alternatives.length === 2) paragraphs.push(`Other tries: ${alternatives[0]} and ${alternatives[1]}.`)

  const hanging = hangingNotes(args.fen, read[0]?.to ?? null)
  if (hanging.length) paragraphs.push(hanging.join(' '))

  const headline = args.lastMove
    ? `${sideName(args.lastMove.color)} played ${args.lastMove.san}`
    : `${sideName(turn)} to move`

  return {
    headline,
    paragraphs,
    evalLabel: current ? formatEval(current.score) : '0.0',
    whiteShare: current ? whiteShare(current.score) : 0.5,
    variation: read[0]?.san.slice(0, 6) ?? [],
    alternatives,
    arrows,
    over: false,
  }
}

export function isSquare(value: string | null | undefined): value is Square {
  return !!value && /^[a-h][1-8]$/.test(value)
}
