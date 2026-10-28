// FIFA world-rank over time. Single series → no legend (the section title
// names it). Inverted y (rank 1 at the top), 2px line, recessive grid, and a
// crosshair + tooltip on hover. The history table beside it is the table view.
import { useEffect, useMemo, useRef, useState } from 'react'
import { releaseLabel, type Ranking } from '@/lib/rankings'

const H = 240
const PAD = { top: 28, right: 44, bottom: 28, left: 12 }

function niceStep(span: number) {
  const raw = span / 4
  const p = 10 ** Math.floor(Math.log10(Math.max(raw, 1)))
  return [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw) ?? p * 10
}

export function RankingChart({ rows }: { rows: Ranking[] }) {
  const wrap = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(640)
  const [hover, setHover] = useState<number | null>(null)
  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const ro = new ResizeObserver(([e]) =>
      setWidth(Math.max(280, e.contentRect.width)),
    )
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const geo = useMemo(() => {
    const t = rows.map((r) => new Date(`${r.ranking_date}T12:00:00`).getTime())
    const t0 = Math.min(...t)
    const t1 = Math.max(...t)
    const ranks = rows.map((r) => r.world_rank)
    const step = niceStep(Math.max(...ranks) - Math.min(...ranks) || 10)
    const lo = Math.max(1, Math.floor(Math.min(...ranks) / step) * step)
    const hi =
      Math.ceil(Math.max(...ranks) / step) * step + (step === 0 ? 1 : 0) ||
      lo + step
    const iw = width - PAD.left - PAD.right
    const ih = H - PAD.top - PAD.bottom
    // RTL page, but time still reads left → right on a chart axis.
    const x = (ms: number) =>
      PAD.left + (t1 === t0 ? iw / 2 : ((ms - t0) / (t1 - t0)) * iw)
    const y = (rank: number) => PAD.top + ((rank - lo) / (hi - lo || 1)) * ih
    const pts = rows.map((r, i) => ({ r, x: x(t[i]), y: y(r.world_rank) }))
    const yTicks: number[] = []
    for (let v = lo; v <= hi; v += step) yTicks.push(v)
    const y0 = new Date(t0).getFullYear()
    const y1 = new Date(t1).getFullYear()
    const yearStep = Math.max(
      1,
      Math.ceil((y1 - y0 + 1) / Math.max(2, Math.floor(iw / 70))),
    )
    const xTicks: { label: string; x: number }[] = []
    for (let yr = y0; yr <= y1; yr += yearStep) {
      const ms = new Date(`${yr}-01-01T12:00:00`).getTime()
      if (ms >= t0 && ms <= t1) xTicks.push({ label: String(yr), x: x(ms) })
    }
    if (xTicks.length === 0) xTicks.push({ label: String(y0), x: x(t0) })
    return { pts, yTicks, xTicks, y }
  }, [rows, width])

  if (rows.length === 0) return null
  const path = geo.pts
    .map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(' ')
  const best = geo.pts.reduce((a, b) =>
    b.r.world_rank < a.r.world_rank ? b : a,
  )
  const last = geo.pts[geo.pts.length - 1]
  const h = hover != null ? geo.pts[hover] : null

  function onMove(e: React.PointerEvent<SVGRectElement>) {
    const box = (
      e.currentTarget.ownerSVGElement as SVGSVGElement
    ).getBoundingClientRect()
    const mx = e.clientX - box.left
    let bi = 0
    for (let i = 1; i < geo.pts.length; i++)
      if (Math.abs(geo.pts[i].x - mx) < Math.abs(geo.pts[bi].x - mx)) bi = i
    setHover(bi)
  }

  return (
    <div ref={wrap} className="relative" dir="ltr">
      <svg
        width={width}
        height={H}
        role="img"
        aria-label={`تطور التصنيف العالمي: الحالي ${last.r.world_rank}، الأفضل ${best.r.world_rank}`}
        className="block"
      >
        {/* Grid + rank axis (right side, near the RTL reading start) */}
        {geo.yTicks.map((v) => (
          <g key={v}>
            <line
              x1={PAD.left}
              x2={width - PAD.right}
              y1={geo.y(v)}
              y2={geo.y(v)}
              stroke="var(--color-line)"
              strokeWidth={1}
            />
            <text
              x={width - PAD.right + 8}
              y={geo.y(v)}
              dominantBaseline="middle"
              fontSize={11}
              fill="var(--color-ink-soft)"
            >
              {v}
            </text>
          </g>
        ))}
        {geo.xTicks.map((t) => (
          <text
            key={t.label}
            x={t.x}
            y={H - 8}
            textAnchor="middle"
            fontSize={11}
            fill="var(--color-ink-soft)"
          >
            {t.label}
          </text>
        ))}

        <path
          d={path}
          fill="none"
          stroke="var(--color-brand-600)"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {/* Selective direct labels: best ever and current only. */}
        {[best, last].map((p, i) =>
          p === best && i === 1 ? null : (
            <g key={i}>
              <circle
                cx={p.x}
                cy={p.y}
                r={4}
                fill="var(--color-brand-600)"
                stroke="white"
                strokeWidth={2}
              />
              <text
                x={p.x}
                y={p.y - 10}
                textAnchor={p.x > width - PAD.right - 40 ? 'end' : 'middle'}
                fontSize={11}
                fontWeight={700}
                fill="var(--color-ink)"
              >
                {i === 0
                  ? `الأفضل ${p.r.world_rank}`
                  : `الحالي ${p.r.world_rank}`}
              </text>
            </g>
          ),
        )}

        {h && (
          <g pointerEvents="none">
            <line
              x1={h.x}
              x2={h.x}
              y1={PAD.top}
              y2={H - PAD.bottom}
              stroke="var(--color-ink-soft)"
              strokeDasharray="3 3"
            />
            <circle
              cx={h.x}
              cy={h.y}
              r={5}
              fill="var(--color-brand-600)"
              stroke="white"
              strokeWidth={2}
            />
          </g>
        )}
        {/* Hit area bigger than the mark. */}
        <rect
          x={PAD.left}
          y={0}
          width={width - PAD.left - PAD.right}
          height={H}
          fill="transparent"
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
        />
      </svg>
      {h && (
        <div
          dir="rtl"
          className="pointer-events-none absolute z-10 rounded-lg border border-line bg-white px-3 py-2 text-xs shadow-md"
          style={{
            left: Math.min(Math.max(h.x - 70, 0), width - 150),
            top: Math.max(h.y - 70, 0),
            width: 140,
          }}
        >
          <p className="font-bold text-ink">{releaseLabel(h.r.ranking_date)}</p>
          <p className="text-ink-soft">
            الترتيب العالمي:{' '}
            <span className="ltr-nums font-bold text-ink">
              {h.r.world_rank}
            </span>
          </p>
          {h.r.points != null && (
            <p className="text-ink-soft">
              النقاط: <span className="ltr-nums text-ink">{h.r.points}</span>
            </p>
          )}
        </div>
      )}
    </div>
  )
}
