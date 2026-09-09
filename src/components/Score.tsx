/**
 * RTL-correct score. The home score must sit on the home team's side (the
 * right, in RTL). A single LTR "home:away" string renders home on the LEFT,
 * which visually swaps the scores next to the team names — the bug the curator
 * reported. Here each number is its own LTR-isolated span, laid out in RTL
 * order so home ends up on the right.
 */
export function Score({
  home,
  away,
  className = '',
}: {
  home: number | null | undefined
  away: number | null | undefined
  className?: string
}) {
  return (
    <span className={`inline-flex items-center gap-1 ${className}`}>
      <span className="ltr-nums">{home ?? '-'}</span>
      <span>:</span>
      <span className="ltr-nums">{away ?? '-'}</span>
    </span>
  )
}
