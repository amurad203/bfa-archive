// Transfer network (admin brief §13): clubs on a circle, a link between two
// clubs as thick as the number of players who moved between them. Hover a
// link for the figures in each direction; click a club to highlight its
// links and list its transfers.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'

export interface NetworkMove {
  playerId: string
  name: string
  from: { id: string; name: string }
  to: { id: string; name: string }
  firstDate: string
}

const SIZE = 640
const C = SIZE / 2
const R = 215
const MAX_CLUBS = 24

export function TransferNetwork({ moves }: { moves: NetworkMove[] }) {
  const [selected, setSelected] = useState<string | null>(null)
  const [hoverEdge, setHoverEdge] = useState<string | null>(null)

  const g = useMemo(() => {
    const degree = new Map<string, { name: string; n: number }>()
    const bump = (c: { id: string; name: string }) => {
      const d = degree.get(c.id) ?? { name: c.name, n: 0 }
      d.n++
      degree.set(c.id, d)
    }
    for (const m of moves) {
      bump(m.from)
      bump(m.to)
    }
    const clubs = [...degree.entries()]
      .sort((a, b) => b[1].n - a[1].n)
      .slice(0, MAX_CLUBS)
    const shown = new Set(clubs.map(([id]) => id))
    const pos = new Map(
      clubs.map(([id, d], i) => {
        const angle = (i / clubs.length) * 2 * Math.PI - Math.PI / 2
        return [
          id,
          {
            id,
            name: d.name,
            n: d.n,
            angle,
            x: C + R * Math.cos(angle),
            y: C + R * Math.sin(angle),
          },
        ]
      }),
    )
    const edges = new Map<
      string,
      { a: string; b: string; ab: number; ba: number }
    >()
    for (const m of moves) {
      if (!shown.has(m.from.id) || !shown.has(m.to.id)) continue
      const [a, b] = [m.from.id, m.to.id].sort()
      const k = `${a}|${b}`
      const e = edges.get(k) ?? { a, b, ab: 0, ba: 0 }
      if (m.from.id === a) e.ab++
      else e.ba++
      edges.set(k, e)
    }
    const maxEdge = Math.max(1, ...[...edges.values()].map((e) => e.ab + e.ba))
    const maxNode = Math.max(1, ...clubs.map(([, d]) => d.n))
    return {
      nodes: [...pos.values()],
      pos,
      edges: [...edges.entries()].map(([k, e]) => ({ k, ...e })),
      maxEdge,
      maxNode,
      hidden: degree.size - clubs.length,
    }
  }, [moves])

  if (g.nodes.length < 2) return null
  const sel = selected && g.pos.has(selected) ? selected : null
  const selMoves = sel
    ? moves.filter((m) => m.from.id === sel || m.to.id === sel)
    : []
  const hovered = g.edges.find((e) => e.k === hoverEdge)

  return (
    <div className="flex flex-col gap-3">
      <div className="relative mx-auto w-full max-w-[640px]">
        <svg
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          className="block h-auto w-full"
          role="img"
          aria-label="شبكة انتقالات اللاعبين بين الأندية"
        >
          <g>
            {g.edges.map((e) => {
              const p = g.pos.get(e.a)!
              const q = g.pos.get(e.b)!
              const n = e.ab + e.ba
              const on = !sel || e.a === sel || e.b === sel
              const hov = hoverEdge === e.k
              // Curve through a point pulled towards the centre.
              const mx = (p.x + q.x) / 2
              const my = (p.y + q.y) / 2
              const cx = C + (mx - C) * 0.35
              const cy = C + (my - C) * 0.35
              return (
                <g key={e.k}>
                  <path
                    d={`M${p.x},${p.y} Q${cx},${cy} ${q.x},${q.y}`}
                    fill="none"
                    className={
                      hov || (sel && on)
                        ? 'stroke-brand-600'
                        : 'stroke-zinc-400'
                    }
                    style={{
                      strokeWidth: 1.5 + 5 * Math.sqrt(n / g.maxEdge),
                      opacity: on ? (hov ? 1 : 0.65) : 0.08,
                      strokeLinecap: 'round',
                    }}
                  />
                  {/* Wider invisible stroke as the hover target. */}
                  <path
                    d={`M${p.x},${p.y} Q${cx},${cy} ${q.x},${q.y}`}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={12}
                    onMouseEnter={() => setHoverEdge(e.k)}
                    onMouseLeave={() => setHoverEdge(null)}
                  />
                </g>
              )
            })}
          </g>
          <g>
            {g.nodes.map((n) => {
              const on = sel === n.id
              const r = 5 + 9 * Math.sqrt(n.n / g.maxNode)
              const lx = C + (R + r + 8) * Math.cos(n.angle)
              const ly = C + (R + r + 8) * Math.sin(n.angle)
              const right = Math.cos(n.angle) >= 0
              return (
                <g
                  key={n.id}
                  role="button"
                  tabIndex={0}
                  aria-pressed={on}
                  aria-label={`${n.name}: ${n.n} انتقال`}
                  onClick={() => setSelected(on ? null : n.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      setSelected(on ? null : n.id)
                    }
                  }}
                  className="cursor-pointer outline-none"
                >
                  <circle
                    cx={n.x}
                    cy={n.y}
                    r={Math.max(r, 12)}
                    fill="transparent"
                  />
                  <circle
                    cx={n.x}
                    cy={n.y}
                    r={r}
                    className={on ? 'fill-brand-700' : 'fill-brand-600'}
                    style={{
                      stroke: 'var(--color-surface)',
                      strokeWidth: 2,
                      opacity: sel && !on ? 0.5 : 1,
                    }}
                  />
                  <text
                    x={lx}
                    y={ly}
                    dy="0.35em"
                    // In right-to-left text 'end' is the left edge, so labels on the
                    // right side grow outwards with 'end'.
                    textAnchor={right ? 'end' : 'start'}
                    direction="rtl"
                    className={on ? 'fill-ink font-bold' : 'fill-ink-soft'}
                    style={{ fontSize: 13 }}
                  >
                    {n.name}
                  </text>
                </g>
              )
            })}
          </g>
        </svg>
        {hovered && (
          <div className="pointer-events-none absolute start-2 top-2 rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs text-ink shadow-md">
            <span className="block">
              {g.pos.get(hovered.a)!.name} ← {g.pos.get(hovered.b)!.name}:{' '}
              <span className="ltr-nums font-bold">{hovered.ba}</span>
            </span>
            <span className="block">
              {g.pos.get(hovered.b)!.name} ← {g.pos.get(hovered.a)!.name}:{' '}
              <span className="ltr-nums font-bold">{hovered.ab}</span>
            </span>
          </div>
        )}
      </div>
      <p className="text-center text-[11px] text-ink-soft">
        سُمك الخط = عدد اللاعبين المنتقلين بين الناديين، وحجم الدائرة = مجموع
        انتقالات النادي. اضغط ناديًا لعرض انتقالاته.
        {g.hidden > 0 && ` تُعرض أكثر ${MAX_CLUBS} ناديًا انتقالًا.`}
      </p>
      {sel && (
        <div className="rounded-xl border border-line bg-white p-3 text-sm">
          <p className="mb-1 font-bold text-ink">
            انتقالات {g.pos.get(sel)!.name} (
            <span className="ltr-nums">{selMoves.length}</span>)
          </p>
          <ul className="flex flex-col gap-0.5">
            {selMoves.map((m, i) => (
              <li key={`${m.playerId}-${i}`} className="text-xs">
                <Link
                  to={`/players/${m.playerId}`}
                  className="font-medium text-ink hover:text-brand-700"
                >
                  {m.name}
                </Link>{' '}
                <span className="text-ink-soft">
                  {m.to.id === sel
                    ? `قادمًا من ${m.from.name}`
                    : `إلى ${m.to.name}`}{' '}
                  · <span className="ltr-nums">{m.firstDate}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
