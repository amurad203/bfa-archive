import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { Card, Spinner } from '@/components/ui'
import { StoredImage } from '@/components/StoredImage'
import { Score } from '@/components/Score'
import { Crest } from '@/components/Crest'
import { EditLinkSolid } from '@/components/EditLink'
import { officialRoleLabel } from '@/lib/labels'

const statusLabels: Record<string, string> = {
  played: 'أُقيمت',
  scheduled: 'مجدولة',
  postponed: 'مؤجلة',
  cancelled: 'ملغاة',
  abandoned: 'متوقفة',
  walkover: 'فوز إداري',
}

const missedOutcomeLabel: Record<string, string> = {
  saved: 'تصدّى لها الحارس',
  off_target: 'خارج المرمى',
  woodwork: 'القائم/العارضة',
}

const officialOrder = [
  'referee',
  'assistant_1',
  'assistant_2',
  'fourth',
  'var',
  'avar',
]

const weekday = new Intl.DateTimeFormat('ar', { weekday: 'long' })

type Side = 'home' | 'away'

interface TimelineEvent {
  key: string
  minute: number | null
  stoppage: number | null
  side: Side
  kind:
    | 'goal'
    | 'own_goal'
    | 'pen_goal'
    | 'yellow'
    | 'yellow2'
    | 'red'
    | 'sub'
    | 'missed_pen'
  player?: { id?: string; name_ar?: string } | null
  other?: { id?: string; name_ar?: string } | null // sub: player off
  note?: string
}

