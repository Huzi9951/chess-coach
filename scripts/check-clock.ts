import { createClock, displayMs, onPlayed, sample, stopClock } from '../src/lib/clock.ts'

const start = 1_000_000
const clock = createClock(2, start)
if (clock.white !== 120_000 || clock.running !== null) throw new Error('fresh clock should be idle')

const afterWhite = onPlayed(clock, 'w', start + 30_000)
if (afterWhite.white !== 120_000 || afterWhite.black !== 120_000) throw new Error('first move is free')
if (afterWhite.running !== null || !afterWhite.whiteMoved || afterWhite.blackMoved) {
  throw new Error('black clock stays idle until black moves')
}

const afterBlack = onPlayed(afterWhite, 'b', start + 90_000)
if (afterBlack.running !== 'w' || !afterBlack.blackMoved) throw new Error('white clock starts after both have moved')
if (afterBlack.white !== 120_000) throw new Error('white time is untouched until their next turn')

const ticking = sample(afterBlack, start + 95_000)
if (ticking.white !== 115_000 || ticking.black !== 120_000) throw new Error(`white should lose 5s, got ${ticking.white}`)

const flagged = sample({ ...afterBlack, white: 400 }, start + 95_000)
if (flagged.flag !== 'w' || flagged.white !== 0 || flagged.running !== null) throw new Error('white flags')

const shown = displayMs(afterBlack, 'w', start + 96_000)
if (shown !== 114_000) throw new Error(`display, got ${shown}`)

const stopped = stopClock(afterBlack, start + 96_000)
if (stopped.running !== null) throw new Error('a finished game should stop the clock')
if (stopped.white !== 114_000) throw new Error('stopping keeps the time already used')

console.log('clock ok')
