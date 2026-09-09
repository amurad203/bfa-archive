import { NavLink, Link, Outlet } from 'react-router-dom'
import { useAuth } from '@/lib/auth'

const nav = [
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
  return (
    <div className="flex min-h-screen flex-col bg-ground">
      <header className="sticky top-0 z-40 border-b border-line bg-white/85 backdrop-blur">
        <div className="mx-auto max-w-5xl px-4">
          <div className="flex items-center justify-between py-3">
            <Link to="/" className="flex items-center gap-2">
              <span className="flex size-9 items-center justify-center rounded-xl bg-brand-600 text-lg text-white">
                ⚽
              </span>
              <span className="text-base font-extrabold text-brand-700 sm:text-lg">
                أرشيف كرة القدم البحرينية
              </span>
            </Link>
            <div className="flex items-center gap-3 text-sm">
              {isEditor && (
                <Link
                  to="/admin"
                  className="rounded-lg bg-brand-600 px-3 py-1.5 font-semibold text-white hover:bg-brand-700"
                >
                  الإدارة
                </Link>
              )}
              <button
                onClick={() => void signOut()}
                className="text-ink-soft hover:text-brand-700"
              >
                خروج
              </button>
            </div>
          </div>
          <nav className="flex gap-1 overflow-x-auto pb-2">
            {nav.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  [
                    'whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-brand-50 text-brand-700'
                      : 'text-ink-soft hover:bg-zinc-100 hover:text-ink',
                  ].join(' ')
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">
        <Outlet />
      </main>

      <footer className="border-t border-line bg-white">
        <div className="mx-auto max-w-5xl px-4 py-5 text-center text-xs text-ink-soft">
          أرشيف كرة القدم البحرينية — قاعدة بيانات تاريخية موثّقة
        </div>
      </footer>
    </div>
  )
}
