import { Link, NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '@/lib/auth'
import { Button } from './ui'

const navItems: Array<{ to: string; label: string; end?: boolean }> = [
  { to: '/admin', label: 'لوحة التحكم', end: true },
  { to: '/admin/matches', label: 'المباريات' },
  { to: '/admin/teams', label: 'الأندية والمنتخبات' },
  { to: '/admin/players', label: 'اللاعبون' },
  { to: '/admin/coaches', label: 'المدربون' },
  { to: '/admin/stadiums', label: 'الملاعب' },
  { to: '/admin/competitions', label: 'البطولات' },
  { to: '/admin/seasons', label: 'المواسم' },
  { to: '/admin/sources', label: 'المصادر' },
  { to: '/admin/review', label: 'المراجعة' },
  { to: '/admin/export', label: 'تصدير البيانات' },
]

export function AdminLayout() {
  const { profile, signOut } = useAuth()

  return (
    <div className="min-h-screen bg-zinc-50 md:grid md:grid-cols-[260px_1fr]">
      <aside className="border-b border-zinc-200 bg-white md:border-e md:border-b-0">
        <Link to="/" className="block p-4 hover:bg-zinc-50">
          <p className="text-sm font-bold text-zinc-800">
            أرشيف الكرة البحرينية
          </p>
          <p className="text-xs text-zinc-500">لوحة الإدارة</p>
        </Link>
        <nav className="flex gap-1 overflow-x-auto px-2 pb-2 md:flex-col md:overflow-visible md:pb-4">
          <Link
            to="/"
            className="min-h-11 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium text-brand-700 transition-colors hover:bg-brand-50"
          >
            ← الرئيسية والبحث
          </Link>
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                [
                  'min-h-11 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-brand-50 text-brand-700'
                    : 'text-zinc-600 hover:bg-zinc-100',
                ].join(' ')
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </aside>

      <div className="flex min-h-screen flex-col">
        <header className="flex items-center justify-between border-b border-zinc-200 bg-white px-5 py-3">
          <span className="text-sm text-zinc-500">
            {profile?.display_name ?? 'محرّر'}
            {profile?.role ? ` · ${profile.role}` : ''}
          </span>
          <Button variant="ghost" onClick={() => void signOut()}>
            تسجيل الخروج
          </Button>
        </header>
        <main className="mx-auto w-full max-w-5xl flex-1 p-5">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
