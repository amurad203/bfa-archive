import { useState } from 'react'
import { NavLink, Link, Outlet, useNavigate } from 'react-router-dom'
import { useAuth } from '@/lib/auth'

const nav = [
  { to: '/', label: 'الرئيسية', end: true },
  { to: '/seasons', label: 'المواسم' },
  { to: '/clubs', label: 'الأندية' },
  { to: '/national-teams', label: 'المنتخبات' },
  { to: '/players', label: 'اللاعبون' },
  { to: '/stadiums', label: 'الملاعب' },
  { to: '/head-to-head', label: 'المواجهات' },
  { to: '/statistics', label: 'الإحصائيات' },
]

export function PublicLayout() {
  const { isEditor, signOut } = useAuth()
  const navigate = useNavigate()
  const [q, setQ] = useState('')

  return (
    <div className="flex min-h-screen flex-col bg-ground">
      {/* Top bar (dark) */}
      <header className="sticky top-0 z-40 bg-brand-900 text-white">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5">
          <Link to="/" className="flex shrink-0 items-center gap-2">
            <span className="flex size-8 items-center justify-center rounded-lg bg-white/15 text-base">
              ⚽
            </span>
            <span className="hidden text-sm font-extrabold sm:block">
              أرشيف الكرة البحرينية
            </span>
          </Link>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (q.trim())
                navigate(`/search?q=${encodeURIComponent(q.trim())}`)
            }}
            className="flex flex-1 justify-center"
          >
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="ابحث عن لاعب، نادٍ، مباراة…"
              className="h-9 w-full max-w-md rounded-full border border-white/15 bg-white/10 px-4 text-sm text-white placeholder:text-white/50 focus:border-white/40 focus:bg-white/15 focus:outline-none"
            />
          </form>

          <div className="flex shrink-0 items-center gap-2 text-sm">
            {isEditor && (
              <Link
                to="/admin"
                className="rounded-lg bg-white/15 px-3 py-1.5 font-semibold hover:bg-white/25"
              >
                الإدارة
              </Link>
            )}
            <button
              onClick={() => void signOut()}
              className="text-white/70 hover:text-white"
            >
              خروج
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="border-t border-white/10">
          <nav className="mx-auto flex max-w-6xl gap-0.5 overflow-x-auto px-3">
            {nav.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  [
                    'whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition-colors',
                    isActive
                      ? 'border-white text-white'
                      : 'border-transparent text-white/60 hover:text-white',
                  ].join(' ')
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5">
        <Outlet />
      </main>

      <footer className="border-t border-line bg-white">
        <div className="mx-auto max-w-6xl px-4 py-4 text-center text-xs text-ink-soft">
          أرشيف كرة القدم البحرينية — قاعدة بيانات تاريخية موثّقة
        </div>
      </footer>
    </div>
  )
}
