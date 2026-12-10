// Photo and press archive (admin brief §20): a browsable library, plus a
// small gallery component used on entity pages.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  MEDIA_KINDS,
  useAllMedia,
  useEntityMedia,
  type MediaItem,
} from '@/lib/media'
import { StoredImage } from '@/components/StoredImage'
import { EmptyState, Spinner } from '@/components/ui'
import { Section } from '@/components/stats'

const LINK_TO: Record<string, string> = {
  match: '/matches/',
  team: '/clubs/',
  player: '/players/',
  coach: '/coaches/',
  referee: '/referees/',
  stadium: '/stadiums/',
  competition: '/competitions/',
  competition_season: '/competition-seasons/',
  season: '/seasons/',
}

function Tile({ m, onOpen }: { m: MediaItem; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="overflow-hidden rounded-xl border border-line bg-white text-start hover:border-brand-400"
    >
      <StoredImage
        value={m.file_path}
        alt={m.title}
        className="aspect-[4/3] w-full bg-ground object-cover"
      />
      <span className="block px-2 py-1.5">
        <span className="block truncate text-xs font-medium text-ink">
          {m.title}
        </span>
        {!['owned', 'permitted', 'public_domain'].includes(m.rights) && (
          <span className="mt-0.5 block rounded bg-amber-50 px-1 text-[10px] font-medium text-amber-800">
            غير منشورة — حقوق غير محسومة (تظهر للمحررين فقط)
          </span>
        )}
        <span className="block text-[10px] text-ink-soft">
          {MEDIA_KINDS.find((k) => k.value === m.kind)?.label}
          {m.taken_date ? ` · ${m.taken_date.slice(0, 4)}` : ''}
        </span>
      </span>
    </button>
  )
}

function Viewer({ m, onClose }: { m: MediaItem; onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-label={m.title}
      onClick={onClose}
    >
      <div
        className="flex max-h-full w-full max-w-3xl flex-col gap-2 overflow-auto rounded-2xl bg-white p-4"
        onClick={(e) => e.stopPropagation()}
      >
        <StoredImage
          value={m.file_path}
          alt={m.title}
          className="max-h-[60vh] w-full rounded-lg object-contain"
        />
        <h2 className="font-bold text-ink">{m.title}</h2>
        {m.description && (
          <p className="whitespace-pre-line text-sm text-ink">
            {m.description}
          </p>
        )}
        <p className="text-xs text-ink-soft">
          {[
            MEDIA_KINDS.find((k) => k.value === m.kind)?.label,
            m.taken_date && `التاريخ: ${m.taken_date}`,
            m.published_date && `النشر: ${m.published_date}`,
            (m.source?.title ?? m.source_text) &&
              `المصدر: ${m.source?.title ?? m.source_text}`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {m.links.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {m.links.map((l) => (
              <Link
                key={`${l.entity_type}-${l.entity_id}`}
                to={`${LINK_TO[l.entity_type] ?? '/'}${l.entity_id}`}
                className="rounded-full bg-ground px-2 py-0.5 text-xs text-brand-700 hover:underline"
              >
                عرض الصفحة المرتبطة
              </Link>
            ))}
          </div>
        )}
        <button
          type="button"
          onClick={onClose}
          className="self-end text-sm text-ink-soft hover:text-ink"
        >
          إغلاق
        </button>
      </div>
    </div>
  )
}

export function MediaArchivePage() {
  const all = useAllMedia()
  const [kind, setKind] = useState('')
  const [open, setOpen] = useState<MediaItem | null>(null)
  const list = (all.data ?? []).filter((m) => !kind || m.kind === kind)
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-xl font-bold text-ink">الأرشيف المصور والصحفي</h1>
        <p className="text-xs text-ink-soft">
          صور المباريات واللاعبين والفرق، القصاصات الصحفية، الوثائق، البرامج
          والتذاكر — مع مصدر كل مادة.
        </p>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {[{ value: '', label: 'الكل' }, ...MEDIA_KINDS].map((k) => (
          <button
            key={k.value || 'all'}
            type="button"
            onClick={() => setKind(k.value)}
            aria-pressed={kind === k.value}
            className={`min-h-9 rounded-full border px-3 text-xs font-medium ${kind === k.value ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-line bg-white text-ink-soft'}`}
          >
            {k.label}
          </button>
        ))}
      </div>
      {all.isLoading ? (
        <Spinner />
      ) : list.length === 0 ? (
        <EmptyState
          title="لا مواد في الأرشيف بعد"
          hint="تُضاف من الإدارة ← الأرشيف المصور."
        />
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {list.map((m) => (
            <Tile key={m.id} m={m} onOpen={() => setOpen(m)} />
          ))}
        </div>
      )}
      {open && <Viewer m={open} onClose={() => setOpen(null)} />}
    </div>
  )
}

/** Gallery for an entity page (shown only when something is linked). */
export function EntityMedia({
  type,
  id,
}: {
  type: string
  id: string | undefined
}) {
  const q = useEntityMedia(type, id)
  const [open, setOpen] = useState<MediaItem | null>(null)
  if (!q.data?.length) return null
  return (
    <Section title="الصور والوثائق" count={q.data.length}>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {q.data.map((m) => (
          <Tile key={m.id} m={m} onOpen={() => setOpen(m)} />
        ))}
      </div>
      {open && <Viewer m={open} onClose={() => setOpen(null)} />}
    </Section>
  )
}
