// Public view of an edition's groups and knockout bracket (Phase 2 brief
// §2.6–§2.9, §2.11): tables and matrices from archive and supplementary
// results, the official table beside the computed one, and the bracket.
// Supplementary results are marked and never count in Bahraini statistics.
import { Link } from 'react-router-dom'
import { groupResults, groupTeams, type EditionData } from '@/lib/editionGroups'
import { computeTable, pointsOf } from '@/lib/groupTable'
import { buildBracket } from '@/lib/bracket'
import { knockoutGames } from '@/lib/editionGroups'
import { GroupTable, ResultsMatrix } from './GroupViews'

export function EditionGroupsTab({ d }: { d: EditionData }) {
  const pts = pointsOf(d.rules)
  return (
    <div className="flex flex-col gap-6">
      {d.groups.map((g) => {
        const teamIds = groupTeams(d, g)
        const results = groupResults(d, g)
        const rows = computeTable(teamIds, results, {
          win: pts.win,
          draw: pts.draw,
          loss: pts.loss,
          tiebreakers: d.rules?.tiebreakers ?? null,
          adjustments: new Map(
            d.official
              .filter((o) => o.group_id === g.id && o.points_adjustment)
              .map((o) => [o.team_id, Number(o.points_adjustment)]),
          ),
        })
        return (
          <section key={g.id} className="flex flex-col gap-2">
            <h2 className="font-bold text-ink">
              {g.name}{' '}
              <span className="text-xs font-normal text-ink-soft">
                {g.legs === 1 ? 'دور واحد' : g.legs === 2 ? 'ذهاب وإياب' : ''}
              </span>
            </h2>
            <GroupTable
              rows={rows}
              teams={d.teams}
              official={d.official.filter((o) => o.group_id === g.id)}
              qualify={g.qualify_count}
              pointsDocumented={pts.documented}
              tiebreakers={d.rules?.tiebreakers ?? null}
              supplementaryCount={
                results.filter((r) => r.kind === 'supplementary').length
              }
            />
            <ResultsMatrix
              teamIds={teamIds}
              teams={d.teams}
              results={results}
            />
          </section>
        )
      })}
    </div>
  )
}

export function BracketTab({ d }: { d: EditionData }) {
  const rounds = buildBracket(knockoutGames(d))
  const name = (t: string) => d.teams.get(t)?.name_ar ?? '—'
  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-3 overflow-x-auto pb-2">
        {rounds.map((r) => (
          <section key={r.round} className="flex min-w-56 flex-col gap-2">
            <h3 className="text-sm font-bold text-ink">{r.round}</h3>
            {r.ties.map((t) => (
              <div
                key={t.key}
                className="flex flex-col gap-1 rounded-lg border border-line bg-white p-2 text-xs"
              >
                {t.teams.map((team, i) => (
                  <div
                    key={team}
                    className={`flex items-center justify-between gap-2 ${t.qualified === team ? 'font-bold text-ink' : 'text-ink-soft'}`}
                  >
                    <Link
                      to={`/clubs/${team}`}
                      className="truncate hover:text-brand-700"
                    >
                      {t.qualified === team && '▲ '}
                      {name(team)}
                    </Link>
                    {t.aggregate && (
                      <span className="ltr-nums">{t.aggregate[i]}</span>
                    )}
                  </div>
                ))}
                <div className="flex flex-wrap gap-x-2 border-t border-line pt-1 text-[10px] text-ink-soft">
                  {t.legs.map((l) => {
                    const score =
                      l.hs != null && l.as != null ? `${l.hs}–${l.as}` : '؟'
                    const pens =
                      l.hp != null && l.ap != null
                        ? ` (ترجيح ${l.hp}–${l.ap})`
                        : ''
                    return l.kind === 'archive' ? (
                      <Link
                        key={l.id}
                        to={`/matches/${l.id}`}
                        className="text-brand-700 hover:underline"
                      >
                        {name(l.home)} <span className="ltr-nums">{score}</span>
                        {pens}
                      </Link>
                    ) : (
                      <span key={l.id} title="نتيجة تكميلية">
                        {name(l.home)} <span className="ltr-nums">{score}</span>
                        {pens}*
                      </span>
                    )
                  })}
                </div>
              </div>
            ))}
          </section>
        ))}
      </div>
      <p className="text-[11px] text-ink-soft">
        ▲ المتأهل كما هو موثق أو كما تحسمه النتائج · * نتيجة تكميلية لا تُحتسب
        في إحصائيات الأرشيف البحريني · ؟ نتيجة غير معروفة
      </p>
    </div>
  )
}