export function MatchDetail() {
  const { id } = useParams()

  const { data, isLoading, error } = useQuery({
    queryKey: ['public-match', id],
    queryFn: async () => {
      const { data: m, error } = await supabase
        .from('matches')
        .select(
          `id, match_date, kickoff_time, stage, status, home_score, away_score,
           home_score_ht, away_score_ht, home_pens, away_pens, decided_by,
           attendance, referee_name, is_neutral_venue, notes, photo_url,
           verification_status,
           home:home_team_id(id, name_ar, logo_url), away:away_team_id(id, name_ar, logo_url),
           home_coach:home_coach_id(id, name_ar), away_coach:away_coach_id(id, name_ar),
           stadium:stadium_id(id, name_ar, city, country:country_code(name_ar)),
           cs:competition_season_id(id, season:season_id(label), competition:competition_id(name_ar, logo_url))`,
        )
        .eq('id', id!)
        .single()
      if (error) throw error

      const [goals, apps, subs, links, officials, kicks, missed] =
        await Promise.all([
          supabase
            .from('goals')
            .select(
              'id, team_id, minute, stoppage_minute, is_own_goal, is_penalty, scorer:scorer_player_id(id, name_ar, photo_url)',
            )
            .eq('match_id', id!)
            .is('deleted_at', null)
            .order('minute', { nullsFirst: false }),
          supabase
            .from('appearances')
            .select(
              `id, team_id, player_id, is_starter, is_captain, shirt_number, position,
               yellow_card_minute, second_yellow_minute, red_card_minute,
               player:player_id(id, name_ar, photo_url)`,
            )
            .eq('match_id', id!)
            .is('deleted_at', null),
          supabase
            .from('substitutions')
            .select(
              'id, team_id, minute, stoppage_minute, out:player_out_id(id, name_ar, photo_url), inp:player_in_id(id, name_ar, photo_url)',
            )
            .eq('match_id', id!)
            .is('deleted_at', null),
          supabase
            .from('source_links')
            .select(
              'id, snippet, page_or_timestamp, source:source_id(title, source_type)',
            )
            .eq('entity_type', 'match')
            .eq('entity_id', id!),
          supabase
            .from('match_officials')
            .select(
              'id, role, referee:referee_id(id, name_ar, country:nationality_country_code(name_ar, flag_emoji))',
            )
            .eq('match_id', id!),
          supabase
            .from('shootout_kicks')
            .select(
              'id, team_id, kick_order, scored, player:player_id(id, name_ar)',
            )
            .eq('match_id', id!)
            .order('kick_order'),
          supabase
            .from('missed_penalties')
            .select(
              'id, team_id, minute, stoppage_minute, outcome, player:player_id(id, name_ar)',
            )
            .eq('match_id', id!),
        ])
      return {
        m: m as Record<string, unknown>,
        goals: (goals.data ?? []) as any[],
        apps: (apps.data ?? []) as any[],
        subs: (subs.data ?? []) as any[],
        links: (links.data ?? []) as any[],
        officials: (officials.data ?? []) as any[],
        kicks: (kicks.data ?? []) as any[],
        missed: (missed.data ?? []) as any[],
      }
    },
  })

  if (isLoading) return <Spinner />
  if (error || !data)
    return (
      <p className="p-8 text-center text-zinc-500">تعذّر تحميل المباراة.</p>
    )

  const m = data.m as any
  const homeId = m.home?.id
  const sideOf = (teamId: string): Side => (teamId === homeId ? 'home' : 'away')
  const played = m.status === 'played'
  const hasHt = m.home_score_ht != null && m.away_score_ht != null
  const hasPens = m.home_pens != null && m.away_pens != null
  const afterEt = m.decided_by === 'extra_time' || m.decided_by === 'penalties'

  // Sub minute per player, for the in/out arrows in the lineups.
  const subIn = new Map<string, number | null>()
  const subOut = new Map<string, number | null>()
  for (const s of data.subs) {
    if (s.inp?.id) subIn.set(s.inp.id, s.minute)
    if (s.out?.id) subOut.set(s.out.id, s.minute)
  }

  const events = buildTimeline(data, sideOf)
  const officials = [...data.officials].sort(
    (a, b) => officialOrder.indexOf(a.role) - officialOrder.indexOf(b.role),
  )

  return (
    <div className="flex flex-col gap-5">
      {/* Scoreboard */}
      <Card className="relative">
        <div className="absolute end-3 top-3">
          <EditLinkSolid to={`/admin/matches/${m.id}/edit`} label="تعديل" />
        </div>
        {m.cs?.competition && (
          <Link
            to={`/competition-seasons/${m.cs.id}`}
            className="mb-2 flex items-center justify-center gap-2 text-center text-xs text-zinc-500 hover:text-brand-700"
          >
            <Crest
              value={m.cs.competition.logo_url}
              name={m.cs.competition.name_ar}
              size={16}
            />
            <span>
              {m.cs.competition.name_ar}
              {m.cs.season ? ` · ${m.cs.season.label}` : ''}
              {m.stage ? ` · ${m.stage}` : ''}
            </span>
          </Link>
        )}
        <div className="flex items-center justify-around gap-4">
          <TeamName
            id={m.home?.id}
            name={m.home?.name_ar}
            logo={m.home?.logo_url}
            coach={m.home_coach}
          />
          <div className="text-center">
            {played ? (
              <Score
                home={m.home_score}
                away={m.away_score}
                className="text-4xl font-extrabold text-brand-700"
              />
            ) : (
              <p className="text-sm text-zinc-400">
                {statusLabels[m.status] ?? m.status}
              </p>
            )}
            {played && hasHt && (
              <p className="mt-1 text-xs text-ink-soft">
                الشوط الأول{' '}
                <Score home={m.home_score_ht} away={m.away_score_ht} />
              </p>
            )}
            {played && afterEt && (
              <p className="mt-0.5 text-[11px] text-ink-soft">
                بعد الوقت الإضافي
              </p>
            )}
            {hasPens && (
              <p className="mt-1 rounded-full bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700">
                ركلات الترجيح <Score home={m.home_pens} away={m.away_pens} />
              </p>
            )}
          </div>
          <TeamName
            id={m.away?.id}
            name={m.away?.name_ar}
            logo={m.away?.logo_url}
            coach={m.away_coach}
          />
        </div>

        {/* Info strip */}
        <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-t border-line pt-3 text-xs text-ink-soft">
          <span>
            {m.match_date &&
              weekday.format(new Date(`${m.match_date}T12:00:00`))}{' '}
            <span className="ltr-nums">{m.match_date}</span>
            {m.kickoff_time && (
              <span className="ltr-nums"> · {m.kickoff_time.slice(0, 5)}</span>
            )}
          </span>
          {m.stadium && (
            <Link
              to={`/stadiums/${m.stadium.id}`}
              className="hover:text-brand-700"
            >
              🏟 {m.stadium.name_ar}
              {m.stadium.city ? ` — ${m.stadium.city}` : ''}
              {m.stadium.country ? ` — ${m.stadium.country.name_ar}` : ''}
            </Link>
          )}
          {m.attendance != null && (
            <span>
              👥 الحضور:{' '}
              <span className="ltr-nums font-medium text-ink">
                {m.attendance.toLocaleString('en')}
              </span>
            </span>
          )}
          {m.is_neutral_venue && <span>ملعب محايد</span>}
        </div>

        {m.verification_status && m.verification_status !== 'verified' && (
          <p className="mt-2 text-center">
            <span
              className={`rounded-full px-2 py-0.5 text-xs ${
                m.verification_status === 'conflicting'
                  ? 'bg-orange-100 text-orange-700'
                  : 'bg-amber-100 text-amber-700'
              }`}
            >
              {m.verification_status === 'conflicting'
                ? 'تعارض بين المصادر'
                : 'قيد المراجعة'}
            </span>
          </p>
        )}
      </Card>

      {/* Photo */}
      {m.photo_url && (
        <StoredImage
          value={m.photo_url}
          alt="صورة المباراة"
          className="w-full rounded-2xl border border-zinc-200 object-cover"
        />
      )}

      {/* Goals — one column per team so the space is used */}
      {data.goals.length > 0 && (
        <Card>
          <h2 className="mb-3 font-bold text-zinc-700">الأهداف</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <GoalColumn
              team={m.home?.name_ar}
              goals={data.goals.filter((g) => g.team_id === homeId)}
              side="home"
            />
            <GoalColumn
              team={m.away?.name_ar}
              goals={data.goals.filter((g) => g.team_id !== homeId)}
              side="away"
            />
          </div>
        </Card>
      )}

      {/* Shootout */}
      {data.kicks.length > 0 && (
        <Card>
          <h2 className="mb-3 font-bold text-zinc-700">ركلات الترجيح</h2>
          <div className="grid grid-cols-2 gap-4">
            {(['home', 'away'] as Side[]).map((side) => (
              <ShootoutColumn
                key={side}
                team={side === 'home' ? m.home?.name_ar : m.away?.name_ar}
                kicks={data.kicks.filter((k) => sideOf(k.team_id) === side)}
              />
            ))}
          </div>
        </Card>
      )}

      {/* Lineups */}
      {data.apps.length > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <LineupCard
            title={m.home?.name_ar}
            apps={data.apps.filter((a) => a.team_id === homeId)}
            subIn={subIn}
            subOut={subOut}
          />
          <LineupCard
            title={m.away?.name_ar}
            apps={data.apps.filter((a) => a.team_id !== homeId)}
            subIn={subIn}
            subOut={subOut}
          />
        </div>
      )}

      {/* Timeline: cards, subs, missed penalties (and goals, in order) */}
      {events.some((e) => !e.kind.includes('goal')) && (
        <Card>
          <h2 className="mb-3 font-bold text-zinc-700">مجريات المباراة</h2>
          <div className="mb-2 grid grid-cols-[1fr_auto_1fr] gap-3 text-[11px] font-bold text-ink-soft">
            <span className="truncate text-start">{m.home?.name_ar}</span>
            <span className="w-12" />
            <span className="truncate text-end">{m.away?.name_ar}</span>
          </div>
          <ol className="relative flex flex-col gap-1.5">
            <span
              aria-hidden
              className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-line"
            />
            {events.map((e) => (
              <TimelineRow key={e.key} e={e} />
            ))}
          </ol>
        </Card>
      )}

      {/* Officials */}
      {(officials.length > 0 || m.referee_name) && (
        <Card>
          <h2 className="mb-3 font-bold text-zinc-700">طاقم التحكيم</h2>
          {officials.length > 0 ? (
            <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
              {officials.map((o) => (
                <div
                  key={o.id}
                  className="flex items-center justify-between gap-3 rounded-lg bg-ground px-3 py-2"
                >
                  <dt className="text-xs text-ink-soft">
                    {officialRoleLabel[o.role] ?? o.role}
                  </dt>
                  <dd className="min-w-0 truncate font-medium text-ink">
                    <Link
                      to={`/referees/${o.referee?.id}`}
                      className="hover:text-brand-700"
                    >
                      {o.referee?.name_ar ?? '—'}
                    </Link>
                    {o.referee?.country && (
                      <span className="ms-1 text-xs text-ink-soft">
                        {o.referee.country.flag_emoji ??
                          `(${o.referee.country.name_ar})`}
                      </span>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-sm text-ink">
              <span className="text-xs text-ink-soft">حكم الساحة: </span>
              {m.referee_name}
            </p>
          )}
        </Card>
      )}

      {/* Sources */}
      {data.links.length > 0 && (
        <Card>
          <h2 className="mb-2 font-bold text-zinc-700">المصادر</h2>
          <ul className="flex flex-col gap-2 text-sm">
            {data.links.map((l) => (
              <li key={l.id}>
                <span className="font-medium text-zinc-800">
                  {l.source?.title ?? '—'}
                </span>
                {l.snippet && (
                  <p className="text-xs text-zinc-500">«{l.snippet}»</p>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {m.notes && (
        <Card>
          <h2 className="mb-2 font-bold text-zinc-700">ملاحظات</h2>
          <p className="text-sm text-zinc-600">{m.notes}</p>
        </Card>
      )}
    </div>
  )
}

function buildTimeline(
  data: { goals: any[]; apps: any[]; subs: any[]; missed: any[] },
  sideOf: (teamId: string) => Side,
): TimelineEvent[] {
  const ev: TimelineEvent[] = []
  for (const g of data.goals)
    ev.push({
      key: `g-${g.id}`,
      minute: g.minute,
      stoppage: g.stoppage_minute,
      side: sideOf(g.team_id),
      kind: g.is_own_goal ? 'own_goal' : g.is_penalty ? 'pen_goal' : 'goal',
      player: g.scorer,
    })
  for (const a of data.apps) {
    const side = sideOf(a.team_id)
    if (a.yellow_card_minute != null)
      ev.push({
        key: `y-${a.id}`,
        minute: a.yellow_card_minute,
        stoppage: null,
        side,
        kind: 'yellow',
        player: a.player,
      })
    if (a.second_yellow_minute != null)
      ev.push({
        key: `y2-${a.id}`,
        minute: a.second_yellow_minute,
        stoppage: null,
        side,
        kind: 'yellow2',
        player: a.player,
      })
    if (
      a.red_card_minute != null &&
      a.red_card_minute !== a.second_yellow_minute
    )
      ev.push({
        key: `r-${a.id}`,
        minute: a.red_card_minute,
        stoppage: null,
        side,
        kind: 'red',
        player: a.player,
      })
  }
  for (const s of data.subs)
    ev.push({
      key: `s-${s.id}`,
      minute: s.minute,
      stoppage: s.stoppage_minute,
      side: sideOf(s.team_id),
      kind: 'sub',
      player: s.inp,
      other: s.out,
    })
  for (const p of data.missed)
    ev.push({
      key: `p-${p.id}`,
      minute: p.minute,
      stoppage: p.stoppage_minute,
      side: sideOf(p.team_id),
      kind: 'missed_pen',
      player: p.player,
      note: p.outcome ? missedOutcomeLabel[p.outcome] : undefined,
    })
  // Unknown minutes sink to the end.
  return ev.sort(
    (a, b) =>
      (a.minute ?? 999) - (b.minute ?? 999) ||
      (a.stoppage ?? 0) - (b.stoppage ?? 0),
  )
}

function minuteText(minute: number | null, stoppage?: number | null) {
  if (minute == null) return '—'
  return stoppage ? `${minute}+${stoppage}'` : `${minute}'`
}

function EventIcon({ kind }: { kind: TimelineEvent['kind'] }) {
  if (kind === 'yellow')
    return <span className="inline-block h-4 w-3 rounded-[2px] bg-amber-400" />
  if (kind === 'red')
    return <span className="inline-block h-4 w-3 rounded-[2px] bg-red-500" />
  if (kind === 'yellow2')
    return (
      <span className="relative inline-block h-4 w-4">
        <span className="absolute start-0 top-0 h-4 w-3 rounded-[2px] bg-amber-400" />
        <span className="absolute end-0 bottom-0 h-3 w-2.5 rounded-[2px] bg-red-500" />
      </span>
    )
  if (kind === 'sub') return <span className="text-sm text-emerald-600">⇄</span>
  if (kind === 'missed_pen')
    return <span className="text-sm text-red-500">✕</span>
  return <span className="text-sm">⚽</span>
}

function PlayerLink({ p }: { p?: { id?: string; name_ar?: string } | null }) {
  if (!p?.name_ar) return <span className="text-ink-soft">غير معروف</span>
  return p.id ? (
    <Link to={`/players/${p.id}`} className="hover:text-brand-700">
      {p.name_ar}
    </Link>
  ) : (
    <span>{p.name_ar}</span>
  )
}

function TimelineRow({ e }: { e: TimelineEvent }) {
  const label: Record<TimelineEvent['kind'], string> = {
    goal: 'هدف',
    pen_goal: 'هدف من ضربة جزاء',
    own_goal: 'هدف عكسي',
    yellow: 'إنذار',
    yellow2: 'إنذار ثانٍ وطرد',
    red: 'طرد',
    sub: 'تبديل',
    missed_pen: 'ضربة جزاء مهدرة',
  }
  const body = (
    <div
      className={`flex min-w-0 items-center gap-2 text-sm ${
        e.side === 'away' ? 'flex-row-reverse text-end' : ''
      }`}
      title={label[e.kind]}
    >
      <EventIcon kind={e.kind} />
      <div className="min-w-0">
        <p className="truncate font-medium text-ink">
          <PlayerLink p={e.player} />
          {e.kind === 'pen_goal' && (
            <span className="ms-1 text-[10px] text-ink-soft">(جزاء)</span>
          )}
          {e.kind === 'own_goal' && (
            <span className="ms-1 text-[10px] text-red-500">(عكسي)</span>
          )}
        </p>
        {e.kind === 'sub' && e.other && (
          <p className="truncate text-xs text-ink-soft">
            بدلًا من <PlayerLink p={e.other} />
          </p>
        )}
        {e.kind === 'missed_pen' && (
          <p className="truncate text-xs text-ink-soft">
            أهدر ضربة جزاء{e.note ? ` — ${e.note}` : ''}
          </p>
        )}
      </div>
    </div>
  )
  return (
    <li className="relative grid grid-cols-[1fr_auto_1fr] items-center gap-3">
      <div>{e.side === 'home' && body}</div>
      <span className="ltr-nums z-10 w-12 rounded-full border border-line bg-white py-0.5 text-center text-[11px] font-bold text-brand-700">
        {minuteText(e.minute, e.stoppage)}
      </span>
      <div>{e.side === 'away' && body}</div>
    </li>
  )
}

function ShootoutColumn({ team, kicks }: { team?: string; kicks: any[] }) {
  return (
    <div className="rounded-xl border border-line bg-ground/40 p-3">
      <p className="mb-2 text-xs font-bold text-brand-700">{team ?? '—'}</p>
      <ol className="flex flex-col gap-1 text-sm">
        {kicks.map((k) => (
          <li key={k.id} className="flex items-center gap-2">
            <span className="ltr-nums w-5 text-xs text-ink-soft">
              {k.kick_order}
            </span>
            <span
              className={`flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white ${
                k.scored ? 'bg-emerald-600' : 'bg-red-500'
              }`}
              aria-label={k.scored ? 'سجّل' : 'أهدر'}
            >
              {k.scored ? '✓' : '✕'}
            </span>
            <span className="min-w-0 truncate text-ink">
              <PlayerLink p={k.player} />
            </span>
          </li>
        ))}
      </ol>
    </div>
  )
}

function GoalColumn({
  team,
  goals,
  side,
}: {
  team?: string
  goals: any[]
  side: 'home' | 'away'
}) {
  return (
    <div
      className={`rounded-xl border border-line bg-ground/40 p-3 ${
        side === 'home' ? 'text-start' : 'text-end'
      }`}
    >
      <p className="mb-2 text-xs font-bold text-brand-700">{team ?? '—'}</p>
      {goals.length === 0 ? (
        <p className="text-xs text-ink-soft">لا أهداف.</p>
      ) : (
        <ul className="flex flex-col gap-1 text-sm">
          {goals.map((g) => (
            <li key={g.id} className="flex items-center gap-2">
              <span className="ltr-nums shrink-0 rounded-md bg-white px-1.5 py-0.5 text-xs font-bold text-brand-700">
                {minuteText(g.minute, g.stoppage_minute)}
              </span>
              <Crest
                value={g.scorer?.photo_url}
                name={g.scorer?.name_ar ?? '?'}
                size={20}
              />
              <span className="min-w-0 flex-1 truncate text-ink">
                <PlayerLink p={g.scorer} />
                {g.is_penalty && (
                  <span className="ms-1 text-[10px] text-ink-soft">(جزاء)</span>
                )}
                {g.is_own_goal && (
                  <span className="ms-1 text-[10px] text-red-500">(عكسي)</span>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function TeamName({
  id,
  name,
  logo,
  coach,
}: {
  id?: string
  name?: string
  logo?: string | null
  coach?: { id: string; name_ar: string } | null
}) {
  if (!name) return <span className="flex-1 text-center text-zinc-400">—</span>
  return (
    <div className="flex flex-1 flex-col items-center gap-2 text-center">
      <Link
        to={id ? `/clubs/${id}` : '#'}
        className="flex flex-col items-center gap-2 text-lg font-bold text-zinc-800 hover:text-brand-700"
      >
        <Crest value={logo} name={name} size={56} />
        <span>{name}</span>
      </Link>
      {coach && (
        <Link
          to={`/coaches/${coach.id}`}
          className="text-[11px] text-ink-soft hover:text-brand-700"
        >
          المدرب: {coach.name_ar}
        </Link>
      )}
    </div>
  )
}

function LineupCard({
  title,
  apps,
  subIn,
  subOut,
}: {
  title?: string
  apps: any[]
  subIn: Map<string, number | null>
  subOut: Map<string, number | null>
}) {
  const starters = apps.filter((a) => a.is_starter)
  const subs = apps.filter((a) => !a.is_starter)
  return (
    <Card>
      <h3 className="mb-2 font-bold text-zinc-700">{title}</h3>
      <ul className="flex flex-col gap-1 text-sm">
        {starters.map((a) => (
          <LineupRow key={a.id} a={a} subIn={subIn} subOut={subOut} />
        ))}
      </ul>
      {subs.length > 0 && (
        <>
          <p className="mt-3 mb-1 text-xs font-medium text-zinc-400">البدلاء</p>
          <ul className="flex flex-col gap-1 text-sm text-zinc-600">
            {subs.map((a) => (
              <LineupRow key={a.id} a={a} subIn={subIn} subOut={subOut} />
            ))}
          </ul>
        </>
      )}
    </Card>
  )
}

function LineupRow({
  a,
  subIn,
  subOut,
}: {
  a: any
  subIn: Map<string, number | null>
  subOut: Map<string, number | null>
}) {
  const inMin = subIn.get(a.player_id)
  const outMin = subOut.get(a.player_id)
  const directRed =
    a.red_card_minute != null && a.red_card_minute !== a.second_yellow_minute
  return (
    <li className="flex items-center gap-2">
      <span className="ltr-nums w-6 shrink-0 text-xs text-zinc-400">
        {a.shirt_number ?? ''}
      </span>
      <Crest value={a.player?.photo_url} name={a.player?.name_ar} size={22} />
      <span className="flex min-w-0 flex-1 items-center gap-1.5">
        <Link
          to={`/players/${a.player_id}`}
          className={`truncate hover:text-brand-700 ${
            a.is_starter ? 'text-zinc-800' : ''
          }`}
        >
          {a.player?.name_ar ?? '—'}
        </Link>
        {a.is_captain && (
          <span
            title="قائد الفريق"
            className="flex size-4 shrink-0 items-center justify-center rounded-full bg-brand-600 text-[9px] font-extrabold text-white"
          >
            C
          </span>
        )}
        {a.position && (
          <span className="hidden shrink-0 text-xs text-zinc-400 sm:inline">
            {a.position}
          </span>
        )}
      </span>
      <span className="flex shrink-0 items-center gap-1.5 text-[11px]">
        {a.yellow_card_minute != null && (
          <span className="flex items-center gap-0.5" title="إنذار">
            <span className="inline-block h-3.5 w-2.5 rounded-[2px] bg-amber-400" />
            <span className="ltr-nums text-ink-soft">
              {a.yellow_card_minute}'
            </span>
          </span>
        )}
        {a.second_yellow_minute != null && (
          <span className="flex items-center gap-0.5" title="إنذار ثانٍ وطرد">
            <EventIcon kind="yellow2" />
            <span className="ltr-nums text-ink-soft">
              {a.second_yellow_minute}'
            </span>
          </span>
        )}
        {directRed && (
          <span className="flex items-center gap-0.5" title="طرد">
            <span className="inline-block h-3.5 w-2.5 rounded-[2px] bg-red-500" />
            <span className="ltr-nums text-ink-soft">{a.red_card_minute}'</span>
          </span>
        )}
        {inMin !== undefined && (
          <span className="ltr-nums text-emerald-600" title="دخل">
            ▲{inMin != null ? `${inMin}'` : ''}
          </span>
        )}
        {outMin !== undefined && (
          <span className="ltr-nums text-red-500" title="خرج">
            ▼{outMin != null ? `${outMin}'` : ''}
          </span>
        )}
      </span>
    </li>
  )
}
