import { Chess, type Square } from 'chess.js'

export type PlayMode = 'engine' | 'local'
export type HumanColor = 'w' | 'b'
export type Difficulty = 'casual' | 'club' | 'strong'

export type Level = {
  id: Difficulty
  label: string
  detail: string
  skill: number
  depth: number
  moveTime: number
}

export const LEVELS: Level[] = [
  { id: 'casual', label: 'Casual', detail: 'Misses a lot', skill: 1, depth: 2, moveTime: 200 },
  { id: 'club', label: 'Club', detail: 'Solid and steady', skill: 8, depth: 6, moveTime: 450 },
  { id: 'strong', label: 'Strong', detail: 'Near full strength', skill: 20, depth: 14, moveTime: 900 },
]

export const ANALYSIS = { skill: 20, depth: 12, moveTime: 800, multiPv: 3 }

export function levelById(id: Difficulty): Level {
  return LEVELS.find((level) => level.id === id) ?? LEVELS[1]
}

export function playUci(chess: Chess, uci: string): boolean {
  if (!uci || uci === '(none)' || uci.length < 4) return false
  try {
    chess.move({
      from: uci.slice(0, 2) as Square,
      to: uci.slice(2, 4) as Square,
      promotion: uci.length > 4 ? uci[4] : undefined,
    })
    return true
  } catch {
    return false
  }
}

export function turnLabel(color: 'w' | 'b'): string {
  return color === 'w' ? 'White' : 'Black'
}
