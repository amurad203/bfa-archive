import { Link } from 'react-router-dom'

export function NotFound() {
  return (
    <div className="mx-auto max-w-md p-16 text-center">
      <p className="ltr-nums text-5xl font-extrabold text-brand-600">404</p>
      <p className="mt-3 text-zinc-600">الصفحة غير موجودة</p>
      <Link to="/" className="mt-4 inline-block text-brand-700 hover:underline">
        العودة للرئيسية
      </Link>
    </div>
  )
}
