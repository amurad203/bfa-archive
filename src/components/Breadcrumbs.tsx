// Breadcrumbs (brief §30): home › section › page, from the current route.
import { Link, useLocation } from 'react-router-dom'

const SECTIONS: Record<string, { label: string; to: string }> = {
  players: { label: 'اللاعبون', to: '/players' },
  coaches: { label: 'المدربون', to: '/coaches' },
  referees: { label: 'الحكام', to: '/referees' },
  stadiums: { label: 'الملاعب', to: '/stadiums' },
  clubs: { label: 'الأندية والمنتخبات', to: '/clubs' },
  competitions: { label: 'البطولات', to: '/competitions' },
  'competition-seasons': { label: 'البطولات', to: '/competitions' },
  seasons: { label: 'المواسم', to: '/seasons' },
  matches: { label: 'المباريات', to: '/seasons' },
  countries: { label: 'الدول', to: '/countries' },
  cities: { label: 'الملاعب', to: '/stadiums' },
  encyclopedia: { label: 'الموسوعة', to: '/encyclopedia' },
  'head-to-head': { label: 'المواجهات', to: '/head-to-head' },
  compare: { label: 'المقارنات', to: '/compare' },
  search: { label: 'البحث', to: '/search' },
  'on-this-day': { label: 'في مثل هذا اليوم', to: '/on-this-day' },
  archive: { label: 'الأرشيف المصور', to: '/archive' },
  completeness: { label: 'اكتمال الأرشيف', to: '/completeness' },
  records: { label: 'الأرقام القياسية', to: '/records' },
  statistics: { label: 'الإحصائيات', to: '/statistics' },
}
const SUB: Record<string, string> = {
  compare: 'مقارنة',
  records: 'الأرقام القياسية',
  'all-time-table': 'الترتيب التاريخي',
  finals: 'النهائيات',
  events: 'الأحداث المميزة',
  transfers: 'الانتقالات',
  professionals: 'المحترفون',
  shirts: 'أرقام القمصان',
  'interim-coaches': 'المدربون المؤقتون',
  derbies: 'الديربيات',
  families: 'العائلات',
  'historical-clubs': 'الأندية التاريخية',
  advanced: 'البحث المتقدم',
}

export function Breadcrumbs() {
  const { pathname } = useLocation()
  const parts = pathname.split('/').filter(Boolean)
  if (parts.length === 0) return null
  const section = SECTIONS[parts[0]]
  if (!section) return null
  const sub = parts[1] ? SUB[parts[1]] : null
  const crumbs = [{ label: 'الرئيسية', to: '/' }, section]
  return (
    <nav aria-label="مسار التنقل" className="text-xs text-ink-soft">
      <ol className="flex flex-wrap items-center gap-1">
        {crumbs.map((c, i) => (
          <li key={c.to + i} className="flex items-center gap-1">
            {i > 0 && <span aria-hidden>‹</span>}
            <Link to={c.to} className="hover:text-brand-700 hover:underline">
              {c.label}
            </Link>
          </li>
        ))}
        {parts.length > 1 && (
          <li className="flex items-center gap-1" aria-current="page">
            <span aria-hidden>‹</span>
            <span className="text-ink">{sub ?? 'الصفحة الحالية'}</span>
          </li>
        )}
      </ol>
    </nav>
  )
}
