// World map of nationalities (admin brief §16): one circle per country, its
// area proportional to the number of players, so small countries stay
// visible. Hover for the figures, click to filter. The country shapes
// (world-atlas, 1:50m) are fetched as a separate cached file, and this
// component is loaded only where a map is shown.
import { useEffect, useMemo, useRef, useState } from 'react'
import { geoArea, geoNaturalEarth1, geoPath } from 'd3-geo'
import { feature } from 'topojson-client'
import type { Feature, FeatureCollection, Geometry, Polygon } from 'geojson'
import type { GeometryCollection, Topology } from 'topojson-specification'
import atlasUrl from 'world-atlas/countries-50m.json?url'
import { ISO_NUMERIC } from '@/lib/isoNumeric'

export interface NationPoint {
  code: string
  name: string
  flag: string | null
  count: number
}

type Shape = Feature<Geometry, { name: string }> & { id?: string }

const W = 960
const H = 500
const REGIONS = {
  world: { label: 'العالم', box: null },
  gulf: {
    label: 'الخليج والشرق الأوسط',
    box: [
      [25, 8],
      [66, 42],
    ] as [[number, number], [number, number]],
  },
} as const

let atlasPromise: Promise<Shape[]> | null = null
function loadAtlas() {
  atlasPromise ??= fetch(atlasUrl)
    .then((r) => r.json() as Promise<Topology>)
    .then(
      (t) =>
        (
          feature(
            t,
            t.objects.countries as GeometryCollection<{ name: string }>,
          ) as FeatureCollection<Geometry, { name: string }>
        ).features as Shape[],
    )
  return atlasPromise
}

/** The largest polygon of a country, so overseas parts do not move its dot. */
function mainland(f: Shape): Feature<Polygon> {
  const g = f.geometry
  if (g.type !== 'MultiPolygon')
    return { type: 'Feature', properties: {}, geometry: g as Polygon }
  let best: Polygon = { type: 'Polygon', coordinates: g.coordinates[0] }
  let area = -1
  for (const coords of g.coordinates) {
    const p: Polygon = { type: 'Polygon', coordinates: coords }
    const a = geoArea(p)
    if (a > area) {
      area = a
      best = p
    }
  }
  return { type: 'Feature', properties: {}, geometry: best }
}

