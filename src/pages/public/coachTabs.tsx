// Coach profile tabs added for the admin brief §3: achievements & records,
// opponents and rival coaches (with head-to-head), stadiums.
import { Link } from 'react-router-dom'
import { Crest } from '@/components/Crest'
import { Score } from '@/components/Score'
import { Card, EmptyState, Spinner } from '@/components/ui'
import { BreakdownTable, Section, StatTile, TileGrid } from '@/components/stats'
import { competitionLabel, pct, signed, type MatchRow } from '@/lib/stats'
import {
  type CoachFacts,
  type Rec,
  type Run,
  type loadNames,
} from '@/lib/coachInsights'

function MatchCard({
  title,
  m,
  note,
}: {
  title: string
  m: MatchRow | null
  note?: string
}) {
  return (
    <Card className="flex flex-col gap-1 !p-3">
      <p className="text-[11px] text-ink-soft">{title}</p>
      {m ? (
        <Link
          to={`/matches/${m.id}`}
          className="flex flex-col gap-0.5 hover:text-brand-700"
        >
          <span className="text-sm font-medium text-ink">
            {m.home?.name_ar}{' '}
            <Score
              home={m.home_score}
              away={m.away_score}
              className="font-bold text-brand-700"
            />{' '}
            {m.away?.name_ar}
          </span>
          <span className="text-[11px] text-ink-soft">
            <span className="ltr-nums">{m.match_date}</span> ·{' '}
            {competitionLabel(m)}
            {note ? ` · ${note}` : ''}
          </span>
        </Link>
      ) : (
        <span className="text-sm text-ink-soft">—</span>
      )}
    </Card>
  )
}

function RunText({ r }: { r: Run | null }) {
  if (!r) return <>—</>
  return (
    <>
      <span className="ltr-nums">{r.len}</span>
      <span className="ms-1 text-[10px] font-normal text-ink-soft">
        <span className="ltr-nums">{r.from.match_date}</span> ←{' '}
        <span className="ltr-nums">{r.to.match_date}</span>
      </span>
    </>
  )
}

const recCells = (r: Rec) => [
  r.n,
  r.w,
  r.d,
  r.l,
  r.gf,
  r.ga,
  signed(r.gf - r.ga),
  `${pct(r.w, r.n)}%`,
]
const REC_HEAD = [
  'لعب',
  'فاز',
  'تعادل',
  'خسر',
  'له',
  'عليه',
  'الفارق',
  'نسبة الفوز',
]

export function AchievementsTab({ facts }: { facts: CoachFacts }) {
  const won = facts.titles.filter((t) => !t.runnerUp)
  return (
    <div className="flex flex-col gap-6">
      <TileGrid>
        <StatTile label="البطولات" value={won.length} tone="good" />
        <StatTile label="الوصافة" value={facts.titles.length - won.length} />
        <StatTile label="النهائيات" value={facts.finals.length} tone="brand" />
        <StatTile label="أطول سلسلة انتصارات" value={facts.winRun?.len ?? 0} />
        <StatTile
          label="أطول سلسلة دون خسارة"
          value={facts.unbeatenRun?.len ?? 0}
        />
      </TileGrid>
      <Section title="البطولات والإنجازات" count={facts.titles.length}>
        {facts.titles.length === 0 ? (
          <p className="text-xs text-ink-soft">لا ألقاب موثقة.</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {[...facts.titles]
              .sort((a, b) => Number(a.runnerUp) - Number(b.runnerUp))
              .map((t) => (
                <li
                  key={`${t.csId}-${t.teamId}`}
                  className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-white px-3 py-2 text-sm"
                >
                  <span aria-hidden>{t.runnerUp ? '🥈' : '🏆'}</span>
                  <Link
                    to={`/competition-seasons/${t.csId}`}
                    className="font-medium text-ink hover:text-brand-700"
                  >
                    {t.label}
                  </Link>
                  <span className="text-xs text-ink-soft">
                    {t.runnerUp ? 'وصيف' : 'بطل'} مع {t.teamName}
                  </span>
                </li>
              ))}
          </ul>
        )}
        <p className="text-[11px] text-ink-soft">
          يُنسب اللقب للمدرب الذي قاد الفريق البطل في آخر مباراة له في تلك
          النسخة.
        </p>
      </Section>
      <div className="grid gap-2 sm:grid-cols-2">
        <MatchCard title="أكبر انتصار" m={facts.biggestWin} />
        <MatchCard title="أثقل خسارة" m={facts.worstLoss} />
      </div>
      <Section title="السلاسل">
        <BreakdownTable
          head={['السلسلة', 'عدد المباريات']}
          rows={[
            {
              key: 'w',
              cells: [
                'أطول سلسلة انتصارات',
                <RunText key="r" r={facts.winRun} />,
              ],
            },
            {
              key: 'u',
              cells: [
                'أطول سلسلة دون خسارة',
                <RunText key="r" r={facts.unbeatenRun} />,
              ],
            },
          ]}
        />
      </Section>
      <Section title="النهائيات التي وصل إليها" count={facts.finals.length}>
        {facts.finals.length === 0 ? (
          <p className="text-xs text-ink-soft">لا نهائيات موثقة.</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {facts.finals.map((m) => (
              <MatchCard
                key={m.id}
                title={competitionLabel(m)}
                m={m}
                note={m.stage ?? undefined}
              />
            ))}
          </div>
        )}
      </Section>
    </div>
  )
}

