// Encyclopedia pages for admin-designated records: derbies (§14), football
// families (§18) and historical clubs and mergers (§21).
import { periodSelect } from '@/lib/partialDate'
import { useMemo } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useArchive } from '@/lib/archive'
import {
  buildParts,
  coaches,
  deciders,
  general,
  loadH2H,
  makeView,
  referees,
  scorers,
  stadiums,
} from '@/lib/h2h'
import { loadCareer } from '@/lib/h2hCareer'
import { Crest } from '@/components/Crest'
import { Card, EmptyState, Spinner } from '@/components/ui'
import {
  BreakdownTable,
  MatchList,
  Section,
  StatTile,
  TileGrid,
} from '@/components/stats'

function Back() {
  return (
    <Link
      to="/encyclopedia"
      className="text-xs text-ink-soft hover:text-brand-700"
    >
      الموسوعة ←
    </Link>
  )
}

// ---------------------------------------------------------------------------
// §14 Derbies
// ---------------------------------------------------------------------------
interface Rivalry {
  id: string
  name_ar: string
  team_a_id: string
  team_b_id: string
  description: string | null
  key_events: string | null
  a: { id: string; name_ar: string; logo_url: string | null } | null
  b: { id: string; name_ar: string; logo_url: string | null } | null
}
const RIVALRY_COLS =
  'id, name_ar, team_a_id, team_b_id, description, key_events, a:team_a_id(id, name_ar, logo_url), b:team_b_id(id, name_ar, logo_url)'

