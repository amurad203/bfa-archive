import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { Card, Spinner } from '@/components/ui'

export function Home() {
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const { data, isLoading } = useQuery({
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
    <div className="flex flex-col gap-6">
      <section className="rounded-2xl bg-brand-600 p-8 text-white">
        <h1 className="text-2xl font-extrabold">أرشيف كرة القدم البحرينية</h1>
        <p className="mt-2 max-w-2xl text-brand-50">
          قاعدة بيانات تاريخية لكرة القدم البحرينية: البطولات المحلية، المنتخبات
          الوطنية، الأندية، اللاعبون، المباريات، والأهداف — بمصادر موثّقة.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (q.trim()) navigate(`/search?q=${encodeURIComponent(q.trim())}`)
          }}
          className="mt-4 flex gap-2"
        >
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="ابحث عن لاعب، نادٍ، بطولة…"
            className="min-h-11 flex-1 rounded-lg border-0 px-4 text-sm text-zinc-800 outline-none"
          />
          <button
            type="submit"
            className="min-h-11 rounded-lg bg-white px-5 text-sm font-semibold text-brand-700 hover:bg-brand-50"
          >
            بحث
          </button>
        </form>
      </section>

      {isLoading ? (
        <Spinner />
      ) : (
        <div className="grid grid-cols-3 gap-4">
          <Stat label="الأندية والمنتخبات" value={data?.teams ?? 0} />
          <Stat label="اللاعبون" value={data?.players ?? 0} />
          <Stat label="المباريات" value={data?.matches ?? 0} />
        </div>
      )}
    </div>
  )
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <Card className="text-center">
      <p className="ltr-nums text-3xl font-extrabold text-brand-700">{value}</p>
      <p className="mt-1 text-sm text-zinc-500">{label}</p>
    </Card>
  )
}