export function OpponentsTab({
  id,
  facts,
  names,
}: {
  id: string
  facts: CoachFacts
  names?: Awaited<ReturnType<typeof loadNames>>
}) {
  if (!names) return <Spinner />
  return (
    <div className="flex flex-col gap-6">
      <Section
        title="المواجهات المباشرة أمام المدربين"
        count={facts.rivals.length}
      >
        {facts.rivals.length === 0 ? (
          <p className="text-xs text-ink-soft">
            لا مدربين منافسين مسجلين في مبارياته.
          </p>
        ) : (
          <BreakdownTable
            head={['المدرب المنافس', ...REC_HEAD, '']}
            rows={facts.rivals.map((r) => {
              const c = names.coaches.get(r.id)
              return {
                key: r.id,
                cells: [
                  <span key="c" className="flex items-center gap-2">
                    <Crest value={c?.photo_url} name={c?.name_ar} size={22} />
                    <span className="flex flex-col">
                      <Link
                        to={`/coaches/${r.id}`}
                        className="text-ink hover:text-brand-700"
                      >
                        {c?.name_ar ?? '—'}
                      </Link>
                      <span className="text-[10px] text-ink-soft">
                        {[...r.teams].join('، ')}
                      </span>
                    </span>
                  </span>,
                  ...recCells(r.rec),
                  <Link
                    key="cmp"
                    to={`/coaches/compare?ids=${id},${r.id}`}
                    className="text-xs text-brand-700 hover:underline"
                  >
                    مقارنة
                  </Link>,
                ],
              }
            })}
          />
        )}
      </Section>
      <Section title="الفرق التي واجهها" count={facts.opponents.length}>
        <BreakdownTable
          head={['المنافس', ...REC_HEAD]}
          rows={facts.opponents.map((o) => ({
            key: o.id,
            cells: [
              <Link
                key="t"
                to={`/clubs/${o.id}`}
                className="flex items-center gap-1.5 text-ink hover:text-brand-700"
              >
                <Crest value={o.logo} name={o.name} size={18} />
                {o.name}
              </Link>,
              ...recCells(o.rec),
            ],
          }))}
        />
      </Section>
      <Section
        title="الملاعب التي قاد فيها أكثر المباريات"
        count={facts.stadiums.length}
      >
        {facts.stadiums.length === 0 ? (
          <EmptyState title="لا ملاعب مسجلة" />
        ) : (
          <BreakdownTable
            head={['الملعب', ...REC_HEAD]}
            rows={facts.stadiums.map((s) => ({
              key: s.id,
              cells: [
                <Link
                  key="s"
                  to={`/stadiums/${s.id}`}
                  className="text-ink hover:text-brand-700"
                >
                  {names.stadiums.get(s.id)?.name_ar ?? '—'}
                </Link>,
                ...recCells(s.rec),
              ],
            }))}
          />
        )}
      </Section>
    </div>
  )
}
