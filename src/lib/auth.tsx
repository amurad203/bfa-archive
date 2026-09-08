import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import type { Profile, UserRole } from './types'

interface AuthState {
  session: Session | null
  profile: Profile | null
  loading: boolean
  role: UserRole | null
  isEditor: boolean
  isAdmin: boolean
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthState | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      setSession(data.session)
      setLoading(false)
    })

    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next)
    })

    return () => {
      active = false
      sub.subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    const userId = session?.user.id
    if (!userId) {
      setProfile(null)
      return
    }
    let active = true
    supabase
      .from('profiles')
      .select('id, display_name, role, notes')
      .eq('id', userId)
      .single()
      .then(({ data }) => {
        if (active) setProfile(data as Profile | null)
      })
    return () => {
      active = false
    }
  }, [session?.user.id])

  const value = useMemo<AuthState>(() => {
    const role = profile?.role ?? null
    return {
      session,
      profile,
      loading,
      role,
      isEditor: role === 'editor' || role === 'admin',
      isAdmin: role === 'admin',
      signOut: async () => {
        await supabase.auth.signOut()
      },
    }
  }, [session, profile, loading])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
