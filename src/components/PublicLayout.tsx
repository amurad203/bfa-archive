import { ThemeToggle } from './ThemeToggle'
import { Breadcrumbs } from './Breadcrumbs'
import {
  NavLink,
  Link,
  Outlet,
  useNavigate,
  useLocation,
} from 'react-router-dom'
import { useAuth } from '@/lib/auth'
import { LiveSearch } from './LiveSearch'

function BackBar() {
  const navigate = useNavigate()
  const location = useLocation()
  // Hide on the home page — nowhere to go back to.
  if (location.pathname === '/') return null
  return (
    <div className="mx-auto w-full max-w-6xl px-4 pt-3">
      <button
        type="button"
        onClick={() => {
          if (window.history.length > 1) navigate(-1)
          else navigate('/')
        }}
        className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-medium text-ink-soft shadow-sm hover:border-brand-500 hover:text-brand-700"
      >
        <span aria-hidden>→</span>
        <span>رجوع</span>
      </button>
    </div>
  )
}

const nav = [
  { to: '/', label: 'الرئيسية', end: true },
  { to: '/seasons', label: 'المواسم' },
  { to: '/competitions', label: 'البطولات' },
  { to: '/clubs', label: 'الأندية' },
  { to: '/national-teams', label: 'المنتخبات' },
  { to: '/players', label: 'اللاعبون' },
  { to: '/coaches', label: 'المدربون' },
  { to: '/referees', label: 'الحكام' },
  { to: '/stadiums', label: 'الملاعب' },
  { to: '/countries', label: 'الدول' },
  { to: '/head-to-head', label: 'المواجهات' },
  { to: '/compare', label: 'المقارنات' },
  { to: '/statistics', label: 'الإحصائيات' },
  { to: '/records', label: 'الأرقام القياسية' },
  { to: '/encyclopedia', label: 'الموسوعة' },
  { to: '/on-this-day', label: 'في مثل هذا اليوم' },
  { to: '/archive', label: 'الأرشيف المصور' },
]

export function PublicLayout() {
  const { isEditor, signOut } = useAuth()

  return (
    <div className="flex min-h-screen flex-col bg-ground">
      {/* Top bar (dark) */}
      <header className="sticky top-0 z-40 bg-brand-900 text-white">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5">
          <Link to="/" className="flex shrink-0 items-center gap-2">
            <img
              src="/logo.png"
              alt="أرشيف الكرة البحرينية"
              className="size-14 object-contain"
            />
            <span className="hidden text-sm font-extrabold sm:block">
              أرشيف الكرة البحرينية
            </span>
          </Link>

          <LiveSearch />

          <div className="flex shrink-0 items-center gap-2 text-sm">
            <ThemeToggle />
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

      <BackBar />

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-3 px-4 py-5">
        <Breadcrumbs />
        <div>
          <Outlet />
        </div>
      </main>

      <footer className="border-t border-line bg-white">
        <div className="mx-auto max-w-6xl px-4 py-4 text-center text-xs text-ink-soft">
          أرشيف كرة القدم البحرينية — قاعدة بيانات تاريخية موثّقة
        </div>
      </footer>
    </div>
  )
}
