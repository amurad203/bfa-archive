import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase, isSupabaseConfigured } from '@/lib/supabase'
import { Button, Card, Field, Input } from '@/components/ui'

export function Login() {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    })
    setBusy(false)
    if (error) {
      setError(error.message)
      return
    }
    navigate('/', { replace: true })
  }

  return (
    <div className="mx-auto mt-16 max-w-sm">
      <Card>
        <h1 className="mb-1 text-lg font-bold text-zinc-800">تسجيل الدخول</h1>
        <p className="mb-4 text-sm text-zinc-500">لوحة إدارة الأرشيف</p>

        {!isSupabaseConfigured && (
          <p className="mb-4 rounded-lg bg-amber-50 p-3 text-xs text-amber-700">
            لم يتم ضبط اتصال Supabase بعد. انسخ <code>.env.example</code> إلى{' '}
            <code>.env.local</code> وأضف المفاتيح.
          </p>
        )}

        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          <Field label="البريد الإلكتروني" required>
            <Input
              type="email"
              dir="ltr"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
            />
          </Field>
          <Field label="كلمة المرور" required>
            <Input
              type="password"
              dir="ltr"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="current-password"
            />
          </Field>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <Button type="submit" disabled={busy}>
            {busy ? 'جارٍ الدخول…' : 'دخول'}
          </Button>
        </form>
      </Card>
    </div>
  )
}
