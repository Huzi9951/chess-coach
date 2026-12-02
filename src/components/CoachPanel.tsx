import type { CoachReport } from '../lib/coach.ts'

type CoachPanelProps = {
  advice: CoachReport | null
  reviewing: boolean
  coachOn: boolean
  thinking: boolean
  engineReady: boolean
  engineError: string
  engineTurn: boolean
}

export function CoachPanel({
  advice,
  reviewing,
  coachOn,
  thinking,
  engineReady,
  engineError,
  engineTurn,
}: CoachPanelProps) {
  const status = engineError
    ? engineError
    : !engineReady
      ? 'Loading engine'
      : thinking
        ? engineTurn
          ? 'Computer is thinking'
          : 'Looking at the position'
        : ''

  return (
    <section className="coach" aria-live="polite">
      <h2>Coach</h2>
      {status ? <p className="muted">{status}</p> : null}
      {reviewing ? <p className="muted">Looking at an earlier position.</p> : null}
      {coachOn && advice && !reviewing ? (
        <>
          <p>{advice.headline}</p>
          {advice.paragraphs.map((paragraph, index) => (
            <p key={`${index}-${paragraph.slice(0, 24)}`}>{paragraph}</p>
          ))}
          {advice.variation.length > 0 ? <p className="line">{advice.variation.join(' ')}</p> : null}
        </>
      ) : null}
      {coachOn && !reviewing && !advice && !thinking && engineReady && !engineError ? (
        <p className="muted">Waiting for a position.</p>
      ) : null}
      {!coachOn ? <p className="muted">Coach is off.</p> : null}
    </section>
  )
}
