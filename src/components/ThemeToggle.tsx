// Light / dark / system switch (brief §30). The choice is a per-viewer
// convenience kept in localStorage; failing storage just means "system".
import { useEffect, useState } from 'react'

type Theme = 'light' | 'dark' | 'system'
const KEY = 'bfa-theme'

function read(): Theme {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'light' || v === 'dark' ? v : 'system'
  } catch {
    return 'system'
  }
}
function apply(t: Theme) {
  const root = document.documentElement
  if (t === 'system') delete root.dataset.theme
  else root.dataset.theme = t
}
// Apply before first paint of React content.
apply(read())

const NEXT: Record<Theme, Theme> = {
  system: 'dark',
  dark: 'light',
  light: 'system',
}
const ICON: Record<Theme, string> = { system: '🖥️', dark: '🌙', light: '☀️' }
const LABEL: Record<Theme, string> = {
  system: 'حسب الجهاز',
  dark: 'داكن',
  light: 'فاتح',
}

export function ThemeToggle({ className = '' }: { className?: string }) {
  const [theme, setTheme] = useState<Theme>(read)
  useEffect(() => {
    apply(theme)
    try {
      if (theme === 'system') localStorage.removeItem(KEY)
      else localStorage.setItem(KEY, theme)
    } catch {
      /* storage unavailable — keep the in-memory choice */
    }
  }, [theme])
  return (
    <button
      type="button"
      onClick={() => setTheme(NEXT[theme])}
      title={`المظهر: ${LABEL[theme]}`}
      aria-label={`المظهر: ${LABEL[theme]} — اضغط للتغيير`}
      className={`rounded-lg px-2 py-1 text-sm hover:bg-white/15 ${className}`}
    >
      {ICON[theme]}
    </button>
  )
}
