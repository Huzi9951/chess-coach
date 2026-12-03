import type { PieceSymbol, Square } from 'chess.js'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Chessboard } from 'react-chessboard'
import ohNo from './assets/oh-no.png'
import { CoachPanel } from './components/CoachPanel.tsx'
import { EvalBar } from './components/EvalBar.tsx'
import { MoveList } from './components/MoveList.tsx'
import { displayMs, formatClock, type Clock } from './lib/clock.ts'
import { isSquare } from './lib/coach.ts'
import { LEVELS, turnLabel, type Difficulty, type HumanColor } from './lib/game.ts'
import { playMove, startParty, stopParty } from './lib/sound.ts'
import { useChessTable, type TimePick } from './useChessTable.ts'

const PROMOTION: { id: PieceSymbol; label: string }[] = [
  { id: 'q', label: 'Queen' },
  { id: 'r', label: 'Rook' },
  { id: 'b', label: 'Bishop' },
  { id: 'n', label: 'Knight' },
]

export default function App() {
  const table = useChessTable()
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const heard = useRef(table.history.length)
  const [dismissedWin, setDismissedWin] = useState<string | null>(null)
  const victory = victoryTitle(table)
  const party = friendParty(table)
  const splash = party ? table.result : victory
  useEffect(() => {
    if (table.history.length > heard.current) playMove(Boolean(table.history.at(-1)?.captured))
    heard.current = table.history.length
  }, [table.history])
  const squareStyles: Record<string, CSSProperties> = {}

  if (table.displayLastMove) {
    squareStyles[table.displayLastMove.from] = { backgroundColor: 'rgba(155, 199, 0, 0.45)' }
    squareStyles[table.displayLastMove.to] = { backgroundColor: 'rgba(155, 199, 0, 0.65)' }
  }
  if (table.selected) {
    squareStyles[table.selected] = { backgroundColor: 'rgba(20, 85, 30, 0.35)' }
  }
  for (const move of table.legalMoves) {
    if (move.capture) continue
    squareStyles[move.to] = {
      backgroundImage: 'radial-gradient(circle, rgba(0, 0, 0, 0.35) 18%, transparent 20%)',
    }
  }
  if (table.displayCheckSquare) {
    squareStyles[table.displayCheckSquare] = { backgroundColor: 'rgba(220, 60, 50, 0.7)' }
  }

  const arrows =
    !table.reviewing && table.helped && table.coachOn && table.advice && !table.engineTurn
      ? table.advice.arrows
      : []
  const friendGame = table.seat !== 'solo'

  return (
    <div className="page">
      <header className="top">
        <h1>Chess</h1>
      </header>

      <main className="stage">
        <section className={`table${table.helped ? '' : ' solo-board'}${table.clock ? ' timed' : ''}`} aria-label="Chessboard">
          {table.helped ? (
            <EvalBar
              whiteShare={table.bar.whiteShare}
              label={table.bar.evalLabel}
              orientation={table.orientation}
            />
          ) : null}
          {table.clock ? (
            <ClockFace clock={table.clock} side={table.orientation === 'white' ? 'b' : 'w'} className="clock clock-top" />
          ) : null}
          <div className="board-frame">
            <Chessboard
              key={table.orientation}
              options={{
                id: 'board',
                position: table.fen,
                boardOrientation: table.orientation,
                allowDragging: true,
                dragActivationDistance: 10,
                allowDrawingArrows: false,
                clearArrowsOnClick: false,
                clearArrowsOnPositionChange: false,
                showAnimations: !reduceMotion,
                animationDurationInMs: reduceMotion ? 0 : 160,
                arrows,
                squareStyles,
                darkSquareStyle: { backgroundColor: '#739552' },
                lightSquareStyle: { backgroundColor: '#ebecd0' },
                darkSquareNotationStyle: { color: '#ebecd0' },
                lightSquareNotationStyle: { color: '#739552' },
                boardStyle: { width: '100%', height: '100%' },
                canDragPiece: ({ piece, square }) => table.canDrag(square, piece.pieceType),
                onPieceDrop: ({ sourceSquare, targetSquare }) => {
                  if (!isSquare(sourceSquare) || !isSquare(targetSquare)) return false
                  return table.requestMove(sourceSquare, targetSquare)
                },
                onSquareClick: ({ square }) => table.onSquareClick(square),
              }}
            />
            {table.legalMoves
              .filter((move) => move.capture)
              .map((move) => (
                <span
                  key={move.to}
                  className="capture-ring"
                  style={squareBox(move.to, table.orientation)}
                />
              ))}
            {table.promo ? (
              <div className="promo" role="dialog" aria-label="Choose a promotion piece">
                {PROMOTION.map((piece) => (
                  <button key={piece.id} type="button" onClick={() => table.choosePromotion(piece.id)}>
                    {piece.label}
                  </button>
                ))}
                <button type="button" onClick={table.cancelPromotion}>
                  Cancel
                </button>
              </div>
            ) : null}
          </div>
          {table.clock ? (
            <ClockFace clock={table.clock} side={table.orientation === 'white' ? 'w' : 'b'} className="clock clock-bottom" />
          ) : null}
          <p className="status">{statusLine(table)}</p>
        </section>

        <aside className="rail">
          {table.helped ? (
            <CoachPanel
              advice={table.advice}
              reviewing={table.reviewing}
              coachOn={table.coachOn}
              thinking={table.thinking}
              engineReady={table.engineReady}
              engineError={table.engineError}
              engineTurn={table.engineTurn}
            />
          ) : null}

          <div className="controls">
            {friendGame ? (
              <button type="button" onClick={table.leaveFriend}>
                Leave game
              </button>
            ) : (
              <div className="group" role="group" aria-label="New game">
                <button type="button" onClick={() => table.startGame('engine', 'w')}>
                  Play White
                </button>
                <button type="button" onClick={() => table.startGame('engine', 'b')}>
                  Play Black
                </button>
                <button type="button" onClick={() => table.startGame('local', 'w')}>
                  Two players
                </button>
              </div>
            )}

            {table.mode === 'engine' && table.seat === 'solo' ? (
              <div className="group" role="radiogroup" aria-label="Computer strength">
                {LEVELS.map((level) => (
                  <button
                    key={level.id}
                    type="button"
                    role="radio"
                    aria-checked={table.difficulty === level.id}
                    className={table.difficulty === level.id ? 'on' : undefined}
                    onClick={() => table.setDifficulty(level.id as Difficulty)}
                  >
                    {level.label}
                  </button>
                ))}
              </div>
            ) : null}

            <div className="group">
              {table.helped ? (
                <button
                  type="button"
                  aria-pressed={table.coachOn}
                  className={table.coachOn ? 'on' : undefined}
                  onClick={() => table.setCoachOn((value) => !value)}
                >
                  Coach
                </button>
              ) : null}
              {table.canUndo ? (
                <button type="button" onClick={table.undo} disabled={table.history.length === 0}>
                  Undo
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => table.setOrientation((side) => (side === 'white' ? 'black' : 'white'))}
              >
                Flip
              </button>
              <button type="button" onClick={table.copyPgn}>
                {table.copied ? 'Copied' : 'Copy PGN'}
              </button>
            </div>
          </div>

          {table.seat !== 'guest' ? <Invite table={table} /> : null}

          <MoveList history={table.history} ply={table.ply} onPick={table.showPly} />
        </aside>
      </main>
      {showVictory(splash, dismissedWin) ? (
        party ? (
          <FriendParty onClose={() => setDismissedWin(splash)} />
        ) : (
          <WinSplash title={victory ?? 'You won'} onClose={() => setDismissedWin(splash)} />
        )
      ) : null}
    </div>
  )
}

function showVictory(victory: string | null, dismissed: string | null): boolean {
  return victory !== null && victory !== dismissed
}

function friendParty(table: ReturnType<typeof useChessTable>): boolean {
  if (table.seat !== 'host' && table.seat !== 'guest') return false
  const result = table.result
  if (!result || result === 'Draw') return false
  return result.startsWith('White') || result.startsWith('Black')
}

function FriendParty({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    startParty()
    window.addEventListener('pointerdown', startParty)
    return () => {
      window.removeEventListener('pointerdown', startParty)
      stopParty()
    }
  }, [])
  return (
    <div className="win party" role="dialog" aria-label="Game over">
      <Confetti />
      <div className="win-photo-wrap">
        <img className="win-photo" src={ohNo} alt="" />
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  )
}

