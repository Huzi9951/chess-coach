import type { HumanColor } from './game.ts'
import { isClockMsg, type ClockMsg } from './clock.ts'
import { isSquare } from './coach.ts'

export type Seat = 'solo' | 'host' | 'guest'

export type FriendStatus = 'idle' | 'connecting' | 'waiting' | 'connected' | 'closed' | 'replaced' | 'error'

export type StateMsg = {
  t: 'state'
  fen: string
  sans: string[]
  host: HumanColor
  clock?: ClockMsg
}

export type MoveMsg = {
  t: 'move'
  from: string
  to: string
  promotion?: string
}

export type UndoMsg = { t: 'undo' }

export type EndMsg = { t: 'end'; why?: 'replaced' | 'closed' }

export type Wire = StateMsg | MoveMsg | UndoMsg | EndMsg

export function isWire(value: unknown): value is Wire {
  if (!value || typeof value !== 'object') return false
  const kind = (value as { t?: unknown }).t
  if (kind === 'undo' || kind === 'end') return true
  if (kind === 'move') {
    const move = value as MoveMsg
    return isSquare(move.from) && isSquare(move.to)
  }
  if (kind === 'state') {
    const state = value as StateMsg
    return (
      typeof state.fen === 'string' &&
      Array.isArray(state.sans) &&
      (state.host === 'w' || state.host === 'b') &&
      (state.clock === undefined || isClockMsg(state.clock))
    )
  }
  return false
}

export function inviteUrl(peerId: string): string {
  const url = new URL(window.location.href)
  url.search = ''
  url.hash = ''
  url.searchParams.set('join', peerId)
  return url.toString()
}

export function joinIdFromLocation(): string | null {
  return new URLSearchParams(window.location.search).get('join')
}

export function clearJoinParam(): void {
  const url = new URL(window.location.href)
  if (!url.searchParams.has('join')) return
  url.searchParams.delete('join')
  window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`)
}
