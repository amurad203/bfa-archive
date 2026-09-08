import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!url || !anonKey) {
  // Surfaced early and loudly — the app cannot talk to the backend without these.
  console.error(
    'Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY. Copy .env.example to .env.local.',
  )
}

export const isSupabaseConfigured = Boolean(url && anonKey)

// Placeholders keep createClient from throwing when unconfigured, so the app
// still renders (and shows the "configure Supabase" notice) instead of a blank
// screen. Network calls simply fail until real credentials are provided.
export const supabase = createClient(
  url || 'http://localhost:54321',
  anonKey || 'placeholder-anon-key',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
    },
  },
)
