import type { Move } from 'chess.js'

type MoveListProps = {
  history: Move[]
  ply: number
  onPick: (ply: number) => void
}

export function MoveList({ history, ply, onPick }: MoveListProps) {
  const rows: { number: number; white?: Move; black?: Move; whitePly: number; blackPly: number }[] = []
  for (let index = 0; index < history.length; index += 2) {
    rows.push({
      number: index / 2 + 1,
      white: history[index],
      black: history[index + 1],
      whitePly: index + 1,
      blackPly: index + 2,
    })
  }
  const atStart = ply === 0
  const atEnd = ply === history.length

  return (
    <section className="moves" aria-label="Move list">
      <div className="moves-head">
        <h2>Moves</h2>
        <div className="pager" role="group" aria-label="Step through the game">
          <button type="button" aria-label="First position" onClick={() => onPick(0)} disabled={atStart}>
            <Arrow path="M6 6v12M16 7l-6 5 6 5" />
          </button>
          <button type="button" aria-label="Previous move" onClick={() => onPick(ply - 1)} disabled={atStart}>
            <Arrow path="M15 6l-6 6 6 6" />
          </button>
          <button type="button" aria-label="Next move" onClick={() => onPick(ply + 1)} disabled={atEnd}>
            <Arrow path="M9 6l6 6-6 6" />
          </button>
          <button type="button" aria-label="Latest position" onClick={() => onPick(history.length)} disabled={atEnd}>
            <Arrow path="M8 7l6 5-6 5M18 6v12" />
          </button>
        </div>
      </div>
      {rows.length === 0 ? <p className="empty">No moves yet.</p> : null}
      <ol>
        {rows.map((row) => (
          <li key={row.number}>
            <span>{row.number}</span>
            <MoveButton san={row.white?.san} ply={row.whitePly} active={ply === row.whitePly} onPick={onPick} />
            <MoveButton san={row.black?.san} ply={row.blackPly} active={ply === row.blackPly} onPick={onPick} />
          </li>
        ))}
      </ol>
    </section>
  )
}

function Arrow({ path }: { path: string }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path d={path} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function MoveButton({
  san,
  ply,
  active,
  onPick,
}: {
  san: string | undefined
  ply: number
  active: boolean
  onPick: (ply: number) => void
}) {
  if (!san) return <span />
  return (
    <button type="button" className={active ? 'on' : undefined} aria-pressed={active} onClick={() => onPick(ply)}>
      {san}
    </button>
  )
}