export function NationsMap({
  nations,
  selected,
  onSelect,
}: {
  nations: NationPoint[]
  selected: string
  onSelect: (code: string) => void
}) {
  const [shapes, setShapes] = useState<Shape[] | null>(null)
  const [error, setError] = useState(false)
  const [region, setRegion] = useState<keyof typeof REGIONS>('world')
  const [hover, setHover] = useState<{
    n: NationPoint
    x: number
    y: number
  } | null>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let live = true
    loadAtlas()
      .then((s) => live && setShapes(s))
      .catch(() => live && setError(true))
    return () => {
      live = false
    }
  }, [])

  const drawn = useMemo(() => {
    if (!shapes) return null
    const box = REGIONS[region].box
    const projection = geoNaturalEarth1()
    if (box)
      projection.fitExtent(
        [
          [10, 10],
          [W - 10, H - 10],
        ],
        {
          type: 'Feature',
          properties: {},
          geometry: { type: 'MultiPoint', coordinates: box },
        },
      )
    else
      projection.fitExtent(
        [
          [4, 4],
          [W - 4, H - 4],
        ],
        { type: 'Sphere' },
      )
    const path = geoPath(projection)
    const byNum = new Map(shapes.filter((s) => s.id).map((s) => [s.id!, s]))
    const kosovo = shapes.find((s) => s.properties.name === 'Kosovo')
    const max = Math.max(1, ...nations.map((n) => n.count))
    const dots: (NationPoint & { x: number; y: number; r: number })[] = []
    const unplaced: NationPoint[] = []
    for (const n of nations) {
      const shape =
        n.code === 'XK' ? kosovo : byNum.get(ISO_NUMERIC[n.code] ?? '')
      const c = shape ? path.centroid(mainland(shape)) : null
      if (!c || !Number.isFinite(c[0])) {
        unplaced.push(n)
        continue
      }
      dots.push({
        ...n,
        x: c[0],
        y: c[1],
        r: 4 + 16 * Math.sqrt(n.count / max),
      })
    }
    // Largest first so small circles stay on top and clickable.
    dots.sort((a, b) => b.r - a.r)
    return {
      countries: shapes.map((s, i) => ({
        key: `c${i}`,
        d: path(s) ?? '',
      })),
      dots,
      unplaced,
      max,
    }
  }, [shapes, nations, region])

  if (error)
    return (
      <p className="text-xs text-ink-soft">
        تعذّر تحميل الخريطة. القائمة أدناه تعرض الأرقام نفسها.
      </p>
    )
  if (!drawn)
    return (
      <div className="aspect-[96/50] w-full animate-pulse rounded-xl bg-ground" />
    )

  const showTip = (e: React.MouseEvent, n: NationPoint) => {
    const box = wrapRef.current?.getBoundingClientRect()
    if (box)
      setHover({
        n,
        x: Math.min(e.clientX - box.left + 12, box.width - 150),
        y: Math.max(e.clientY - box.top - 40, 4),
      })
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1" role="group" aria-label="نطاق الخريطة">
          {(Object.keys(REGIONS) as (keyof typeof REGIONS)[]).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={region === k}
              onClick={() => setRegion(k)}
              className={`min-h-8 rounded-full border px-3 text-xs ${region === k ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-line text-ink-soft'}`}
            >
              {REGIONS[k].label}
            </button>
          ))}
        </div>
        <span className="flex items-center gap-2 text-[11px] text-ink-soft">
          مساحة الدائرة = عدد اللاعبين
          <svg width="44" height="24" aria-hidden>
            <circle cx="8" cy="16" r="4" className="fill-brand-600/70" />
            <circle cx="30" cy="12" r="11" className="fill-brand-600/70" />
          </svg>
          <span className="ltr-nums">1 – {drawn.max}</span>
        </span>
      </div>
      <div
        ref={wrapRef}
        className="relative overflow-hidden rounded-xl border border-line bg-ground"
        onMouseLeave={() => setHover(null)}
      >
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="block h-auto w-full"
          role="img"
          aria-label="خريطة جنسيات اللاعبين"
        >
          <g>
            {drawn.countries.map((c) => (
              <path
                key={c.key}
                d={c.d}
                style={{
                  fill: 'var(--color-zinc-200)',
                  stroke: 'var(--color-surface)',
                  strokeWidth: 0.5,
                }}
              />
            ))}
          </g>
          <g>
            {drawn.dots.map((n) => {
              const on = selected === n.code
              const dim = selected && !on
              return (
                <g
                  key={n.code}
                  role="button"
                  tabIndex={0}
                  aria-label={`${n.name}: ${n.count} لاعب`}
                  onClick={() => onSelect(on ? '' : n.code)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      onSelect(on ? '' : n.code)
                    }
                  }}
                  onMouseMove={(e) => showTip(e, n)}
                  className="cursor-pointer outline-none"
                >
                  {/* Larger invisible hit area. */}
                  <circle
                    cx={n.x}
                    cy={n.y}
                    r={Math.max(n.r, 10)}
                    fill="transparent"
                  />
                  <circle
                    cx={n.x}
                    cy={n.y}
                    r={n.r}
                    className={on ? 'fill-brand-700' : 'fill-brand-600'}
                    style={{
                      opacity: dim ? 0.3 : 0.75,
                      stroke: 'var(--color-surface)',
                      strokeWidth: 2,
                    }}
                  />
                </g>
              )
            })}
          </g>
        </svg>
        {hover && (
          <div
            className="pointer-events-none absolute z-10 rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs text-ink shadow-md"
            style={{ left: hover.x, top: hover.y }}
          >
            <span className="font-bold">
              {hover.n.flag} {hover.n.name}
            </span>
            <span className="block text-ink-soft">
              <span className="ltr-nums font-bold text-ink">
                {hover.n.count}
              </span>{' '}
              لاعب
            </span>
          </div>
        )}
      </div>
      {drawn.unplaced.length > 0 && (
        <p className="text-[11px] text-ink-soft">
          غير ظاهرة على الخريطة:{' '}
          {drawn.unplaced.map((n) => `${n.name} (${n.count})`).join('، ')}
        </p>
      )}
    </div>
  )
}
