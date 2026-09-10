import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { normalizeAr } from '@/lib/normalize'
import { Crest } from './Crest'

interface Hit {
  id: string
  label: string
  sub?: string | null
  photo?: string | null
  group: string
  to: string
}

/**
 * Typeahead search: 200ms-debounced, groups results by entity, closes on
 * outside click / Escape. Enter submits to /search for the full results
 * page. Replaces the plain input in the app-bar.
 */
export function LiveSearch() {
  const navigate = useNavigate()
  const [term, setTerm] = useState('')
  const [debounced, setDebounced] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const rootRef = useRef<HTMLDivElement>(null)

  // Debounce the input.
  useEffect(() => {
    const t = setTimeout(() => setDebounced(term.trim()), 200)
    return () => clearTimeout(t)
  }, [term])

  // Close on outside click.
  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [])

  const nq = normalizeAr(debounced)
  const { data, isFetching } = useQuery({
    queryKey: ['live-search', nq],
    enabled: nq.length >= 2,
    staleTime: 60_000,
    queryFn: async () => {
      const pattern = `%${nq}%`
      const [teams, players, coaches, stadiums, competitions] =
        await Promise.all([
          supabase
            .from('teams')
            .select('id, name_ar, name_en, logo_url, team_type, country_code')
            .ilike('name_ar_normalized', pattern)
            .limit(6),
          supabase
            .from('players')
            .select('id, name_ar, name_en, photo_url, nationality_country_code')
            .ilike('name_ar_normalized', pattern)
            .limit(6),
          supabase
            .from('coaches')
            .select('id, name_ar, name_en, photo_url, nationality_country_code')
            .ilike('name_ar_normalized', pattern)
            .limit(5),
          supabase
            .from('stadiums')
            .select('id, name_ar, city, country_code')
            .ilike('name_ar_normalized', pattern)
            .limit(4),
          supabase
            .from('competitions')
            .select('id, name_ar, logo_url')
            .ilike('name_ar_normalized', pattern)
            .limit(4),
        ])

      // Null country counts as Bahraini (see earlier design note).
      const isBh = (c: string | null | undefined) => !c || c === 'BH'
      // Sort Bahraini first, then foreign, each group keeping arrival order.
      const bhFirst = <T,>(rows: T[], countryOf: (r: T) => any) =>
        [...rows].sort((a, b) => {
          const av = isBh(countryOf(a)) ? 0 : 1
          const bv = isBh(countryOf(b)) ? 0 : 1
          return av - bv
        })

      const hits: Hit[] = []
      const sortedTeams = bhFirst(
        (teams.data ?? []) as any[],
        (t) => t.country_code,
      )
      for (const t of sortedTeams) {
        hits.push({
          id: t.id,
          label: t.name_ar,
          sub: t.name_en,
          photo: t.logo_url,
          group: t.team_type === 'national_team' ? 'منتخبات' : 'أندية',
          to: `/clubs/${t.id}`,
        })
      }
      for (const p of bhFirst(
        (players.data ?? []) as any[],
        (r) => r.nationality_country_code,
      )) {
        hits.push({
          id: p.id,
          label: p.name_ar,
          sub: p.name_en,
          photo: p.photo_url,
          group: 'لاعبون',
          to: `/players/${p.id}`,
        })
      }
      for (const c of bhFirst(
        (coaches.data ?? []) as any[],
        (r) => r.nationality_country_code,
      )) {
        hits.push({
          id: c.id,
          label: c.name_ar,
          sub: c.name_en,
          photo: c.photo_url,
          group: 'مدربون',
          to: `/coaches/${c.id}`,
        })
      }
      for (const s of bhFirst(
        (stadiums.data ?? []) as any[],
        (r) => r.country_code,
      )) {
        hits.push({
          id: s.id,
          label: s.name_ar,
          sub: s.city,
          group: 'ملاعب',
          to: `/stadiums/${s.id}`,
        })
      }
      for (const c of (competitions.data ?? []) as any[]) {
        hits.push({
          id: c.id,
          label: c.name_ar,
          photo: c.logo_url,
          group: 'بطولات',
          to: `#`, // no competition detail page yet
        })
      }
      return hits
    },
  })

  const flat = data ?? []
  // Group hits in the order they were pushed above.
  const grouped = useMemo(() => {
    const m = new Map<string, Hit[]>()
    for (const h of flat) {
      const list = m.get(h.group) ?? []
      list.push(h)
      m.set(h.group, list)
    }
    return [...m.entries()]
  }, [flat])

  function pick(hit: Hit) {
    if (hit.to === '#') return
    navigate(hit.to)
    setOpen(false)
    setTerm('')
    setDebounced('')
  }
  function submit() {
    const q = term.trim()
    if (!q) return
    navigate(`/search?q=${encodeURIComponent(q)}`)
    setOpen(false)
  }
  function onKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((a) => Math.min(a + 1, flat.length - 1))
      setOpen(true)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => Math.max(a - 1, 0))
    } else if (e.key === 'Enter') {
      // Always go to the full "show all" results page — clicking a specific
      // row is still the way to jump straight to one entity.
      e.preventDefault()
      submit()
    } else if (e.key === 'Escape') {
      setOpen(false)
    }
  }

  const showPanel = open && debounced.length >= 2

  return (
    <div
      ref={rootRef}
      className="flex flex-1 justify-center"
      onFocus={() => setOpen(true)}
    >
      <div className="relative w-full max-w-md">
        <input
          value={term}
          onChange={(e) => {
            setTerm(e.target.value)
            setActive(0)
            setOpen(true)
          }}
          onKeyDown={onKey}
          placeholder="ابحث عن لاعب، نادٍ، مباراة…"
          className="h-9 w-full rounded-full border border-white/15 bg-white/10 px-4 text-white placeholder:text-white/50 focus:border-white/40 focus:bg-white/15 focus:outline-none text-base sm:text-sm"
        />

        {showPanel && (
          <div className="absolute inset-x-0 top-11 z-50 overflow-hidden rounded-xl border border-line bg-white text-ink shadow-xl">
            {isFetching && flat.length === 0 && (
              <div className="p-4 text-center text-xs text-ink-soft">
                جارٍ البحث…
              </div>
            )}
            {!isFetching && flat.length === 0 && (
              <div className="p-4 text-center text-xs text-ink-soft">
                لا نتائج لـ «{debounced}»
              </div>
            )}
            {flat.length > 0 && (
              <ul className="max-h-[70vh] overflow-y-auto">
                {grouped.map(([group, hits]) => (
                  <li key={group}>
                    <div className="sticky top-0 border-b border-line bg-ground px-3 py-1 text-[10px] font-bold uppercase text-ink-soft">
                      {group}
                    </div>
                    {hits.map((h) => {
                      const idx = flat.indexOf(h)
                      return (
                        <button
                          key={h.id}
                          type="button"
                          onMouseEnter={() => setActive(idx)}
                          onClick={() => pick(h)}
                          className={`flex w-full items-center gap-2 px-3 py-2 text-start text-sm ${
                            idx === active ? 'bg-brand-50' : 'hover:bg-ground'
                          }`}
                        >
                          <Crest value={h.photo} name={h.label} size={22} />
                          <span className="flex min-w-0 flex-col">
                            <span className="truncate text-ink">{h.label}</span>
                            {h.sub && (
                              <span className="truncate text-xs text-ink-soft">
                                {h.sub}
                              </span>
                            )}
                          </span>
                        </button>
                      )
                    })}
                  </li>
                ))}
                <li className="border-t border-line">
                  <button
                    type="button"
                    onClick={submit}
                    className="w-full px-3 py-2 text-start text-xs font-medium text-brand-700 hover:bg-brand-50"
                  >
                    عرض كل النتائج لـ «{term.trim()}» ←
                  </button>
                </li>
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
