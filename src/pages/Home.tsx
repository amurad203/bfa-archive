import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { Score } from '@/components/Score'
import { Crest } from '@/components/Crest'

interface Section {
  emoji: string
  title: string
  desc: string
  to?: string
}

const sections: Section[] = [
  {
    emoji: '📅',
    title: 'المواسم',
    desc: 'كل موسم في صفحة مستقلة، مع بطولاته ومبارياته.',
    to: '/seasons',
  },
  {
    emoji: '🛡️',
    title: 'الأندية',
    desc: 'صفحات الأندية، المواجهات، الهدّافون والمشاركات الخارجية.',
    to: '/clubs',
  },
  {
    emoji: '🇧🇭',
    title: 'المنتخبات',
    desc: 'الأول، الأولمبي، تحت 20، وتحت 17.',
    to: '/national-teams',
  },
  {
    emoji: '👤',
    title: 'اللاعبون',
    desc: 'صفحات اللاعبين مع إحصائيات المسيرة والمباريات.',
    to: '/players',
  },
  {
    emoji: '🌍',
    title: 'المشاركات الخارجية',
    desc: 'مشاركات الأندية والمنتخبات خليجيًا وعربيًا وآسيويًا.',
    to: '/external',
  },
  {
    emoji: '📊',
    title: 'الإحصائيات',
    desc: 'الهدّافون، الأكثر مشاركة، دقائق اللعب.',
    to: '/statistics',
  },
]

export function Home() {
  const { data } = useQuery({
    queryKey: ['home-overview'],
    queryFn: async () => {
      const [teams, players, matches, recent] = await Promise.all([
        supabase.from('teams').select('*', { count: 'exact', head: true }),
        supabase.from('players').select('*', { count: 'exact', head: true }),
        supabase.from('matches').select('*', { count: 'exact', head: true }),
        supabase
          .from('matches')
          .select(
            'id, match_date, status, home_score, away_score, home:home_team_id(name_ar, logo_url), away:away_team_id(name_ar, logo_url), cs:competition_season_id(competition:competition_id(name_ar, logo_url))',
          )
          .order('match_date', { ascending: false })
          .limit(6),
      ])
      return {
        teams: teams.count ?? 0,
        players: players.count ?? 0,
        matches: matches.count ?? 0,
        recent: (recent.data ?? []) as any[],
      }
    },
  })

  return (
    <div className="flex flex-col gap-6">
      {/* Hero band */}
      <section
        className="overflow-hidden rounded-2xl text-white shadow-sm"
        style={{
          background:
            'linear-gradient(135deg, var(--color-brand-900), var(--color-brand-700) 65%, var(--color-brand-500))',
        }}
      >
        <div className="grid grid-cols-1 gap-6 p-6 sm:grid-cols-[1fr_auto] sm:items-center sm:p-8">
          <div>
            <span className="inline-block rounded-full bg-white/15 px-3 py-1 text-[11px] font-medium">
              نسخة تجريبية
            </span>
            <h1 className="mt-3 text-2xl font-extrabold sm:text-3xl">
              ذاكرة كرة القدم البحرينية — بيانات موثّقة بمصادرها
            </h1>
            <p className="mt-2 max-w-xl text-sm text-white/85">
              المواسم، الأندية، المنتخبات، اللاعبون، المباريات، والأهداف — بين
              يديك بروابط واضحة بين كل عنصر.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-4 text-center sm:gap-6">
            <HeroStat label="أندية ومنتخبات" value={data?.teams ?? 0} />
            <HeroStat label="لاعبون" value={data?.players ?? 0} />
            <HeroStat label="مباريات" value={data?.matches ?? 0} />
          </div>
        </div>
      </section>

      {/* Recent matches rail */}
      {(data?.recent ?? []).length > 0 && (
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-bold text-ink">آخر المباريات</h2>
            <Link
              to="/seasons"
              className="text-xs font-medium text-brand-700 hover:underline"
            >
              كل المواسم ←
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(data?.recent ?? []).map((m) => (
              <Link
                key={m.id}
                to={`/matches/${m.id}`}
                className="group rounded-xl border border-line bg-white p-3 shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-colors hover:border-brand-300"
              >
                <div className="mb-2 flex items-center justify-between text-[11px] text-ink-soft">
                  <span className="flex items-center gap-1.5">
                    <Crest
                      value={m.cs?.competition?.logo_url}
                      name={m.cs?.competition?.name_ar ?? 'ودية'}
                      size={16}
                    />
                    <span>{m.cs?.competition?.name_ar ?? 'ودية'}</span>
                  </span>
                  <span className="ltr-nums">{m.match_date}</span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="flex min-w-0 items-center gap-2 font-medium text-ink">
                    <Crest
                      value={m.home?.logo_url}
                      name={m.home?.name_ar}
                      size={22}
                    />
                    <span className="truncate">{m.home?.name_ar ?? '—'}</span>
                  </span>
                  {m.status === 'played' ? (
                    <Score
                      home={m.home_score}
                      away={m.away_score}
                      className="mx-3 shrink-0 rounded-md bg-brand-50 px-2 py-0.5 text-sm font-extrabold text-brand-700"
                    />
                  ) : (
                    <span className="mx-3 shrink-0 text-xs text-ink-soft">
                      ضد
                    </span>
                  )}
                  <span className="flex min-w-0 items-center justify-end gap-2 font-medium text-ink">
                    <span className="truncate">{m.away?.name_ar ?? '—'}</span>
                    <Crest
                      value={m.away?.logo_url}
                      name={m.away?.name_ar}
                      size={22}
                    />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Sections grid */}
      <section>
        <h2 className="mb-3 text-base font-bold text-ink">الأقسام الرئيسية</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {sections.map((s) => (
            <SectionCard key={s.title} section={s} />
          ))}
        </div>
      </section>
    </div>
  )
}

function HeroStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl bg-white/10 p-3 backdrop-blur-sm">
      <p className="ltr-nums text-2xl font-extrabold">{value}</p>
      <p className="mt-0.5 text-[11px] text-white/70">{label}</p>
    </div>
  )
}

function SectionCard({ section }: { section: Section }) {
  const content = (
    <div className="flex h-full flex-col rounded-xl border border-line bg-white p-4 transition-colors">
      <span className="mb-2 flex size-9 items-center justify-center rounded-lg bg-brand-50 text-lg">
        {section.emoji}
      </span>
      <h3 className="text-sm font-bold text-ink">{section.title}</h3>
      <p className="mt-1 text-xs leading-relaxed text-ink-soft">
        {section.desc}
      </p>
    </div>
  )
  if (!section.to) return <div className="opacity-70">{content}</div>
  return (
    <Link to={section.to} className="group [&>div]:hover:border-brand-300">
      {content}
    </Link>
  )
}
