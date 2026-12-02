import type { PieceSymbol } from 'chess.js'
import type { CSSProperties } from 'react'
import { Chessboard } from 'react-chessboard'
import { CoachPanel } from './components/CoachPanel.tsx'
import { EvalBar } from './components/EvalBar.tsx'
import { MoveList } from './components/MoveList.tsx'
import { isSquare } from './lib/coach.ts'
import { LEVELS, turnLabel, type Difficulty, type HumanColor } from './lib/game.ts'
import { useChessTable } from './useChessTable.ts'

const PROMOTION: { id: PieceSymbol; label: string }[] = [
  { id: 'q', label: 'Queen' },
  { id: 'r', label: 'Rook' },
  { id: 'b', label: 'Bishop' },
  { id: 'n', label: 'Knight' },
]

export default function App() {
  const table = useChessTable()
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const squareStyles: Record<string, CSSProperties> = {}

  if (table.lastMove) {
    squareStyles[table.lastMove.from] = { backgroundColor: 'rgba(155, 199, 0, 0.45)' }
    squareStyles[table.lastMove.to] = { backgroundColor: 'rgba(155, 199, 0, 0.65)' }
  }
  if (table.selected) {
    squareStyles[table.selected] = { backgroundColor: 'rgba(20, 85, 30, 0.35)' }
  }
  for (const target of table.legalTargets) {
    squareStyles[target] = {
      backgroundImage: 'radial-gradient(circle, rgba(0, 0, 0, 0.35) 18%, transparent 20%)',
    }
  }
  if (table.checkSquare) {
    squareStyles[table.checkSquare] = { backgroundColor: 'rgba(220, 60, 50, 0.7)' }
  }

  const arrows = table.helped && table.coachOn && table.advice && !table.engineTurn ? table.advice.arrows : []
  const friendGame = table.seat !== 'solo'

  return (
    <div className="page">
      <header className="top">
        <h1>Chess</h1>
      </header>

      <main className="stage">
        <section className={`table${table.helped ? '' : ' solo-board'}`} aria-label="Chessboard">
          {table.helped ? (
            <EvalBar
              whiteShare={table.bar.whiteShare}
              label={table.bar.evalLabel}
              orientation={table.orientation}
            />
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
          <p className="status">{statusLine(table)}</p>
        </section>

        <aside className="rail">
          {table.helped ? (
            <CoachPanel
              advice={table.advice}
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
              <button type="button" onClick={table.undo} disabled={table.history.length === 0}>
                Undo
              </button>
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

          <MoveList history={table.history} />
        </aside>
      </main>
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
      <div className="group">
        <button type="button" onClick={() => table.invite('w' satisfies HumanColor)}>
          I play White
        </button>
        <button type="button" onClick={() => table.invite('b')}>
          I play Black
        </button>
      </div>
      <p className="muted">Your pieces stay on your side. Your friend gets the board. The coach stays here.</p>
    </div>
  )
}

function playing(color: HumanColor): string {
  return color === 'w' ? 'You play White.' : 'You play Black.'
}

function statusLine(table: ReturnType<typeof useChessTable>): string {
  if (table.seat === 'guest' && table.friendStatus === 'connecting') return 'Joining'
  if (table.seat === 'guest' && table.friendStatus === 'error') return 'Could not join'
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
