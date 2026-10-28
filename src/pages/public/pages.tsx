import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { normalizeAr } from '@/lib/normalize'
import { bahrainiFirst } from '@/lib/sort'
import { EmptyState, Input, Select, Spinner } from '@/components/ui'
import { Crest } from '@/components/Crest'

// ---------------------------------------------------------------------------
// Shared: a searchable public list linking to detail pages.
// ---------------------------------------------------------------------------
export function PublicList({
  title,
  table,
  filter,
  detail,
  countryField,
  logoField,
}: {
  title: string
  table: string
  filter?: (q: any) => any
  detail: (id: string) => string
  /** Column holding the country code, to enable a بحريني/أجنبي filter. */
  countryField?: string
  /** Column holding the logo/photo path — renders a crest on each tile. */
  logoField?: string
}) {
  const [q, setQ] = useState('')
  const [nat, setNat] = useState<'' | 'bh' | 'foreign'>('')
  const { data, isLoading } = useQuery({
    queryKey: ['public-list', table, countryField ?? '', logoField ?? ''],
    queryFn: async () => {
      const extras = [countryField, logoField].filter(Boolean).join(', ')
      const cols = 'id, name_ar, name_en' + (extras ? `, ${extras}` : '')
      let query = supabase.from(table).select(cols).order('name_ar')
      if (filter) query = filter(query)
      const { data, error } = await query
      if (error) throw error
      return data as unknown as Array<{
        id: string
        name_ar: string
        name_en: string | null
        [k: string]: unknown
      }>
    },
  })
  type Row = {
    id: string
    name_ar: string
    name_en: string | null
    [k: string]: unknown
  }
  // Null country is treated as Bahraini — matches the ordering helper.
  const isBhRow = (r: Row) => {
    if (!countryField) return true
    const c = r[countryField] as string | null | undefined
    return !c || c === 'BH'
  }
  const nq = normalizeAr(q)
  let items = (data ?? []).filter((r) => {
    if (nq && !normalizeAr(r.name_ar).includes(nq)) return false
    if (countryField && nat) {
      const bh = isBhRow(r)
      if (nat === 'bh' && !bh) return false
      if (nat === 'foreign' && bh) return false
    }
    return true
  })
  if (countryField) {
    items = bahrainiFirst(
      items,
      (r) => r[countryField] as string | null,
      (r) => r.name_ar,
    )
  }
  const bhItems = countryField ? items.filter(isBhRow) : items
  const foreignItems = countryField ? items.filter((r) => !isBhRow(r)) : []

  const grid = (list: typeof items) => (
    <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {list.map((r) => {
        const foreign = countryField && !isBhRow(r)
        const logo = logoField ? (r[logoField] as string | null) : null
        return (
          <li key={r.id}>
            <Link
              to={detail(r.id)}
              className="flex min-h-12 items-center justify-between gap-2 rounded-lg border border-line bg-white px-3 text-sm font-medium text-ink hover:border-brand-500"
            >
              <span className="flex min-w-0 items-center gap-2">
                {logoField && <Crest value={logo} name={r.name_ar} size={22} />}
                <span className="truncate">{r.name_ar}</span>
              </span>
              {foreign && (
                <span className="shrink-0 rounded-full bg-ground px-1.5 py-0.5 text-[10px] text-ink-soft">
                  أجنبي
                </span>
              )}
            </Link>
          </li>
        )
      })}
    </ul>
  )

  const groupHeader = (label: string, count: number) => (
    <div className="mt-1 flex items-center gap-2">
      <h2 className="text-sm font-bold text-zinc-500">{label}</h2>
      <span className="ltr-nums text-xs text-zinc-400">({count})</span>
      <span className="h-px flex-1 bg-zinc-200" />
    </div>
  )

  return (
    <div className="flex flex-col gap-4">
      {title && <h1 className="text-xl font-bold text-zinc-800">{title}</h1>}
      <div className="flex flex-col gap-3 sm:flex-row">
        <Input
          placeholder="بحث…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        {countryField && (
          <Select
            value={nat}
            onChange={(e) => setNat(e.target.value as '' | 'bh' | 'foreign')}
            className="sm:w-48"
          >
            <option value="">الجميع</option>
            <option value="bh">بحريني فقط</option>
            <option value="foreign">أجنبي فقط</option>
          </Select>
        )}
      </div>
      {isLoading ? (
        <Spinner />
      ) : items.length === 0 ? (
        <EmptyState title="لا توجد نتائج" />
      ) : countryField &&
        !nat &&
        bhItems.length > 0 &&
        foreignItems.length > 0 ? (
        // Grouped view: Bahraini section, then foreign section.
        <div className="flex flex-col gap-3">
          {groupHeader('بحريني', bhItems.length)}
          {grid(bhItems)}
          {groupHeader('أجنبي', foreignItems.length)}
          {grid(foreignItems)}
        </div>
      ) : (
        grid(items)
      )}
    </div>
  )
}

export function ClubsPage() {
  return (
    <PublicList
      title="الأندية"
      table="teams"
      filter={(q) => q.eq('team_type', 'club')}
      detail={(id) => `/clubs/${id}`}
      countryField="country_code"
      logoField="logo_url"
    />
  )
}
export function NationalTeamsPage() {
  return (
    <PublicList
      title="المنتخبات الوطنية"
      table="teams"
      filter={(q) => q.eq('team_type', 'national_team')}
      detail={(id) => `/clubs/${id}`}
      logoField="logo_url"
    />
  )
}
