type EvalBarProps = {
  whiteShare: number
  label: string
  orientation: 'white' | 'black'
}

export function EvalBar({ whiteShare, label, orientation }: EvalBarProps) {
  const white = Math.min(100, Math.max(0, whiteShare * 100))
  const black = 100 - white
  return (
    <div className="eval" role="img" aria-label={`Evaluation ${label} from White’s point of view`}>
      <div className={`eval-track ${orientation === 'white' ? 'white-bottom' : 'white-top'}`}>
        <div className="eval-white" style={{ height: `${white}%` }} />
        <div className="eval-black" style={{ height: `${black}%` }} />
      </div>
      <p className="eval-label">{label}</p>
    </div>
  )
}
