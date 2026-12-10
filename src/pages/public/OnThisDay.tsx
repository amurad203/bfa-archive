// "On this day" (admin brief §11) with share cards: pick any day and month;
// defaults to today. Each item can be turned into an image card carrying the
// site's logo and the source of the information.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useArchive } from '@/lib/archive'
import {
  KIND_LABEL,
  MONTHS,
  dayTitle,
  onThisDay,
  usePeopleDates,
  type DayItem,
} from '@/lib/onThisDay'
import { Button, EmptyState, Spinner } from '@/components/ui'
import { Section } from '@/components/stats'

const pad = (n: number) => String(n).padStart(2, '0')
const todayMd = () => {
  const d = new Date()
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
const shift = (md: string, by: number) => {
  const d = new Date(`2000-${md}T12:00:00`) // 2000 is a leap year: 29 Feb works
  d.setDate(d.getDate() + by)
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
const ORDER: DayItem['kind'][] = [
  'title',
  'goal',
  'match',
  'debut',
  'firstGoal',
  'birth',
  'death',
]

export function OnThisDayPage() {
  const [params, setParams] = useSearchParams()
  const md = params.get('d') ?? todayMd()
  const archive = useArchive()
  const people = usePeopleDates()
  const items = useMemo(
    () =>
      archive.data && people.data
        ? onThisDay(archive.data, people.data, md)
        : null,
    [archive.data, people.data, md],
  )
  const [share, setShare] = useState<DayItem | null>(null)
  const [m, d] = md.split('-').map(Number)
  const go = (next: string) => setParams({ d: next }, { replace: true })
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink">في مثل هذا اليوم</h1>
          <p className="text-xs text-ink-soft">
            كل ما وثقه الأرشيف في {dayTitle(md)} عبر السنين.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => go(shift(md, -1))}
            className="min-h-9 rounded-lg border border-line px-3 text-sm hover:border-brand-400"
            aria-label="اليوم السابق"
          >
            →
          </button>
          <select
            value={d}
            onChange={(e) => go(`${pad(m)}-${pad(Number(e.target.value))}`)}
            className="min-h-9 rounded-lg border border-line bg-white px-2 text-sm"
            aria-label="اليوم"
          >
            {Array.from({ length: 31 }, (_, i) => i + 1).map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </select>
          <select
            value={m}
            onChange={(e) => go(`${pad(Number(e.target.value))}-${pad(d)}`)}
            className="min-h-9 rounded-lg border border-line bg-white px-2 text-sm"
            aria-label="الشهر"
          >
            {MONTHS.map((name, i) => (
              <option key={name} value={i + 1}>
                {name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => go(shift(md, 1))}
            className="min-h-9 rounded-lg border border-line px-3 text-sm hover:border-brand-400"
            aria-label="اليوم التالي"
          >
            ←
          </button>
          <button
            type="button"
            onClick={() => go(todayMd())}
            className="min-h-9 rounded-lg px-3 text-xs font-medium text-brand-700 hover:underline"
          >
            اليوم
          </button>
        </div>
      </div>
      {!items ? (
        <Spinner />
      ) : items.length === 0 ? (
        <EmptyState
          title={`لا أحداث موثقة في ${dayTitle(md)} بعد`}
          hint="جرّب يومًا آخر."
        />
      ) : (
        ORDER.filter((k) => items.some((x) => x.kind === k)).map((k) => (
          <Section
            key={k}
            title={KIND_LABEL[k]}
            count={items.filter((x) => x.kind === k).length}
          >
            <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-white">
              {items
                .filter((x) => x.kind === k)
                .map((x) => (
                  <li
                    key={x.key}
                    className="flex items-center gap-3 px-3 py-2 text-sm"
                  >
                    <span className="ltr-nums w-12 shrink-0 text-center font-extrabold text-brand-700">
                      {x.year}
                    </span>
                    <Link
                      to={x.to}
                      className="min-w-0 flex-1 text-ink hover:text-brand-700"
                    >
                      {x.text}
                    </Link>
                    <button
                      type="button"
                      onClick={() => setShare(x)}
                      className="shrink-0 rounded-md px-2 py-1 text-xs text-ink-soft hover:bg-ground hover:text-brand-700"
                      aria-label="بطاقة مشاركة"
                    >
                      مشاركة
                    </button>
                  </li>
                ))}
            </ul>
          </Section>
        ))
      )}
      {share && (
        <ShareCard item={share} md={md} onClose={() => setShare(null)} />
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Share card (canvas): logo, date, event, source
// ---------------------------------------------------------------------------
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number) {
  const words = text.split(' ')
  const lines: string[] = []
  let line = ''
  for (const w of words) {
    const t = line ? `${line} ${w}` : w
    if (ctx.measureText(t).width > width && line) {
      lines.push(line)
      line = w
    } else line = t
  }
  if (line) lines.push(line)
  return lines
}

function ShareCard({
  item,
  md,
  onClose,
}: {
  item: DayItem
  md: string
  onClose: () => void
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [url, setUrl] = useState<string | null>(null)
  const link = `${window.location.origin}${item.to}`
  useEffect(() => {
    const c = ref.current
    if (!c) return
    const ctx = c.getContext('2d')!
    const W = 1080
    const H = 1080
    c.width = W
    c.height = H
    const g = ctx.createLinearGradient(0, 0, W, H)
    g.addColorStop(0, '#5b0f14')
    g.addColorStop(1, '#b4232a')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, H)
    ctx.direction = 'rtl'
    ctx.textAlign = 'right'
    ctx.fillStyle = '#ffffff'
    const font = (px: number, weight = 700) =>
      `${weight} ${px}px "Noto Kufi Arabic", "Segoe UI", Tahoma, sans-serif`
    ctx.font = font(44)
    ctx.fillText('في مثل هذا اليوم', W - 90, 170)
    ctx.font = font(84, 800)
    ctx.fillText(`${dayTitle(md)} ${item.year}`, W - 90, 290)
    ctx.font = font(50, 600)
    wrap(ctx, item.text, W - 180)
      .slice(0, 7)
      .forEach((l, i) => ctx.fillText(l, W - 90, 450 + i * 78))
    ctx.font = font(30, 400)
    ctx.fillStyle = 'rgba(255,255,255,0.8)'
    ctx.fillText(
      'المصدر: أرشيف كرة القدم البحرينية — بيانات موثقة',
      W - 90,
      H - 110,
    )
    ctx.direction = 'ltr'
    ctx.textAlign = 'left'
    ctx.font = font(24, 400)
    ctx.fillText(link.replace(/^https?:\/\//, ''), 90, H - 60)
    const logo = new Image()
    logo.onload = () => {
      ctx.drawImage(logo, 90, 90, 140, 140)
      setUrl(c.toDataURL('image/png'))
    }
    logo.onerror = () => setUrl(c.toDataURL('image/png'))
    logo.src = '/logo.png'
  }, [item, md, link])
  const shareIt = async () => {
    if (!url) return
    const blob = await (await fetch(url)).blob()
    const file = new File([blob], 'bfa-on-this-day.png', { type: 'image/png' })
    const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean }
    if (nav.share && nav.canShare?.({ files: [file] }))
      await nav
        .share({ files: [file], text: item.text, url: link })
        .catch(() => {})
  }
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-label="بطاقة مشاركة"
      onClick={onClose}
    >
      <div
        className="flex w-full max-w-md flex-col gap-3 rounded-2xl bg-white p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <canvas ref={ref} className="aspect-square w-full rounded-lg" />
        <div className="flex flex-wrap gap-2">
          {url && (
            <a
              href={url}
              download="bfa-on-this-day.png"
              className="inline-flex min-h-9 items-center rounded-lg bg-brand-600 px-4 text-sm font-medium text-white hover:bg-brand-700"
            >
              تنزيل الصورة
            </a>
          )}
          {'share' in navigator && (
            <Button type="button" variant="secondary" onClick={shareIt}>
              مشاركة
            </Button>
          )}
          <Button
            type="button"
            variant="secondary"
            onClick={() =>
              navigator.clipboard?.writeText(`${item.text} — ${link}`)
            }
          >
            نسخ النص
          </Button>
          <Button type="button" variant="ghost" onClick={onClose}>
            إغلاق
          </Button>
        </div>
      </div>
    </div>
  )
}
