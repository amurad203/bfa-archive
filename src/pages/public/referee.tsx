// Referees: profile with matches by role, cards and penalties given as the
// main referee, and the full list of matches with the role held.
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { officialRoleLabel } from '@/lib/labels'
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
import {
  BreakdownTable,
  MatchList,
  Section,
  StatTile,
  TileGrid,
} from '@/components/stats'
import { PublicList } from './pages'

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
      const [apps, pens, missed] = mainIds.length
        ? await Promise.all([
            fetchIn<{
              yellow_card_minute: number | null
              second_yellow_minute: number | null
              red_card_minute: number | null
            }>(
              'appearances',
              'yellow_card_minute, second_yellow_minute, red_card_minute',
              'match_id',
              mainIds,
              (q) => q.is('deleted_at', null),
            ),
            fetchIn<{ id: string }>('goals', 'id', 'match_id', mainIds, (q) =>
              q.is('deleted_at', null).eq('is_penalty', true),
            ),
            fetchIn<{ id: string }>(
              'missed_penalties',
              'id',
              'match_id',
              mainIds,
            ),
          ])
        : [[], [], []]
      const yellows = apps.reduce(
        (n, a) =>
          n +
          (a.yellow_card_minute != null ? 1 : 0) +
          (a.second_yellow_minute != null ? 1 : 0),
        0,
      )
      const reds = apps.filter(
        (a) => a.red_card_minute != null || a.second_yellow_minute != null,
      ).length
      const directReds = apps.filter(
        (a) => a.red_card_minute != null && a.second_yellow_minute == null,
      ).length
      return {
        ref: ref as any,
        rows: list,
        main: mainIds.length,
        yellows,
        reds,
        directReds,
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
  const roleByMatch = new Map(data.rows.map((x) => [x.match.id, x.role]))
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
            <h1 className="text-2xl font-extrabold text-zinc-800">
              {r.name_ar}
            </h1>
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-zinc-500">
              {r.country && (
                <span>
                  {r.country.flag_emoji} {r.country.name_ar}
                </span>
              )}
              {r.date_of_birth && (
                <span>
                  الميلاد: <span className="ltr-nums">{r.date_of_birth}</span>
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
                    للساحة فقط، ومن واقع التشكيلات الموثّقة.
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
              id: 'matches',
              label: 'المباريات',
              render: () => (
                <MatchList
                  matches={data.rows.map((x) => x.match)}
                  numbered
                  extra={(m) => (
                    <span className="rounded-full bg-ground px-2 py-0.5">
                      {officialRoleLabel[roleByMatch.get(m.id) ?? ''] ?? ''}
                    </span>
                  )}
                />
              ),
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