function victoryTitle(table: ReturnType<typeof useChessTable>): string | null {
  const result = table.result
  if (!result || result === 'Draw') return null
  const winner: HumanColor | null = result.startsWith('White') ? 'w' : result.startsWith('Black') ? 'b' : null
  if (!winner) return null
  if (table.seat === 'solo' && table.mode === 'local') return winner === 'w' ? 'White won' : 'Black won'
  if (winner !== table.humanColor) return null
  return 'You won'
}

function squareBox(square: Square, orientation: 'white' | 'black'): CSSProperties {
  const file = square.charCodeAt(0) - 97
  const rank = Number(square[1]) - 1
  const x = orientation === 'white' ? file : 7 - file
  const y = orientation === 'white' ? 7 - rank : rank
  return { left: `${x * 12.5}%`, top: `${y * 12.5}%` }
}

const CONFETTI = ['#739552', '#f2d16b', '#fff', '#222', '#d64545', '#3d7ea6']

function Confetti() {
  const bits = useMemo(
    () =>
      Array.from({ length: 48 }, (_, index) => ({
        id: index,
        left: Math.random() * 100,
        delay: Math.random() * 0.8,
        duration: 2.4 + Math.random() * 0.8,
        color: CONFETTI[index % CONFETTI.length],
        drift: `${(Math.random() - 0.5) * 140}px`,
      })),
    [],
  )
  return (
    <div className="confetti" aria-hidden="true">
      {bits.map((bit) => (
        <i
          key={bit.id}
          style={
            {
              left: `${bit.left}%`,
              background: bit.color,
              animationDelay: `${bit.delay}s`,
              animationDuration: `${bit.duration}s`,
              '--drift': bit.drift,
            } as CSSProperties
          }
        />
      ))}
    </div>
  )
}

