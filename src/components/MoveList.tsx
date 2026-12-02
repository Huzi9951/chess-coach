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
      <h2>Moves</h2>
      <div className="group">
        <button type="button" onClick={() => onPick(0)} disabled={atStart}>
          Start
        </button>
        <button type="button" onClick={() => onPick(ply - 1)} disabled={atStart}>
          Back
        </button>
        <button type="button" onClick={() => onPick(ply + 1)} disabled={atEnd}>
          Forward
        </button>
        <button type="button" onClick={() => onPick(history.length)} disabled={atEnd}>
          Latest
        </button>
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
