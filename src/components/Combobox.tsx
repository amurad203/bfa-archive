import { useEffect, useMemo, useRef, useState } from 'react'
import { normalizeAr } from '@/lib/normalize'

export interface ComboOption {
  id: string
  label: string
  sublabel?: string | null
}

interface Props {
  options: ComboOption[]
  value: string | null
  onChange: (id: string | null) => void
  placeholder?: string
  /** Label for the inline "add new" row; omit to hide it. */
  addNewLabel?: string
  onAddNew?: (typedTerm: string) => void
  disabled?: boolean
  /** Ids to float to the top of the list (recent selections). */
  recentIds?: string[]
}

/**
 * Searchable combobox with client-side fuzzy filtering (normalized Arabic) and
 * an optional inline "+ add new" row (spec §5). Full-width and 44px targets for
 * iPad. Small entity lists are preloaded and filtered locally.
 */
export function Combobox({
  options,
  value,
  onChange,
  placeholder = 'اختر…',
  addNewLabel,
  onAddNew,
  disabled,
  recentIds = [],
}: Props) {
  const [open, setOpen] = useState(false)
  const [term, setTerm] = useState('')
  const [active, setActive] = useState(0)
  const rootRef = useRef<HTMLDivElement>(null)

  const selected = options.find((o) => o.id === value) ?? null

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [])

  const filtered = useMemo(() => {
    const nq = normalizeAr(term)
    let list = options
    if (nq) {
      const lq = term.toLowerCase()
      list = options.filter(
        (o) =>
          normalizeAr(o.label).includes(nq) ||
          (o.sublabel?.toLowerCase().includes(lq) ?? false),
      )
    } else if (recentIds.length) {
      const rank = new Map(recentIds.map((id, i) => [id, i]))
      list = [...options].sort((a, b) => {
        const ra = rank.has(a.id) ? rank.get(a.id)! : Infinity
        const rb = rank.has(b.id) ? rank.get(b.id)! : Infinity
        return ra - rb
      })
    }
    return list.slice(0, 50)
  }, [options, term, recentIds])

  const showAddNew = Boolean(addNewLabel && onAddNew)

  function choose(id: string) {
    onChange(id)
    setOpen(false)
    setTerm('')
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-11 w-full items-center justify-between rounded-lg border border-zinc-300 bg-white px-3 text-start text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100 disabled:opacity-50"
      >
        <span className={selected ? 'text-zinc-800' : 'text-zinc-400'}>
          {selected ? selected.label : placeholder}
        </span>
        <span className="flex items-center gap-2">
          {selected && (
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation()
                onChange(null)
              }}
              className="text-zinc-400 hover:text-zinc-700"
              aria-label="مسح"
            >
              ✕
            </span>
          )}
          <span className="text-zinc-400">▾</span>
        </span>
      </button>

      {open && (
        <div className="absolute z-30 mt-1 w-full overflow-hidden rounded-lg border border-zinc-200 bg-white shadow-lg">
          <div className="p-2">
            <input
              autoFocus
              value={term}
              onChange={(e) => {
                setTerm(e.target.value)
                setActive(0)
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault()
                  setActive((a) => Math.min(a + 1, filtered.length - 1))
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault()
                  setActive((a) => Math.max(a - 1, 0))
                } else if (e.key === 'Enter') {
                  e.preventDefault()
                  if (filtered[active]) choose(filtered[active].id)
                  else if (showAddNew) onAddNew!(term)
                } else if (e.key === 'Escape') {
                  setOpen(false)
                }
              }}
              placeholder="بحث…"
              className="min-h-10 w-full rounded-md border border-zinc-200 px-2 text-sm outline-none focus:border-brand-500"
            />
          </div>

          <ul className="max-h-64 overflow-y-auto">
            {filtered.map((o, i) => (
              <li key={o.id}>
                <button
                  type="button"
                  onMouseEnter={() => setActive(i)}
                  onClick={() => choose(o.id)}
                  className={`flex min-h-11 w-full flex-col items-start justify-center px-3 text-start ${
                    i === active ? 'bg-brand-50' : 'hover:bg-zinc-50'
                  }`}
                >
                  <span className="text-sm text-zinc-800">{o.label}</span>
                  {o.sublabel && (
                    <span className="text-xs text-zinc-400">{o.sublabel}</span>
                  )}
                </button>
              </li>
            ))}

            {filtered.length === 0 && !showAddNew && (
              <li className="px-3 py-3 text-center text-sm text-zinc-400">
                لا نتائج
              </li>
            )}

            {showAddNew && (
              <li className="border-t border-zinc-100">
                <button
                  type="button"
                  onClick={() => onAddNew!(term)}
                  className="min-h-11 w-full px-3 text-start text-sm font-semibold text-brand-700 hover:bg-brand-50"
                >
                  + {addNewLabel}
                  {term ? ` «${term}»` : ''}
                </button>
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  )
}
