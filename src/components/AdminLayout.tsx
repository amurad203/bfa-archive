import { ThemeToggle } from './ThemeToggle'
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
  // Hide on the dashboard root — nowhere sensible to go back to.
  if (location.pathname === '/admin') return null
  return (
    <div className="mx-auto w-full max-w-6xl px-4 pt-3">
      <button
        type="button"
        onClick={() => {
          if (window.history.length > 1) navigate(-1)
          else navigate('/admin')
        }}
        className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-medium text-ink-soft shadow-sm hover:border-brand-500 hover:text-brand-700"
      >
        <span aria-hidden>→</span>
        <span>رجوع</span>
      </button>
    </div>
  )
}

const navItems: Array<{ to: string; label: string; end?: boolean }> = [
  { to: '/admin', label: 'لوحة التحكم', end: true },
  { to: '/admin/matches', label: 'المباريات' },
  { to: '/admin/teams', label: 'الأندية والمنتخبات' },
  { to: '/admin/players', label: 'اللاعبون' },
  { to: '/admin/coaches', label: 'المدربون' },
  { to: '/admin/referees', label: 'الحكام' },
  { to: '/admin/stadiums', label: 'الملاعب' },
  { to: '/admin/competitions', label: 'البطولات' },
  { to: '/admin/seasons', label: 'المواسم' },
  { to: '/admin/sources', label: 'المصادر' },
  { to: '/admin/rankings', label: 'تصنيف الفيفا' },
  { to: '/admin/heritage', label: 'الديربيات والعائلات' },
  { to: '/admin/media', label: 'الأرشيف المصور' },
  { to: '/admin/review', label: 'المراجعة' },
  { to: '/admin/records', label: 'الأرقام اليدوية' },
  { to: '/admin/quality', label: 'جودة البيانات' },
  { to: '/admin/import', label: 'استيراد البيانات' },
  { to: '/admin/export', label: 'تصدير البيانات' },
  { to: '/admin/backup', label: 'النسخ الاحتياطي' },
]

export function AdminLayout() {
  const { profile, signOut } = useAuth()

  return (
    <div className="flex min-h-screen flex-col bg-ground">
      {/* Same branded top bar as the public site (dark burgundy with search) */}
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
            <span className="hidden rounded-md bg-white/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-white/85 sm:block">
              الإدارة
            </span>
          </Link>

          <LiveSearch />

          <div className="flex shrink-0 items-center gap-2 text-sm">
            <span className="hidden text-white/70 sm:inline">
              {profile?.display_name ?? 'محرّر'}
              {profile?.role ? ` · ${profile.role}` : ''}
            </span>
            <Link
              to="/"
              className="rounded-lg bg-white/15 px-3 py-1.5 font-semibold hover:bg-white/25"
            >
              الموقع
            </Link>
            <ThemeToggle />
            <button
              onClick={() => void signOut()}
              className="text-white/70 hover:text-white"
            >
              خروج
            </button>
          </div>
        </div>

        {/* Admin tabs (same underline style as public) */}
        <div className="border-t border-white/10">
          <nav className="mx-auto flex max-w-6xl gap-0.5 overflow-x-auto px-3">
            {navItems.map((item) => (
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

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">
        <Outlet />
      </main>

      <footer className="border-t border-line bg-white">
        <div className="mx-auto max-w-6xl px-4 py-4 text-center text-xs text-ink-soft">
          أرشيف كرة القدم البحرينية — لوحة الإدارة
        </div>
      </footer>
    </div>
  )
}
