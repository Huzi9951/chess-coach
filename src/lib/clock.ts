import type { HumanColor } from './game.ts'

export type Clock = {
  initial: number
  white: number
  black: number
  whiteMoved: boolean
  blackMoved: boolean
  running: HumanColor | null
  markedAt: number
  flag: HumanColor | null
}

export type ClockMsg = {
  initial: number
  white: number
  black: number
  whiteMoved: boolean
  blackMoved: boolean
  run: HumanColor | null
  flag: HumanColor | null
}

export function createClock(minutes: number, now: number): Clock {
  const ms = Math.round(minutes * 60_000)
  return {
    initial: ms,
    white: ms,
    black: ms,
    whiteMoved: false,
    blackMoved: false,
    running: null,
    markedAt: now,
    flag: null,
  }
}

export function sample(clock: Clock, now: number): Clock {
  if (!clock.running || clock.flag) return { ...clock, markedAt: now }
  const key = clock.running === 'w' ? 'white' : 'black'
  const left = clock[key] - Math.max(0, now - clock.markedAt)
  if (left > 0) return { ...clock, [key]: left, markedAt: now }
  return { ...clock, [key]: 0, running: null, markedAt: now, flag: clock.running }
}

function arm(clock: Clock, turn: HumanColor): Clock {
  const moved = turn === 'w' ? clock.whiteMoved : clock.blackMoved
  return { ...clock, running: moved && !clock.flag ? turn : null }
}

export function stopClock(clock: Clock, now: number): Clock {
  return { ...sample(clock, now), running: null }
}

export function onPlayed(clock: Clock, mover: HumanColor, now: number): Clock {
  const sampled = sample(clock, now)
  if (sampled.flag) return sampled
  return arm(
    {
      ...sampled,
      whiteMoved: sampled.whiteMoved || mover === 'w',
      blackMoved: sampled.blackMoved || mover === 'b',
    },
    mover === 'w' ? 'b' : 'w',
  )
}

export function displayMs(clock: Clock, side: HumanColor, now: number): number {
  if (clock.running !== side || clock.flag) return side === 'w' ? clock.white : clock.black
  return Math.max(0, (side === 'w' ? clock.white : clock.black) - Math.max(0, now - clock.markedAt))
}

export function formatClock(ms: number): string {
  const sec = ms <= 0 ? 0 : Math.ceil(ms / 1000)
  const minutes = Math.floor(sec / 60)
  const seconds = sec % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

export function toMsg(clock: Clock, now: number): { msg: ClockMsg; clock: Clock } {
  const sampled = sample(clock, now)
  return {
    clock: sampled,
    msg: {
      initial: sampled.initial,
      white: sampled.white,
      black: sampled.black,
      whiteMoved: sampled.whiteMoved,
      blackMoved: sampled.blackMoved,
      run: sampled.running,
      flag: sampled.flag,
    },
  }
}

export function fromMsg(msg: ClockMsg, now: number): Clock {
  return {
    initial: msg.initial,
    white: msg.white,
    black: msg.black,
    whiteMoved: msg.whiteMoved,
    blackMoved: msg.blackMoved,
    running: msg.run,
    markedAt: now,
    flag: msg.flag,
  }
}

export function timeResult(clock: Clock | null): string | null {
  if (!clock?.flag) return null
  return clock.flag === 'w' ? 'Black wins on time' : 'White wins on time'
}

export function isClockMsg(value: unknown): value is ClockMsg {
  if (!value || typeof value !== 'object') return false
  const clock = value as ClockMsg
  const side = (side: unknown) => side === 'w' || side === 'b' || side === null
  return (
    typeof clock.initial === 'number' &&
    typeof clock.white === 'number' &&
    typeof clock.black === 'number' &&
    typeof clock.whiteMoved === 'boolean' &&
    typeof clock.blackMoved === 'boolean' &&
    side(clock.run) &&
    side(clock.flag)
  )
}
