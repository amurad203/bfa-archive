import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { Card, Spinner } from '@/components/ui'
import { StoredImage } from '@/components/StoredImage'
import { Score } from '@/components/Score'
import { Crest } from '@/components/Crest'
import { EditLinkSolid } from '@/components/EditLink'

const statusLabels: Record<string, string> = {
  played: 'أُقيمت',
  scheduled: 'مجدولة',
  postponed: 'مؤجلة',
  cancelled: 'ملغاة',
  abandoned: 'متوقفة',
  walkover: 'فوز إداري',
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
           home_pens, away_pens, is_neutral_venue, notes, photo_url,
           verification_status,
           home:home_team_id(id, name_ar, logo_url), away:away_team_id(id, name_ar, logo_url),
           stadium:stadium_id(id, name_ar),
           cs:competition_season_id(season:season_id(label), competition:competition_id(name_ar, logo_url))`,
        )
        .eq('id', id!)
        .single()
      if (error) throw error

      const [goals, apps, subs, links] = await Promise.all([
        supabase
          .from('goals')
          .select(
            'id, team_id, minute, is_own_goal, scorer:scorer_player_id(id, name_ar, photo_url)',
          )
          .eq('match_id', id!)
          .is('deleted_at', null)
          .order('minute', { nullsFirst: false }),
        supabase
          .from('appearances')
          .select(
            'id, team_id, player_id, is_starter, shirt_number, position, player:player_id(name_ar, photo_url)',
          )
          .eq('match_id', id!)
          .is('deleted_at', null),
        supabase
          .from('substitutions')
          .select(
            'id, team_id, minute, out:player_out_id(id, name_ar, photo_url), inp:player_in_id(id, name_ar, photo_url)',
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
      ])
      return {
        m: m as Record<string, unknown>,
        goals: goals.data ?? [],
        apps: apps.data ?? [],
        subs: subs.data ?? [],
        links: links.data ?? [],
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
  const played = m.status === 'played'

  return (
    <div className="flex flex-col gap-5">
      {/* Scoreboard */}
      <Card className="relative">
        <div className="absolute end-3 top-3">
          <EditLinkSolid to={`/admin/matches/${m.id}/edit`} label="تعديل" />
        </div>
        {m.cs?.competition && (
          <div className="mb-2 flex items-center justify-center gap-2 text-center text-xs text-zinc-500">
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
          </div>
        )}
        <div className="flex items-center justify-around gap-4">
          <TeamName
            id={m.home?.id}
            name={m.home?.name_ar}
            logo={m.home?.logo_url}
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
            {m.home_pens != null && m.away_pens != null && (
              <p className="text-xs text-zinc-500">
                ركلات الترجيح <Score home={m.home_pens} away={m.away_pens} />
              </p>
            )}
          </div>
          <TeamName
            id={m.away?.id}
            name={m.away?.name_ar}
            logo={m.away?.logo_url}
          />
        </div>
        <p className="mt-3 text-center text-xs text-zinc-400">
          <span className="ltr-nums">{m.match_date}</span>
          {m.stadium && (
            <>
              {' · '}
              <Link
                to={`/stadiums/${m.stadium.id}`}
                className="hover:text-brand-700"
              >
                {m.stadium.name_ar}
              </Link>
            </>
          )}
          {m.is_neutral_venue ? ' · ملعب محايد' : ''}
        </p>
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
              goals={data.goals.filter((g: any) => g.team_id === homeId)}
              side="home"
            />
            <GoalColumn
              team={m.away?.name_ar}
              goals={data.goals.filter((g: any) => g.team_id !== homeId)}
              side="away"
            />
          </div>
        </Card>
      )}

      {/* Lineups */}
      {data.apps.length > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <LineupCard
            title={m.home?.name_ar}
            apps={data.apps.filter((a: any) => a.team_id === homeId)}
          />
          <LineupCard
            title={m.away?.name_ar}
            apps={data.apps.filter((a: any) => a.team_id !== homeId)}
          />
        </div>
      )}

      {/* Substitutions */}
      {data.subs.length > 0 && (
        <Card>
          <h2 className="mb-2 font-bold text-zinc-700">التبديلات</h2>
          <ul className="flex flex-col gap-1 text-sm">
            {data.subs.map((s: any) => (
              <li key={s.id} className="flex items-center gap-2">
                <span className="ltr-nums w-10 text-zinc-400">
                  {s.minute != null ? `'${s.minute}` : '—'}
                </span>
                <Crest
                  value={s.inp?.photo_url}
                  name={s.inp?.name_ar}
                  size={20}
                />
                <span className="text-green-700">
                  {s.inp?.id ? (
                    <Link
                      to={`/players/${s.inp.id}`}
                      className="hover:underline"
                    >
                      {s.inp?.name_ar ?? '—'}
                    </Link>
                  ) : (
                    (s.inp?.name_ar ?? '—')
                  )}
                </span>
                <span className="text-zinc-400">↔</span>
                <Crest
                  value={s.out?.photo_url}
                  name={s.out?.name_ar}
                  size={20}
                />
                <span className="text-red-700">
                  {s.out?.id ? (
                    <Link
                      to={`/players/${s.out.id}`}
                      className="hover:underline"
                    >
                      {s.out?.name_ar ?? '—'}
                    </Link>
                  ) : (
                    (s.out?.name_ar ?? '—')
                  )}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* Sources */}
      {data.links.length > 0 && (
        <Card>
          <h2 className="mb-2 font-bold text-zinc-700">المصادر</h2>
          <ul className="flex flex-col gap-2 text-sm">
            {data.links.map((l: any) => (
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
                {g.minute != null ? `${g.minute}'` : '—'}
              </span>
              <Crest
                value={g.scorer?.photo_url}
                name={g.scorer?.name_ar ?? '?'}
                size={20}
              />
              <span className="min-w-0 flex-1 truncate text-ink">
                {g.scorer?.id ? (
                  <Link
                    to={`/players/${g.scorer.id}`}
                    className="hover:text-brand-700"
                  >
                    {g.scorer?.name_ar ?? 'غير معروف'}
                  </Link>
                ) : (
                  (g.scorer?.name_ar ?? 'غير معروف')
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
}: {
  id?: string
  name?: string
  logo?: string | null
}) {
  if (!name) return <span className="flex-1 text-center text-zinc-400">—</span>
  return (
    <Link
      to={id ? `/clubs/${id}` : '#'}
      className="flex flex-1 flex-col items-center gap-2 text-center text-lg font-bold text-zinc-800 hover:text-brand-700"
    >
      <Crest value={logo} name={name} size={56} />
      <span>{name}</span>
    </Link>
  )
}

function LineupCard({ title, apps }: { title?: string; apps: any[] }) {
  const starters = apps.filter((a) => a.is_starter)
  const subs = apps.filter((a) => !a.is_starter)
  return (
    <Card>
      <h3 className="mb-2 font-bold text-zinc-700">{title}</h3>
      <ul className="flex flex-col gap-1 text-sm">
        {starters.map((a) => (
          <li key={a.id} className="flex items-center gap-2">
            {a.shirt_number != null && (
              <span className="ltr-nums w-6 text-xs text-zinc-400">
                {a.shirt_number}
              </span>
            )}
            <Crest
              value={a.player?.photo_url}
              name={a.player?.name_ar}
              size={22}
            />
            <Link
              to={`/players/${a.player_id}`}
              className="text-zinc-800 hover:text-brand-700"
            >
              {a.player?.name_ar ?? '—'}
            </Link>
            {a.position && (
              <span className="text-xs text-zinc-400">{a.position}</span>
            )}
          </li>
        ))}
      </ul>
      {subs.length > 0 && (
        <>
          <p className="mt-2 mb-1 text-xs font-medium text-zinc-400">البدلاء</p>
          <ul className="flex flex-col gap-1 text-sm text-zinc-600">
            {subs.map((a) => (
              <li key={a.id} className="flex items-center gap-2">
                <Crest
                  value={a.player?.photo_url}
                  name={a.player?.name_ar}
                  size={20}
                />
                <Link
                  to={`/players/${a.player_id}`}
                  className="hover:text-brand-700"
                >
                  {a.player?.name_ar ?? '—'}
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  )
}
