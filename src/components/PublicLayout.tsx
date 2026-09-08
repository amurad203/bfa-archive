import { Link, Outlet } from 'react-router-dom'
import { useAuth } from '@/lib/auth'

export function PublicLayout() {
  const { isEditor, signOut } = useAuth()
  return (
    <div className="min-h-screen bg-zinc-50">
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between p-4">
          <Link to="/" className="text-lg font-extrabold text-brand-700">
            أرشيف كرة القدم البحرينية
          </Link>
          <nav className="flex items-center gap-4 text-sm text-zinc-600">
            <Link to="/clubs" className="hover:text-brand-700">
              الأندية
            </Link>
            <Link to="/players" className="hover:text-brand-700">
              اللاعبون
            </Link>
            <Link to="/stadiums" className="hover:text-brand-700">
              الملاعب
            </Link>
            <Link to="/head-to-head" className="hover:text-brand-700">
              المواجهات
            </Link>
            <Link to="/statistics" className="hover:text-brand-700">
              الإحصائيات
            </Link>
            {isEditor && (
              <Link to="/admin" className="hover:text-brand-700">
                الإدارة
              </Link>
            )}
            <button
              onClick={() => void signOut()}
              className="hover:text-brand-700"
            >
              خروج
            </button>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-5xl p-5">
        <Outlet />
      </main>
    </div>
  )
}
