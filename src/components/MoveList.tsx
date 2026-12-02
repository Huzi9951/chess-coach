import type { Move } from 'chess.js'

type MoveListProps = {
  history: Move[]
}

export function MoveList({ history }: MoveListProps) {
  const rows: { number: number; white?: string; black?: string }[] = []
  for (let index = 0; index < history.length; index += 2) {
    rows.push({
      number: index / 2 + 1,
      white: history[index]?.san,
      black: history[index + 1]?.san,
    })
  }

  return (
    <section className="moves" aria-label="Move list">
      <h2>Moves</h2>
      {rows.length === 0 ? <p className="empty">No moves yet.</p> : null}
      <ol>
        {rows.map((row) => (
          <li key={row.number}>
            <span>{row.number}</span>
            <span>{row.white ?? ''}</span>
            <span>{row.black ?? ''}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}