function WinSplash({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="win" role="dialog" aria-label={title}>
      <Confetti />
      <div className="win-card">
        <p>{title}</p>
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  )
}

function Invite({ table }: { table: ReturnType<typeof useChessTable> }) {
  if (table.seat === 'host') {
    return (
      <div className="invite">
        <h2>Invite</h2>
        {table.inviteLink ? (
          <>
            <input readOnly value={table.inviteLink} aria-label="Invite link" />
            <button type="button" onClick={table.copyLink}>
              {table.linkCopied ? 'Copied' : 'Copy link'}
            </button>
          </>
        ) : (
          <p className="muted">Creating link</p>
        )}
        <p className="muted">
          {table.friendStatus === 'connected'
            ? 'Friend joined. The coach stays on your screen.'
            : table.friendStatus === 'error'
              ? 'Could not open the invite.'
              : table.friendStatus === 'closed'
                ? 'Your friend left. The link still works if they rejoin.'
                : 'Send this link. Only you get the coach.'}
        </p>
      </div>
    )
  }

  return (
    <div className="invite">
      <h2>Invite</h2>
      <select
        aria-label="Time control"
        value={table.timePick}
        onChange={(event) => table.setTimePick(event.target.value as TimePick)}
      >
        {TIME_CHOICES.map((choice) => (
          <option key={choice.id} value={choice.id}>
            {choice.label}
          </option>
        ))}
      </select>
      {table.timePick === 'custom' ? (
        <input
          type="number"
          min={1}
          max={180}
          inputMode="numeric"
          aria-label="Custom minutes"
          value={table.customMinutes}
          onChange={(event) => table.setCustomMinutes(event.target.value)}
        />
      ) : null}
      <div className="group">
        <button type="button" onClick={() => table.invite('w' satisfies HumanColor)} disabled={!table.timeReady}>
          I play White
        </button>
        <button type="button" onClick={() => table.invite('b')} disabled={!table.timeReady}>
          I play Black
        </button>
      </div>
      <p className="muted">
        Your pieces stay on your side. A clock starts only after that player moves. The coach stays here.
      </p>
    </div>
  )
}

const TIME_CHOICES: { id: TimePick; label: string }[] = [
  { id: 'none', label: 'No clock' },
  { id: '2', label: '2 min' },
  { id: '5', label: '5 min' },
  { id: '10', label: '10 min' },
  { id: 'custom', label: 'Custom' },
]

function ClockFace({ clock, side, className }: { clock: Clock; side: HumanColor; className: string }) {
  const running = clock.running === side && !clock.flag
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!running) return
    const id = window.setInterval(() => setNow(Date.now()), 100)
    return () => window.clearInterval(id)
  }, [running])
  const ms = displayMs(clock, side, running ? now : clock.markedAt)
  const low = ms < 10_000
  const name = side === 'w' ? 'White' : 'Black'
  return (
    <div className={className}>
      <span className={running ? (low ? 'on low' : 'on') : low ? 'low' : undefined} aria-label={`${name} ${formatClock(ms)}`}>
        {formatClock(ms)}
      </span>
    </div>
  )
}

function playing(color: HumanColor): string {
  return color === 'w' ? 'You play White.' : 'You play Black.'
}

function statusLine(table: ReturnType<typeof useChessTable>): string {
  if (table.seat === 'guest' && table.friendStatus === 'connecting') return 'Joining'
  if (table.seat === 'guest' && table.friendStatus === 'error') return 'Could not join'
  if (table.seat === 'guest' && table.friendStatus === 'replaced') return 'Someone else joined'
  if (table.seat === 'guest' && table.friendStatus === 'closed') return 'Your friend left'
  if (table.result) return table.result
  if (table.seat === 'host' && table.friendStatus === 'waiting') {
    return `${playing(table.humanColor)} Waiting for your friend.`
  }
  if (table.seat === 'host' && table.friendStatus === 'connecting') return 'Creating link'
  if (table.seat === 'host' && table.friendStatus === 'error') return 'Could not create the invite'
  if (table.engineError && table.helped) return 'Engine unavailable'
  if (!table.engineReady && table.helped && table.seat === 'solo') return 'Loading the engine'
  if (table.thinking && table.engineTurn) return 'Computer is thinking'
  if (table.inCheck) return 'Check'
  if (table.seat === 'host' || table.seat === 'guest') {
    const turn = table.turn === table.humanColor ? 'Your move' : "Friend's turn"
    return `${playing(table.humanColor)} ${turn}.`
  }
  if (table.mode === 'local') return `${turnLabel(table.turn)} to move`
  return table.engineTurn ? 'Computer is thinking' : 'Your move'
}
