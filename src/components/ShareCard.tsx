// Share cards (brief §11, §30): a square image with the archive's logo, a
// title, figures and the source line, to download, share or copy as text.
// Shared by On this day, records, player, club and head-to-head pages.
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui'

export interface ShareContent {
  /** Small line above the title, e.g. 'الأرقام القياسية'. */
  kicker: string
  title: string
  /** Figures as label / value rows (up to 7). */
  rows?: { label: string; value: string }[]
  /** Or free text, wrapped (used when there are no rows). */
  text?: string
  /** Page path the card points to, e.g. '/players/…'. */
  path: string
  /** Plain-text version for copying and the share sheet. */
  shareText: string
  filename: string
}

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

function fit(ctx: CanvasRenderingContext2D, text: string, width: number) {
  if (ctx.measureText(text).width <= width) return text
  let t = text
  while (t.length > 1 && ctx.measureText(`${t}…`).width > width)
    t = t.slice(0, -1)
  return `${t}…`
}

export function ShareCardDialog({
  content,
  onClose,
}: {
  content: ShareContent
  onClose: () => void
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [url, setUrl] = useState<string | null>(null)
  const link = `${window.location.origin}${content.path}`
  useEffect(() => {
    const c = ref.current
    if (!c) return
    const ctx = c.getContext('2d')!
    const W = 1080
    const H = 1080
    const X = W - 90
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
      `${weight} ${px}px "Noto Kufi Arabic", "Noto Sans Arabic", "Segoe UI", Tahoma, sans-serif`
    ctx.font = font(40)
    ctx.fillText(fit(ctx, content.kicker, W - 360), X, 160)
    ctx.font = font(70, 800)
    const titleLines = wrap(ctx, content.title, W - 360).slice(0, 2)
    titleLines.forEach((l, i) => ctx.fillText(l, X, 260 + i * 84))
    let y = 260 + titleLines.length * 84 + 60
    const rows = content.rows ?? []
    if (rows.length) {
      for (const r of rows.slice(0, 7)) {
        ctx.fillStyle = 'rgba(255,255,255,0.12)'
        ctx.fillRect(90, y - 58, W - 180, 80)
        ctx.fillStyle = '#ffffff'
        ctx.direction = 'rtl'
        ctx.textAlign = 'right'
        ctx.font = font(40, 600)
        ctx.fillText(fit(ctx, r.label, W - 480), X - 24, y)
        ctx.textAlign = 'left'
        ctx.font = font(44, 800)
        ctx.fillText(fit(ctx, r.value, 260), 114, y)
        y += 96
      }
    } else if (content.text) {
      ctx.font = font(48, 600)
      wrap(ctx, content.text, W - 180)
        .slice(0, 7)
        .forEach((l, i) => ctx.fillText(l, X, y + i * 74))
    }
    ctx.direction = 'rtl'
    ctx.textAlign = 'right'
    ctx.font = font(30, 400)
    ctx.fillStyle = 'rgba(255,255,255,0.8)'
    ctx.fillText('المصدر: أرشيف كرة القدم البحرينية — بيانات موثقة', X, H - 110)
    ctx.direction = 'ltr'
    ctx.textAlign = 'left'
    ctx.font = font(24, 400)
    ctx.fillText(
      fit(ctx, link.replace(/^https?:\/\//, ''), W - 180),
      90,
      H - 60,
    )
    const logo = new Image()
    logo.onload = () => {
      ctx.drawImage(logo, 90, 90, 140, 140)
      setUrl(c.toDataURL('image/png'))
    }
    logo.onerror = () => setUrl(c.toDataURL('image/png'))
    logo.src = '/logo.png'
  }, [content, link])
  const shareIt = async () => {
    if (!url) return
    const blob = await (await fetch(url)).blob()
    const file = new File([blob], content.filename, { type: 'image/png' })
    const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean }
    if (nav.share && nav.canShare?.({ files: [file] }))
      await nav
        .share({ files: [file], text: content.shareText, url: link })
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
              download={content.filename}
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
              navigator.clipboard?.writeText(`${content.shareText} — ${link}`)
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

/** A small "مشاركة" button that opens the share card. */
export function ShareButton({
  content,
  className = '',
}: {
  content: () => ShareContent
  className?: string
}) {
  const [open, setOpen] = useState<ShareContent | null>(null)
  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          setOpen(content())
        }}
        className={`inline-flex min-h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-medium ${className}`}
      >
        ↗ مشاركة
      </button>
      {open && <ShareCardDialog content={open} onClose={() => setOpen(null)} />}
    </>
  )
}
