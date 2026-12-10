import {
  INCIDENT_KINDS,
  incidentMinute,
  useMatchIncidents,
} from '@/lib/incidents'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { Card, Spinner } from '@/components/ui'
import { StoredImage } from '@/components/StoredImage'
import { Score } from '@/components/Score'
import { Crest } from '@/components/Crest'
import { EditLinkSolid } from '@/components/EditLink'
import { officialRoleLabel } from '@/lib/labels'
import { VERIFICATION, useClaims, useEventSources } from '@/lib/sourcing'
import { EntityMedia } from './MediaArchive'
import { CARD_SELECT, type CardRecord } from '@/lib/cards'
import { DECISION_METHODS, LINEUP_STATUS_OPTIONS } from '@/lib/matchEvents'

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
  decisive?: 'golden' | 'silver' | null
  /** person link base for cards to coaches */
  linkBase?: string
  /** shown when no name is recorded */
  unknownLabel?: string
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
           decision_method, ended_minute, home_score_90, away_score_90,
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

      const [
        goals,
        apps,
        subs,
        links,
        officials,
        kicks,
        missed,
        cards,
        totals,
        status,
      ] = await Promise.all([
        supabase
          .from('goals')
          .select(
            'id, team_id, minute, stoppage_minute, is_own_goal, is_penalty, decisive, scorer:scorer_player_id(id, name_ar, photo_url)',
          )
          .eq('match_id', id!)
          .is('deleted_at', null)
          .order('minute', { nullsFirst: false }),
        supabase
          .from('appearances')
          .select(
            `id, team_id, player_id, is_starter, is_captain, participation,
               shirt_number, position, player:player_id(id, name_ar, photo_url)`,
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
        supabase.from('match_cards').select(CARD_SELECT).eq('match_id', id!),
        supabase
          .from('match_card_totals')
          .select('team_id, yellows, reds')
          .eq('match_id', id!),
        supabase
          .from('match_data_status')
          .select('team_id, data_type, status')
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
        cards: (cards.data ?? []) as unknown as CardRecord[],
        totals: (totals.data ?? []) as any[],
        status: (status.data ?? []) as any[],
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
  const decision = DECISION_METHODS.find((d) => d.value === m.decision_method)
  const has90 = m.home_score_90 != null && m.away_score_90 != null
  const lineupStatus = (side: Side) =>
    data.status.find(
      (x) => x.data_type === 'lineup' && sideOf(x.team_id) === side,
    )?.status as string | undefined
  // Cards per player for the lineup markers.
  const cardsByPlayer = new Map<string, CardRecord[]>()
  for (const c of data.cards)
    if (c.player_id)
      cardsByPlayer.set(c.player_id, [
        ...(cardsByPlayer.get(c.player_id) ?? []),
        c,
      ])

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
            {played && has90 && (
              <p className="mt-0.5 text-[11px] text-ink-soft">
                الوقت الأصلي{' '}
                <Score home={m.home_score_90} away={m.away_score_90} />
              </p>
            )}
            {played && (decision || afterEt) && (
              <p
                className={`mt-0.5 text-[11px] ${
                  m.decision_method === 'golden_goal'
                    ? 'font-bold text-amber-700'
                    : m.decision_method === 'silver_goal'
                      ? 'font-bold text-zinc-600'
                      : 'text-ink-soft'
                }`}
              >
                {decision ? `حُسمت: ${decision.label}` : 'بعد الوقت الإضافي'}
                {m.ended_minute ? (
                  <span className="ltr-nums"> · انتهت د {m.ended_minute}</span>
                ) : null}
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

      {/* Lineups — shown with their completeness; events never depend on them */}
      {data.apps.length > 0 ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <LineupCard
            title={m.home?.name_ar}
            apps={data.apps.filter((a) => a.team_id === homeId)}
            subIn={subIn}
            subOut={subOut}
            cardsByPlayer={cardsByPlayer}
            status={lineupStatus('home')}
          />
          <LineupCard
            title={m.away?.name_ar}
            apps={data.apps.filter((a) => a.team_id !== homeId)}
            subIn={subIn}
            subOut={subOut}
            cardsByPlayer={cardsByPlayer}
            status={lineupStatus('away')}
          />
        </div>
      ) : (
        played && (
          <p className="rounded-xl border border-dashed border-line bg-white px-4 py-3 text-center text-sm text-ink-soft">
            تشكيلة هذه المباراة غير متوفرة في الأرشيف حاليًا
            {events.length > 0
              ? '، بينما تم توثيق أحداث المباراة المتاحة من المصادر التاريخية.'
              : '.'}
          </p>
        )
      )}

      {/* Timeline: cards, subs, missed penalties (and goals, in order) */}
      {(events.some((e) => !e.kind.includes('goal')) ||
        data.totals.length > 0) && (
        <Card>
          <h2 className="mb-3 font-bold text-zinc-700">مجريات المباراة</h2>
          {data.totals.length > 0 && (
            <p className="mb-3 text-xs text-ink-soft">
              إجمالي موثّق دون أسماء:{' '}
              {data.totals.map((t) => (
                <span key={t.team_id} className="me-3">
                  {sideOf(t.team_id) === 'home'
                    ? m.home?.name_ar
                    : m.away?.name_ar}
                  {t.yellows != null && (
                    <>
                      {' '}
                      · <span className="ltr-nums">{t.yellows}</span> إنذار
                    </>
                  )}
                  {t.reds != null && (
                    <>
                      {' '}
                      · <span className="ltr-nums">{t.reds}</span> طرد
                    </>
                  )}
                </span>
              ))}
            </p>
          )}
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

      <MatchSourcing
        eventIds={[
          ...data.goals.map((g: any) => g.id),
          ...data.cards.map((c: any) => c.id),
          ...data.subs.map((x: any) => x.id),
        ]}
        labels={
          new Map<string, string>([
            ...data.goals.map((g: any): [string, string] => [
              g.id,
              `هدف ${g.scorer?.name_ar ?? 'غير معروف'}${g.minute != null ? ` ${g.minute}'` : ''}`,
            ]),
            ...data.cards.map((c: any): [string, string] => [
              c.id,
              `بطاقة ${(c.player ?? c.coach)?.name_ar ?? 'غير معروف'}${c.minute != null ? ` ${c.minute}'` : ''}`,
            ]),
            ...data.subs.map((x: any): [string, string] => [
              x.id,
              `تبديل${x.minute != null ? ` ${x.minute}'` : ''}`,
            ]),
          ])
        }
        matchId={m.id}
      />
      <MatchIncidents matchId={m.id} />
      <EntityMedia type="match" id={m.id} />

      <H2HSummary
        matchId={m.id}
        date={m.match_date}
        home={{ id: m.home?.id, name: m.home?.name_ar ?? '—' }}
        away={{ id: m.away?.id, name: m.away?.name_ar ?? '—' }}
      />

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
  data: { goals: any[]; cards: CardRecord[]; subs: any[]; missed: any[] },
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
      decisive: g.decisive,
    })
  for (const c of data.cards) {
    const coach =
      c.coach_id != null ||
      c.person_role === 'coach' ||
      c.person_role === 'staff'
    ev.push({
      key: `c-${c.id}`,
      minute: c.minute,
      stoppage: c.stoppage_minute,
      side: c.team_id ? sideOf(c.team_id) : 'home',
      kind:
        c.card_type === 'yellow'
          ? 'yellow'
          : c.card_type === 'second_yellow'
            ? 'yellow2'
            : 'red',
      player: coach ? c.coach : c.player,
      linkBase: coach ? '/coaches' : '/players',
      // Coach cards read "المدرب" when no name is recorded; an unknown
      // player's card already says so in its label, so no extra note.
      note: coach
        ? c.coach
          ? c.person_role === 'staff'
            ? 'عضو الجهاز الفني'
            : 'المدرب'
          : undefined
        : c.player_id && c.person_role === 'bench'
          ? 'من دكة الاحتياط'
          : undefined,
      unknownLabel: coach
        ? c.person_role === 'staff'
          ? 'عضو الجهاز الفني'
          : 'المدرب'
        : 'لاعب غير معروف',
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

function PlayerLink({
  p,
  base = '/players',
  unknown = 'غير معروف',
}: {
  p?: { id?: string; name_ar?: string } | null
  base?: string
  unknown?: string
}) {
  if (!p?.name_ar) return <span className="text-ink-soft">{unknown}</span>
  return p.id ? (
    <Link to={`${base}/${p.id}`} className="hover:text-brand-700">
      {p.name_ar}
    </Link>
  ) : (
    <span>{p.name_ar}</span>
  )
}

/** Gold / silver badge for a decisive goal (brief §34.6). */
function DecisiveBadge({ kind }: { kind?: 'golden' | 'silver' | null }) {
  if (!kind) return null
  return (
    <span
      className={`ms-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
        kind === 'golden'
          ? 'bg-amber-100 text-amber-800 ring-1 ring-amber-300'
          : 'bg-zinc-100 text-zinc-700 ring-1 ring-zinc-300'
      }`}
    >
      {kind === 'golden' ? 'هدف ذهبي' : 'هدف فضي'}
    </span>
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
          <PlayerLink
            p={e.player}
            base={e.linkBase}
            unknown={e.unknownLabel ?? 'غير معروف'}
          />
          <DecisiveBadge kind={e.decisive} />
          {e.note && !['sub', 'missed_pen'].includes(e.kind) && (
            <span className="ms-1 text-[10px] text-ink-soft">({e.note})</span>
          )}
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
                <DecisiveBadge kind={g.decisive} />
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
  cardsByPlayer,
  status,
}: {
  title?: string
  apps: any[]
  subIn: Map<string, number | null>
  subOut: Map<string, number | null>
  cardsByPlayer: Map<string, CardRecord[]>
  status?: string
}) {
  const statusLabel = LINEUP_STATUS_OPTIONS.find(
    (o) => o.value === status,
  )?.label
  const incomplete = status && status !== 'complete'
  const starters = apps.filter((a) => a.is_starter)
  const subs = apps.filter((a) => !a.is_starter)
  return (
    <Card>
      <h3 className="mb-2 flex flex-wrap items-center gap-2 font-bold text-zinc-700">
        {title}
        {incomplete && (
          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800">
            {statusLabel ?? 'تشكيلة غير مكتملة'}
          </span>
        )}
      </h3>
      {apps.length === 0 && (
        <p className="text-xs text-ink-soft">غير متوفرة لهذا الفريق.</p>
      )}
      <ul className="flex flex-col gap-1 text-sm">
        {starters.map((a) => (
          <LineupRow
            key={a.id}
            a={a}
            subIn={subIn}
            subOut={subOut}
            cards={cardsByPlayer.get(a.player_id) ?? []}
          />
        ))}
      </ul>
      {subs.length > 0 && (
        <>
          <p className="mt-3 mb-1 text-xs font-medium text-zinc-400">البدلاء</p>
          <ul className="flex flex-col gap-1 text-sm text-zinc-600">
            {subs.map((a) => (
              <LineupRow
                key={a.id}
                a={a}
                subIn={subIn}
                subOut={subOut}
                cards={cardsByPlayer.get(a.player_id) ?? []}
              />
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
  cards,
}: {
  a: any
  subIn: Map<string, number | null>
  subOut: Map<string, number | null>
  cards: CardRecord[]
}) {
  const inMin = subIn.get(a.player_id)
  const outMin = subOut.get(a.player_id)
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
        {a.participation === 'squad_only' && (
          <span className="text-ink-soft">لم يشارك</span>
        )}
        {cards.map((c) => (
          <span
            key={c.id}
            className="flex items-center gap-0.5"
            title={
              c.card_type === 'yellow'
                ? 'إنذار'
                : c.card_type === 'second_yellow'
                  ? 'إنذار ثانٍ وطرد'
                  : 'طرد'
            }
          >
            {c.card_type === 'second_yellow' ? (
              <EventIcon kind="yellow2" />
            ) : (
              <span
                className={`inline-block h-3.5 w-2.5 rounded-[2px] ${
                  c.card_type === 'yellow' ? 'bg-amber-400' : 'bg-red-500'
                }`}
              />
            )}
            {c.minute != null && (
              <span className="ltr-nums text-ink-soft">{c.minute}'</span>
            )}
          </span>
        ))}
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

/** The two teams' record before and including this match (brief §23). */
function H2HSummary({
  matchId,
  date,
  home,
  away,
}: {
  matchId: string
  date: string
  home: { id: string; name: string }
  away: { id: string; name: string }
}) {
  const { data } = useQuery({
    queryKey: ['match-h2h', home.id, away.id],
    queryFn: async () => {
      const { data } = await supabase
        .from('matches')
        .select(
          'id, match_date, status, home_team_id, away_team_id, home_score, away_score',
        )
        .or(
          `and(home_team_id.eq.${home.id},away_team_id.eq.${away.id}),and(home_team_id.eq.${away.id},away_team_id.eq.${home.id})`,
        )
        .is('deleted_at', null)
      return (data ?? []) as {
        id: string
        match_date: string
        status: string
        home_team_id: string
        away_team_id: string
        home_score: number | null
        away_score: number | null
      }[]
    },
  })
  if (!data || data.length < 2) return null
  const upTo = data.filter((x) => x.match_date <= date || x.id === matchId)
  let hw = 0
  let d = 0
  let aw = 0
  for (const x of upTo) {
    if (x.status !== 'played' || x.home_score == null || x.away_score == null)
      continue
    const hs = x.home_team_id === home.id ? x.home_score : x.away_score
    const as = x.home_team_id === home.id ? x.away_score : x.home_score
    if (hs > as) hw++
    else if (hs < as) aw++
    else d++
  }
  return (
    <Card className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-bold text-zinc-700">سجل المواجهات المباشرة</h2>
        <Link
          to={`/head-to-head?a=${home.id}&b=${away.id}`}
          className="text-xs font-medium text-brand-700 hover:underline"
        >
          كل المواجهات ({data.length}) ←
        </Link>
      </div>
      <p className="text-sm text-ink">
        حتى هذه المباراة: {home.name}{' '}
        <span className="ltr-nums font-bold">{hw}</span> فوز ·{' '}
        <span className="ltr-nums font-bold">{d}</span> تعادل · {away.name}{' '}
        <span className="ltr-nums font-bold">{aw}</span> فوز
      </p>
    </Card>
  )
}

/** Sources per event and conflicting accounts (brief §25). */
function MatchIncidents({ matchId }: { matchId: string }) {
  const q = useMatchIncidents(matchId)
  if (!q.data?.length) return null
  return (
    <Card>
      <h2 className="mb-2 font-bold text-zinc-700">الإصابات والأحداث الأخرى</h2>
      <ul className="flex flex-col gap-1.5 text-sm">
        {q.data.map((i) => (
          <li key={i.id} className="flex flex-wrap items-baseline gap-2">
            <span className="w-12 shrink-0 text-xs text-ink-soft">
              {incidentMinute(i) && (
                <span className="ltr-nums">{incidentMinute(i)}</span>
              )}
            </span>
            <span className="rounded bg-ground px-1.5 text-xs">
              {INCIDENT_KINDS[i.kind] ?? i.kind}
            </span>
            <span className="flex-1">
              {i.player && (
                <Link
                  to={`/players/${i.player.id}`}
                  className="font-medium hover:text-brand-700"
                >
                  {i.player.name_ar}
                </Link>
              )}
              {i.team && (
                <span className="text-ink-soft"> ({i.team.name_ar})</span>
              )}
              {i.left_pitch === true && ' — غادر الملعب'}
              {i.left_pitch === false && ' — واصل اللعب'}
              {i.description && (
                <span className="text-ink-soft"> — {i.description}</span>
              )}
              {i.source && (
                <span className="text-xs text-ink-soft">
                  {' '}
                  · المصدر: {i.source.title}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  )
}

function MatchSourcing({
  eventIds,
  labels,
  matchId,
}: {
  eventIds: string[]
  labels: Map<string, string>
  matchId: string
}) {
  const ev = useEventSources(eventIds)
  const claims = useClaims('match', matchId)
  const sourced = [...(ev.data?.entries() ?? [])]
  const byField = new Map<string, any[]>()
  for (const c of claims.data ?? [])
    byField.set(c.field, [...(byField.get(c.field) ?? []), c])
  if (sourced.length === 0 && byField.size === 0) return null
  return (
    <Card className="flex flex-col gap-3">
      {sourced.length > 0 && (
        <div>
          <h2 className="mb-2 font-bold text-zinc-700">مصادر الأحداث</h2>
          <ul className="flex flex-col gap-1 text-sm">
            {sourced.map(([id, links]) => (
              <li key={id}>
                <span className="font-medium text-ink">{labels.get(id)}</span>
                <span className="text-xs text-ink-soft">
                  {' — '}
                  {links
                    .map(
                      (l: any) =>
                        `${l.source?.title ?? ''}${l.page_or_timestamp ? ` (ص ${l.page_or_timestamp})` : ''}${l.verification ? ` · ${VERIFICATION.find((v) => v.value === l.verification)?.label ?? ''}` : ''}`,
                    )
                    .join('، ')}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {byField.size > 0 && (
        <div>
          <h2 className="mb-2 font-bold text-zinc-700">روايات المصادر</h2>
          {[...byField.entries()].map(([field, list]) => (
            <div key={field} className="mb-2">
              <p className="text-xs font-bold text-ink">{field}</p>
              <ul className="flex flex-col gap-0.5 text-sm">
                {list.map((c: any) => (
                  <li
                    key={c.id}
                    className={
                      c.is_accepted ? 'text-emerald-800' : 'text-ink-soft'
                    }
                  >
                    {c.is_accepted ? '✓ ' : '• '}
                    {c.claim} — {c.source?.title ?? 'دون مصدر'}
                    {c.is_accepted && c.acceptance_reason && (
                      <span className="text-xs">
                        {' '}
                        (معتمدة: {c.acceptance_reason})
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}
