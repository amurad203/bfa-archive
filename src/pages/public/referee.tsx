// Referees: profile with matches by role, cards and penalties given as the
// main referee, and the full list of matches with the role held.
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { cardTotalsAll, isPlayerCard, loadCards } from '@/lib/cards'
import {
  MATCH_COLS,
  byDateDesc,
  fetchAll,
  fetchIn,
  isPlayed,
  liveMatch,
  pct,
  type MatchRow,
} from '@/lib/stats'
import { Card, EmptyState, Spinner } from '@/components/ui'
import { StoredImage } from '@/components/StoredImage'
import { EditLinkSolid } from '@/components/EditLink'
import { Tabs } from '@/components/Tabs'
import { BreakdownTable, Section, StatTile, TileGrid } from '@/components/stats'
import { PublicList } from './pages'
import { RefereeMatchesTab, RefereeRecordsTab } from './refereeTabs'

export function RefereesPage() {
  return (
    <PublicList
      title="الحكام"
      table="referees"
      detail={(id) => `/referees/${id}`}
      countryField="nationality_country_code"
      logoField="photo_url"
    />
  )
}

interface OfficialRow {
  role: string
  match: MatchRow
}

export function RefereeDetail() {
  const { id } = useParams()
  const { data, isLoading } = useQuery({
    queryKey: ['referee-profile', id],
    queryFn: async () => {
      const [{ data: ref }, rows] = await Promise.all([
        supabase
          .from('referees')
          .select('*, country:nationality_country_code(name_ar, flag_emoji)')
          .eq('id', id!)
          .single(),
        fetchAll<OfficialRow>(() =>
          supabase
            .from('match_officials')
            .select(`role, match:match_id(${MATCH_COLS})`)
            .eq('referee_id', id!),
        ),
      ])
      const list = liveMatch(rows).sort((a, b) => byDateDesc(a.match, b.match))
      // Cards and penalties only count where he was the man in the middle.
      const mainIds = list
        .filter((r) => r.role === 'referee')
        .map((r) => r.match.id)
      const [{ cards, totals }, pens, missed] = await Promise.all([
        loadCards(mainIds),
        mainIds.length
          ? fetchIn<{ id: string }>('goals', 'id', 'match_id', mainIds, (q) =>
              q.is('deleted_at', null).eq('is_penalty', true),
            )
          : Promise.resolve([]),
        mainIds.length
          ? fetchIn<{ id: string }>(
              'missed_penalties',
              'id',
              'match_id',
              mainIds,
            )
          : Promise.resolve([]),
      ])
      // Players' cards (documented team totals applied once); coaches apart.
      const { yellows, reds } = cardTotalsAll(cards, totals)
      const directReds = cards.filter(
        (c) => isPlayerCard(c) && c.card_type === 'red',
      ).length
      const staffCards = cards.filter((c) => !isPlayerCard(c)).length
      return {
        ref: ref as any,
        rows: list,
        main: mainIds.length,
        yellows,
        reds,
        directReds,
        staffCards,
        pens: pens.length + missed.length,
      }
    },
  })
  if (isLoading) return <Spinner />
  if (!data?.ref)
    return <p className="p-8 text-center text-zinc-500">غير موجود.</p>
  const r = data.ref
  const count = (...roles: string[]) =>
    data.rows.filter((x) => roles.includes(x.role)).length
  const mainMatches = data.rows
    .filter((x) => x.role === 'referee')
    .map((x) => x.match)
  const mainPlayed = mainMatches.filter(isPlayed)
  const homeW = mainPlayed.filter((m) => m.home_score! > m.away_score!).length
  const draws = mainPlayed.filter((m) => m.home_score === m.away_score).length

  // Competitions he officiated, by role.
  const comps = new Map<string, { name: string; n: number; main: number }>()
  for (const x of data.rows) {
    const key = x.match.cs?.competition?.id ?? 'friendly'
    const cur = comps.get(key) ?? {
      name: x.match.cs?.competition?.name_ar ?? 'مباريات ودية',
      n: 0,
      main: 0,
    }
    cur.n++
    if (x.role === 'referee') cur.main++
    comps.set(key, cur)
  }

  return (
    <div className="flex flex-col gap-5">
      <Card className="relative">
        <div className="absolute end-3 top-3">
          <EditLinkSolid to={`/admin/referees/${id}/edit`} />
        </div>
        <div className="flex items-center gap-4">
          <StoredImage
            value={r.photo_url}
            alt={r.name_ar}
            className="size-20 shrink-0 rounded-full bg-ground object-cover"
          />
          <div>
            <p className="text-xs text-ink-soft">حكم</p>
            <h1 className="flex flex-wrap items-center gap-2 text-2xl font-extrabold text-zinc-800">
              {r.name_ar}
              {r.international_from && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                  حكم دولي{' '}
                  <span className="ltr-nums">
                    {r.international_from}
                    {r.international_to ? `–${r.international_to}` : ''}
                  </span>
                </span>
              )}
            </h1>
            {(r.alt_names ?? []).length > 0 && (
              <p className="text-xs text-ink-soft">
                يُكتب أيضًا: {r.alt_names.join('، ')}
              </p>
            )}
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-zinc-500">
              {r.country && (
                <span>
                  {r.country.flag_emoji} {r.country.name_ar}
                </span>
              )}
              {(r.date_of_birth || r.birth_place) && (
                <span>
                  الميلاد:{' '}
                  {r.date_of_birth && (
                    <span className="ltr-nums">{r.date_of_birth}</span>
                  )}
                  {r.date_of_birth && r.birth_place && ' — '}
                  {r.birth_place}
                </span>
              )}
              {(r.career_start_year || data.rows.length > 0) && (
                <span>
                  المسيرة:{' '}
                  <span className="ltr-nums">{careerSpan(r, data.rows)}</span>
                  {!r.career_start_year && (
                    <span className="text-[11px]">
                      {' '}
                      (حسب المباريات الموثقة)
                    </span>
                  )}
                </span>
              )}
            </div>
          </div>
        </div>
      </Card>

      {data.rows.length === 0 ? (
        <EmptyState title="لا مباريات مسجّلة بعد" />
      ) : (
        <Tabs
          items={[
            {
              id: 'overview',
              label: 'الإحصائيات',
              render: () => (
                <div className="flex flex-col gap-6">
                  <TileGrid>
                    <StatTile
                      label="مجموع المباريات"
                      value={data.rows.length}
                      tone="brand"
                    />
                    <StatTile label="حكم ساحة" value={count('referee')} />
                    <StatTile
                      label="حكم مساعد"
                      value={count('assistant_1', 'assistant_2')}
                    />
                    <StatTile label="حكم رابع" value={count('fourth')} />
                    <StatTile label="حكم فيديو" value={count('var', 'avar')} />
                    <StatTile
                      label="ضربات جزاء احتسبها"
                      value={data.pens}
                      sub={
                        data.main
                          ? `${(data.pens / data.main).toFixed(2)} /مباراة`
                          : undefined
                      }
                    />
                    <StatTile
                      label="إنذارات"
                      value={data.yellows}
                      tone="warn"
                      sub={
                        data.main
                          ? `${(data.yellows / data.main).toFixed(2)} /مباراة`
                          : undefined
                      }
                    />
                    <StatTile
                      label="حالات طرد"
                      value={data.reds}
                      tone="bad"
                      sub={`${data.directReds} مباشر`}
                    />
                    {data.staffCards > 0 && (
                      <StatTile
                        label="بطاقات للأجهزة الفنية"
                        value={data.staffCards}
                      />
                    )}
                    <StatTile
                      label="فوز صاحب الأرض"
                      value={`${pct(homeW, mainPlayed.length)}%`}
                      sub="حين أدار المباراة"
                    />
                    <StatTile
                      label="تعادل"
                      value={`${pct(draws, mainPlayed.length)}%`}
                    />
                  </TileGrid>
                  <p className="-mt-3 text-[11px] text-ink-soft">
                    البطاقات وضربات الجزاء تُحتسب في المباريات التي أدارها حكمًا
                    للساحة فقط، من البطاقات الموثّقة (بتشكيلة أو بدونها).
                  </p>
                  <Section title="حسب البطولة">
                    <BreakdownTable
                      head={['البطولة', 'مباريات', 'حكم ساحة']}
                      rows={[...comps.entries()]
                        .sort((a, b) => b[1].n - a[1].n)
                        .map(([k, c]) => ({
                          key: k,
                          cells: [
                            <span key="n" className="text-ink">
                              {c.name}
                            </span>,
                            c.n,
                            c.main,
                          ],
                        }))}
                    />
                  </Section>
                </div>
              ),
            },
            {
              id: 'records',
              label: 'المسيرة والسجلات',
              render: () => <RefereeRecordsTab rows={data.rows} />,
            },
            {
              id: 'matches',
              label: 'المباريات',
              render: () => <RefereeMatchesTab rows={data.rows} />,
            },
          ]}
        />
      )}
      <p className="text-center text-xs text-ink-soft">
        <Link to="/referees" className="hover:text-brand-700">
          جميع الحكام ←
        </Link>
      </p>
    </div>
  )
}

/** "1995–2010" from the recorded years, else from documented matches. */
function careerSpan(
  r: { career_start_year: number | null; career_end_year: number | null },
  rows: { match: { match_date: string } }[],
) {
  const from =
    r.career_start_year ?? rows[rows.length - 1]?.match.match_date.slice(0, 4)
  const to =
    r.career_end_year ??
    (r.career_start_year ? '…' : rows[0]?.match.match_date.slice(0, 4))
  return String(from) === String(to) ? String(from) : `${from}–${to}`
}