export function DerbiesPage() {
  const q = useQuery({
    queryKey: ['rivalries'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('rivalries')
        .select(RIVALRY_COLS)
        .order('sort_order', { nullsFirst: false })
      return (error ? [] : (data ?? [])) as unknown as Rivalry[]
    },
  })
  return (
    <div className="flex flex-col gap-5">
      <div>
        <Back />
        <h1 className="text-xl font-bold text-ink">
          الديربيات والمواجهات التاريخية
        </h1>
        <p className="text-xs text-ink-soft">
          المواجهات التي حددتها إدارة الأرشيف ديربيات أو مواجهات تاريخية.
        </p>
      </div>
      {q.isLoading ? (
        <Spinner />
      ) : (q.data ?? []).length === 0 ? (
        <EmptyState
          title="لم تُحدد أي ديربيات بعد"
          hint="تُضاف من الإدارة ← الديربيات والعائلات. لا تُصنف المواجهات تلقائيًا."
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {q.data!.map((r) => (
            <Link
              key={r.id}
              to={`/encyclopedia/derbies/${r.id}`}
              className="flex flex-col gap-2 rounded-2xl border border-line bg-white p-4 hover:border-brand-400"
            >
              <span className="flex items-center justify-center gap-3">
                <Crest value={r.a?.logo_url} name={r.a?.name_ar} size={40} />
                <span className="text-lg font-bold text-ink-soft">×</span>
                <Crest value={r.b?.logo_url} name={r.b?.name_ar} size={40} />
              </span>
              <span className="text-center font-bold text-ink">
                {r.name_ar}
              </span>
              <span className="text-center text-xs text-ink-soft">
                {r.a?.name_ar} × {r.b?.name_ar}
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}

export function DerbyDetail() {
  const { id } = useParams()
  const r = useQuery({
    queryKey: ['rivalry', id],
    queryFn: async () => {
      const { data } = await supabase
        .from('rivalries')
        .select(RIVALRY_COLS)
        .eq('id', id!)
        .single()
      return data as unknown as Rivalry | null
    },
  })
  const a = r.data?.team_a_id
  const b = r.data?.team_b_id
  const h2h = useQuery({
    queryKey: ['h2h-full', a, b],
    enabled: !!a && !!b,
    queryFn: () => loadH2H(a!, b!),
  })
  const career = useQuery({
    queryKey: ['h2h-career', a, b],
    enabled: !!a && !!b,
    queryFn: () => loadCareer(a!, b!),
  })
  const v = useMemo(
    () =>
      h2h.data
        ? makeView(h2h.data, buildParts(h2h.data), h2h.data.matches)
        : null,
    [h2h.data],
  )
  const facts = useMemo(() => {
    if (!v) return null
    return {
      g: general(v),
      s: scorers(v),
      d: deciders(v),
      st: stadiums(v),
      c: coaches(v),
      rf: referees(v),
    }
  }, [v])
  if (r.isLoading) return <Spinner />
  if (!r.data) return <EmptyState title="غير موجود" />
  const R = r.data
  return (
    <div className="flex flex-col gap-5">
      <div>
        <Link
          to="/encyclopedia/derbies"
          className="text-xs text-ink-soft hover:text-brand-700"
        >
          الديربيات ←
        </Link>
        <h1 className="text-xl font-bold text-ink">{R.name_ar}</h1>
      </div>
      <Card className="flex flex-col gap-3">
        <div className="flex items-center justify-center gap-4">
          <Link
            to={`/clubs/${R.team_a_id}`}
            className="flex flex-col items-center gap-1"
          >
            <Crest value={R.a?.logo_url} name={R.a?.name_ar} size={56} />
            <span className="font-bold text-ink">{R.a?.name_ar}</span>
          </Link>
          <span className="text-2xl font-bold text-ink-soft">×</span>
          <Link
            to={`/clubs/${R.team_b_id}`}
            className="flex flex-col items-center gap-1"
          >
            <Crest value={R.b?.logo_url} name={R.b?.name_ar} size={56} />
            <span className="font-bold text-ink">{R.b?.name_ar}</span>
          </Link>
        </div>
        {R.description && (
          <p className="whitespace-pre-line text-sm leading-relaxed text-ink">
            {R.description}
          </p>
        )}
        <Link
          to={`/head-to-head?a=${R.team_a_id}&b=${R.team_b_id}`}
          className="self-center rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
        >
          التحليل الكامل للمواجهات (13 قسمًا) ←
        </Link>
      </Card>
      {!facts || !v ? (
        <Spinner />
      ) : v.ms.length === 0 ? (
        <EmptyState title="لا مباريات موثقة بين الفريقين بعد" />
      ) : (
        <>
          <TileGrid>
            <StatTile label="مباريات" value={facts.g.rec.n} tone="brand" />
            <StatTile
              label={`فوز ${v.name(v.a)}`}
              value={facts.g.rec.aw}
              tone="good"
            />
            <StatTile label="تعادل" value={facts.g.rec.d} />
            <StatTile
              label={`فوز ${v.name(v.b)}`}
              value={facts.g.rec.bw}
              tone="bad"
            />
            <StatTile
              label="الأهداف"
              value={`${facts.g.rec.ag}–${facts.g.rec.bg}`}
            />
            <StatTile label="نهائيات" value={facts.d.groups[0].list.length} />
          </TileGrid>
          <div className="grid gap-3 md:grid-cols-2">
            <Section title="أول مواجهة موثقة">
              <MatchList matches={facts.g.first ? [facts.g.first] : []} />
            </Section>
            <Section title="أكبر النتائج">
              <MatchList
                matches={[facts.g.biggestWin.a, facts.g.biggestWin.b].filter(
                  (x): x is NonNullable<typeof x> => !!x,
                )}
                empty="—"
              />
            </Section>
          </div>
          <Section title="أبرز الهدافين">
            <BreakdownTable
              head={['اللاعب', 'الفريق', 'الأهداف']}
              rows={facts.s.list.slice(0, 10).map((x) => ({
                key: x.key,
                cells: [
                  <Link
                    key="p"
                    to={`/players/${x.playerId}`}
                    className="text-ink hover:text-brand-700"
                  >
                    {v.player(x.playerId)?.name_ar ?? '—'}
                  </Link>,
                  v.name(x.teamId),
                  x.goals,
                ],
              }))}
            />
          </Section>
          {facts.d.groups[0].list.length > 0 && (
            <Section title="النهائيات" count={facts.d.groups[0].list.length}>
              <MatchList matches={[...facts.d.groups[0].list].reverse()} />
            </Section>
          )}
          <div className="grid gap-3 md:grid-cols-2">
            <Card className="flex flex-col gap-1.5 !p-4">
              <p className="text-xs font-bold text-ink">
                لاعبون مثّلوا الناديين
              </p>
              {career.isLoading ? (
                <Spinner />
              ) : (career.data?.players ?? []).length === 0 ? (
                <span className="text-xs text-ink-soft">لا يوجد موثق</span>
              ) : (
                career.data!.players.slice(0, 10).map((p) => (
                  <Link
                    key={p.player.id}
                    to={`/players/${p.player.id}`}
                    className="text-sm text-ink hover:text-brand-700"
                  >
                    {p.player.name_ar}
                  </Link>
                ))
              )}
            </Card>
            <Card className="flex flex-col gap-1.5 !p-4">
              <p className="text-xs font-bold text-ink">
                مدربون قادوا الفريقين
              </p>
              {(career.data?.coaches ?? []).length === 0 ? (
                <span className="text-xs text-ink-soft">لا يوجد موثق</span>
              ) : (
                career.data!.coaches.map((c) => (
                  <Link
                    key={c.coachId}
                    to={`/coaches/${c.coachId}`}
                    className="text-sm text-ink hover:text-brand-700"
                  >
                    {c.name}
                  </Link>
                ))
              )}
            </Card>
            <Card className="flex flex-col gap-1.5 !p-4">
              <p className="text-xs font-bold text-ink">الملاعب</p>
              {facts.st.list.slice(0, 6).map((s) => (
                <span
                  key={s.stadium.id}
                  className="flex justify-between text-sm"
                >
                  <Link
                    to={`/stadiums/${s.stadium.id}`}
                    className="text-ink hover:text-brand-700"
                  >
                    {s.stadium.name_ar}
                  </Link>
                  <span className="ltr-nums text-xs text-ink-soft">
                    {s.matches}
                  </span>
                </span>
              ))}
              {facts.st.list.length === 0 && (
                <span className="text-xs text-ink-soft">—</span>
              )}
            </Card>
            <Card className="flex flex-col gap-1.5 !p-4">
              <p className="text-xs font-bold text-ink">الحكام</p>
              {facts.rf.list.slice(0, 6).map((x) => (
                <span key={x.ref.id} className="flex justify-between text-sm">
                  <Link
                    to={`/referees/${x.ref.id}`}
                    className="text-ink hover:text-brand-700"
                  >
                    {x.ref.name_ar}
                  </Link>
                  <span className="ltr-nums text-xs text-ink-soft">
                    {x.matches}
                  </span>
                </span>
              ))}
              {facts.rf.list.length === 0 && (
                <span className="text-xs text-ink-soft">—</span>
              )}
            </Card>
          </div>
        </>
      )}
      {R.key_events && (
        <Section title="الأحداث التاريخية المرتبطة بالمواجهة">
          <Card>
            <p className="whitespace-pre-line text-sm leading-relaxed text-ink">
              {R.key_events}
            </p>
          </Card>
        </Section>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// §18 Football families
// ---------------------------------------------------------------------------
interface FamilyMember {
  id: string
  relation: string | null
  generation: number | null
  player: { id: string; name_ar: string; photo_url: string | null } | null
  coach: { id: string; name_ar: string; photo_url: string | null } | null
  referee: { id: string; name_ar: string; photo_url: string | null } | null
}
export function FamiliesPage() {
  const archive = useArchive()
  const q = useQuery({
    queryKey: ['families'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('families')
        .select(
          'id, name_ar, description, source, members:family_members(id, relation, generation, player:player_id(id, name_ar, photo_url), coach:coach_id(id, name_ar, photo_url), referee:referee_id(id, name_ar, photo_url))',
        )
        .order('name_ar')
      return (error ? [] : (data ?? [])) as unknown as {
        id: string
        name_ar: string
        description: string | null
        source: string | null
        members: FamilyMember[]
      }[]
    },
  })
  // Relatives who played together or against each other (documented matches).
  const links = useMemo(() => {
    if (!archive.data || !q.data)
      return new Map<
        string,
        { together: number; against: number; sameTeams: Set<string> }
      >()
    const parts = [...buildParts(archive.data).values()]
    const byMatch = new Map<string, typeof parts>()
    for (const p of parts)
      byMatch.set(p.matchId, [...(byMatch.get(p.matchId) ?? []), p])
    const teamsOf = new Map<string, Set<string>>()
    for (const p of parts)
      teamsOf.set(
        p.playerId,
        (teamsOf.get(p.playerId) ?? new Set()).add(p.teamId),
      )
    const out = new Map<
      string,
      { together: number; against: number; sameTeams: Set<string> }
    >()
    for (const f of q.data) {
      const ids = new Set(
        f.members.map((m) => m.player?.id).filter(Boolean) as string[],
      )
      const res = { together: 0, against: 0, sameTeams: new Set<string>() }
      for (const [, ps] of byMatch) {
        const mine = ps.filter((p) => ids.has(p.playerId))
        if (mine.length < 2) continue
        if (new Set(mine.map((p) => p.teamId)).size === 1) res.together++
        else res.against++
      }
      const lists = [...ids].map((id) => teamsOf.get(id) ?? new Set<string>())
      for (const t of lists[0] ?? [])
        if (lists.length > 1 && lists.every((s) => s.has(t)))
          res.sameTeams.add(t)
      out.set(f.id, res)
    }
    return out
  }, [archive.data, q.data])
  const teamName = (id: string) => {
    const m = archive.data?.matches.find(
      (x) => x.home_team_id === id || x.away_team_id === id,
    )
    return (m?.home_team_id === id ? m?.home : m?.away)?.name_ar ?? '—'
  }
  return (
    <div className="flex flex-col gap-5">
      <div>
        <Back />
        <h1 className="text-xl font-bold text-ink">العائلات الكروية</h1>
        <p className="text-xs text-ink-soft">
          العلاقات العائلية موثقة من مصادر مؤكدة تضيفها الإدارة، ولا تُستنتج من
          تشابه الأسماء.
        </p>
      </div>
      {q.isLoading ? (
        <Spinner />
      ) : (q.data ?? []).length === 0 ? (
        <EmptyState
          title="لا عائلات موثقة بعد"
          hint="تُضاف من الإدارة ← الديربيات والعائلات."
        />
      ) : (
        <div className="flex flex-col gap-3">
          {[...q.data!]
            .sort((x, y) => y.members.length - x.members.length)
            .map((f) => {
              const l = links.get(f.id)
              const kinds = new Set(
                f.members.map((m) =>
                  m.player ? 'لاعب' : m.coach ? 'مدرب' : 'حكم',
                ),
              )
              return (
                <Card key={f.id} className="flex flex-col gap-3 !p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-bold text-ink">{f.name_ar}</h2>
                    <span className="text-xs text-ink-soft">
                      <span className="ltr-nums">{f.members.length}</span> أفراد
                      · {[...kinds].join(' و')}
                    </span>
                  </div>
                  {f.description && (
                    <p className="text-sm text-ink">{f.description}</p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {[...f.members]
                      .sort(
                        (x, y) => (x.generation ?? 99) - (y.generation ?? 99),
                      )
                      .map((m) => {
                        const p = m.player ?? m.coach ?? m.referee
                        const to = m.player
                          ? `/players/${p!.id}`
                          : m.coach
                            ? `/coaches/${p!.id}`
                            : `/referees/${p!.id}`
                        return (
                          <Link
                            key={m.id}
                            to={to}
                            className="flex items-center gap-2 rounded-xl border border-line px-3 py-1.5 text-sm hover:border-brand-400"
                          >
                            <Crest
                              value={p?.photo_url}
                              name={p?.name_ar}
                              size={24}
                            />
                            <span className="flex flex-col">
                              <span className="text-ink">{p?.name_ar}</span>
                              <span className="text-[10px] text-ink-soft">
                                {m.player ? 'لاعب' : m.coach ? 'مدرب' : 'حكم'}
                                {m.relation ? ` · ${m.relation}` : ''}
                              </span>
                            </span>
                          </Link>
                        )
                      })}
                  </div>
                  {l &&
                    (l.together > 0 ||
                      l.against > 0 ||
                      l.sameTeams.size > 0) && (
                      <p className="text-xs text-ink">
                        {l.together > 0 && (
                          <>
                            لعبوا معًا في{' '}
                            <span className="ltr-nums">{l.together}</span>{' '}
                            مباراة.{' '}
                          </>
                        )}
                        {l.against > 0 && (
                          <>
                            تواجهوا في{' '}
                            <span className="ltr-nums">{l.against}</span>{' '}
                            مباراة.{' '}
                          </>
                        )}
                        {l.sameTeams.size > 0 && (
                          <>
                            مثّلوا جميعًا:{' '}
                            {[...l.sameTeams].map(teamName).join('، ')}.
                          </>
                        )}
                      </p>
                    )}
                  {f.source && (
                    <p className="text-[11px] text-ink-soft">
                      المصدر: {f.source}
                    </p>
                  )}
                </Card>
              )
            })}
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// §21 Historical clubs and mergers
// ---------------------------------------------------------------------------
const STATUS: Record<string, string> = {
  active: 'نشط',
  merged: 'اندمج',
  dissolved: 'تم حله',
  inactive: 'متوقف عن المشاركة',
}
const KIND: Record<string, string> = {
  merger: 'اندماج',
  renamed: 'تغيير اسم',
  split: 'انفصال',
  revival: 'إعادة تأسيس',
  other: 'علاقة',
}

export function HistoricalClubsPage() {
  const archive = useArchive()
  const q = useQuery({
    queryKey: ['historical-clubs'],
    queryFn: async () => {
      const [teams, lineage, names] = await Promise.all([
        supabase
          .from('teams')
          .select(
            'id, name_ar, logo_url, founded_year, status, dissolved_year, revived_year',
          )
          .eq('team_type', 'club'),
        supabase
          .from('team_lineage')
          .select(
            'id, predecessor_id, successor_id, kind, year, combine_records, notes',
          ),
        supabase
          .from('team_name_history')
          .select(`team_id, name_ar, ${periodSelect('from', 'to')}`),
      ])
      return {
        teams: (teams.data ?? []) as any[],
        lineage: (lineage.error ? [] : (lineage.data ?? [])) as any[],
        names: (names.data ?? []) as any[],
      }
    },
  })
  // Divisions each club played in (from league tiers in documented matches).
  const tiers = useMemo(() => {
    const out = new Map<string, Set<number>>()
    for (const m of archive.data?.matches ?? []) {
      const t = m.cs?.competition?.tier
      if (!t || m.cs?.competition?.competition_type !== 'league') continue
      for (const id of [m.home_team_id, m.away_team_id])
        out.set(id, (out.get(id) ?? new Set()).add(t))
    }
    return out
  }, [archive.data])
  if (q.isLoading) return <Spinner />
  const d = q.data!
  const byId = new Map(d.teams.map((t) => [t.id, t]))
  const interesting = d.teams.filter(
    (t) =>
      (t.status && t.status !== 'active') ||
      t.revived_year ||
      d.lineage.some(
        (l) => l.predecessor_id === t.id || l.successor_id === t.id,
      ) ||
      d.names.some((n) => n.team_id === t.id) ||
      (tiers.get(t.id)?.size ?? 0) > 1,
  )
  return (
    <div className="flex flex-col gap-5">
      <div>
        <Back />
        <h1 className="text-xl font-bold text-ink">
          الأندية التاريخية والاندماجات
        </h1>
        <p className="text-xs text-ink-soft">
          الأندية التي تغيرت أسماؤها أو اندمجت أو توقفت أو حُلت أو عادت، أو لعبت
          في أكثر من درجة. لا تُدمج سجلات الأندية إلا بقرار موثق من الإدارة.
        </p>
      </div>
      {interesting.length === 0 ? (
        <EmptyState
          title="لا أندية تاريخية موثقة بعد"
          hint="تُضاف الحالة والأسماء السابقة والاندماجات من صفحة النادي في الإدارة."
        />
      ) : (
        <div className="flex flex-col gap-3">
          {interesting
            .sort((x, y) => x.name_ar.localeCompare(y.name_ar, 'ar'))
            .map((t) => {
              const pred = d.lineage.filter((l) => l.successor_id === t.id)
              const succ = d.lineage.filter((l) => l.predecessor_id === t.id)
              const names = d.names
                .filter((n) => n.team_id === t.id)
                .sort((x, y) =>
                  (x.from_date ?? String(x.from_year ?? '')).localeCompare(
                    y.from_date ?? String(y.from_year ?? ''),
                  ),
                )
              const tl = [...(tiers.get(t.id) ?? [])].sort()
              return (
                <Card key={t.id} className="flex flex-col gap-2 !p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Crest value={t.logo_url} name={t.name_ar} size={32} />
                    <Link
                      to={`/clubs/${t.id}`}
                      className="font-bold text-ink hover:text-brand-700"
                    >
                      {t.name_ar}
                    </Link>
                    {t.status && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] ${t.status === 'active' ? 'bg-emerald-50 text-emerald-700' : 'bg-ground text-ink-soft'}`}
                      >
                        {STATUS[t.status]}
                      </span>
                    )}
                    <span className="ltr-nums text-xs text-ink-soft">
                      {[
                        t.founded_year && `تأسس ${t.founded_year}`,
                        t.dissolved_year && `توقف ${t.dissolved_year}`,
                        t.revived_year && `عاد ${t.revived_year}`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </div>
                  {names.length > 0 && (
                    <p className="text-xs text-ink">
                      الأسماء السابقة:{' '}
                      {names.map((n, i) => (
                        <span key={i}>
                          {n.name_ar}{' '}
                          <span className="ltr-nums text-ink-soft">
                            ({n.from_date?.slice(0, 4) ?? n.from_year ?? '؟'}–
                            {n.to_date?.slice(0, 4) ?? n.to_year ?? '…'})
                          </span>
                          {i < names.length - 1 ? '، ' : ''}
                        </span>
                      ))}
                    </p>
                  )}
                  {[...pred, ...succ].map((l) => {
                    const other = byId.get(
                      l.predecessor_id === t.id
                        ? l.successor_id
                        : l.predecessor_id,
                    )
                    return (
                      <p key={l.id} className="text-xs text-ink">
                        {KIND[l.kind]}
                        {l.year ? ` (${l.year})` : ''}:{' '}
                        {l.predecessor_id === t.id
                          ? 'أصبح جزءًا من / سبق'
                          : 'نشأ من / خلف'}{' '}
                        <Link
                          to={`/clubs/${other?.id}`}
                          className="font-medium hover:text-brand-700"
                        >
                          {other?.name_ar ?? '—'}
                        </Link>
                        <span className="text-ink-soft">
                          {' '}
                          ·{' '}
                          {l.combine_records
                            ? 'السجلات مدمجة بقرار الإدارة'
                            : 'السجلات منفصلة'}
                        </span>
                        {l.notes ? (
                          <span className="text-ink-soft"> · {l.notes}</span>
                        ) : null}
                      </p>
                    )
                  })}
                  {tl.length > 1 && (
                    <p className="text-xs text-ink-soft">
                      لعب في الدرجات:{' '}
                      <span className="ltr-nums">{tl.join('، ')}</span>
                    </p>
                  )}
                </Card>
              )
            })}
        </div>
      )}
      <p className="text-[11px] text-ink-soft">
        الدرجات من مستوى الدوري المسجل في صفحة البطولة.
      </p>
    </div>
  )
}
