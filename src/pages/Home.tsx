import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'

interface Section {
  emoji: string
  title: string
  desc: string
  to?: string // omitted = coming soon
}

const sections: Section[] = [
  {
    emoji: '📅',
    title: 'المواسم',
    desc: 'كل موسم في صفحة مستقلة، مع بطولاته ومبارياته وإحصائياته.',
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
    title: 'المنتخبات الوطنية',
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
    desc: 'مشاركات الأندية والمنتخبات في البطولات الخليجية والعربية والآسيوية.',
    to: '/external',
  },
  {
    emoji: '🗂️',
    title: 'المصادر',
    desc: 'الصحف، الكتب، والصور التي توثّق كل معلومة في الأرشيف.',
    to: '/sources',
  },
]

export function Home() {
  const navigate = useNavigate()
  const [q, setQ] = useState('')

  const { data } = useQuery({
    queryKey: ['home-counts'],
    queryFn: async () => {
      const [teams, players, matches] = await Promise.all([
        supabase.from('teams').select('*', { count: 'exact', head: true }),
        supabase.from('players').select('*', { count: 'exact', head: true }),
        supabase.from('matches').select('*', { count: 'exact', head: true }),
      ])
      return {
        teams: teams.count ?? 0,
        players: players.count ?? 0,
        matches: matches.count ?? 0,
      }
    },
  })

  return (
    <div className="flex flex-col gap-8">
      {/* Hero */}
      <section
        className="rounded-3xl p-8 text-center text-white sm:p-12"
        style={{
          background:
            'linear-gradient(135deg, var(--color-brand-700), var(--color-brand-500))',
        }}
      >
        <span className="inline-block rounded-full bg-white/15 px-3 py-1 text-xs font-medium">
          نسخة تجريبية أولى
        </span>
        <h1 className="mt-4 text-3xl font-extrabold sm:text-4xl">
          المواسم، الأندية، المنتخبات، اللاعبون والمباريات في مكان واحد
        </h1>
        <p className="mx-auto mt-3 max-w-2xl text-sm text-white/85 sm:text-base">
          أرشيف تاريخي لكرة القدم البحرينية — بيانات موثّقة بمصادرها، وروابط
          واضحة بين كل عناصر الأرشيف.
        </p>
        {data && (
          <div className="mt-6 flex justify-center gap-8">
            <HeroStat label="أندية ومنتخبات" value={data.teams} />
            <HeroStat label="لاعبون" value={data.players} />
            <HeroStat label="مباريات" value={data.matches} />
          </div>
        )}
      </section>

      {/* Search */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
        <h2 className="mb-3 font-bold text-zinc-700">بحث شامل</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (q.trim()) navigate(`/search?q=${encodeURIComponent(q.trim())}`)
          }}
          className="flex gap-2"
        >
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="مثال: المحرق والرفاع، اسم لاعب، موسم…"
            className="min-h-12 flex-1 rounded-xl border border-zinc-300 px-4 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
          />
          <button
            type="submit"
            className="min-h-12 rounded-xl bg-brand-600 px-6 text-sm font-semibold text-white hover:bg-brand-700"
          >
            بحث
          </button>
        </form>
      </section>

      {/* Sections */}
      <section>
        <h2 className="mb-4 text-lg font-bold text-zinc-800">
          الأقسام الرئيسية
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
    <div>
      <p className="ltr-nums text-2xl font-extrabold">{value}</p>
      <p className="text-xs text-white/75">{label}</p>
    </div>
  )
}

function SectionCard({ section }: { section: Section }) {
  const inner = (
    <div className="flex h-full flex-col rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm transition-colors">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-lg font-bold text-zinc-800">{section.title}</h3>
        <span className="text-2xl">{section.emoji}</span>
      </div>
      <p className="text-sm leading-relaxed text-zinc-500">{section.desc}</p>
      {!section.to && (
        <span className="mt-3 inline-block w-fit rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-500">
          قريبًا
        </span>
      )}
    </div>
  )
  if (!section.to) return <div className="opacity-70">{inner}</div>
  return (
    <Link to={section.to} className="group [&_div]:hover:border-brand-300">
      {inner}
    </Link>
  )
}
