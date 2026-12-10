// Data quality and administration (admin brief §27): possible errors,
// duplicate detection with a safe merge (players), and users & roles.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/auth'
import { useArchive } from '@/lib/archive'
import {
  ISSUE_KINDS,
  duplicatePairs,
  findIssues,
  type Person,
} from '@/lib/quality'
import { fetchAll } from '@/lib/stats'
import { Button, Card, EmptyState, Select, Spinner } from '@/components/ui'

const TABS = [
  { id: 'issues', label: 'الأخطاء المحتملة' },
  { id: 'duplicates', label: 'السجلات المكررة' },
  { id: 'dates', label: 'تواريخ للمراجعة' },
  { id: 'users', label: 'المستخدمون والصلاحيات' },
] as const

export function QualityAdmin() {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('issues')
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-bold text-zinc-800">
        جودة البيانات والإدارة
      </h1>
      <div className="flex gap-1 border-b border-line">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`min-h-10 border-b-2 px-4 text-sm font-medium ${tab === t.id ? 'border-brand-600 text-brand-700' : 'border-transparent text-ink-soft'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'issues' ? (
        <Issues />
      ) : tab === 'duplicates' ? (
        <Duplicates />
      ) : tab === 'dates' ? (
        <DatesToReview />
      ) : (
        <Users />
      )}
    </div>
  )
}

function Issues() {
  const archive = useArchive()
  const issues = useMemo(
    () => (archive.data ? findIssues(archive.data) : null),
    [archive.data],
  )
  const [kind, setKind] = useState('')
  if (!issues) return <Spinner label="جارٍ فحص البيانات…" />
  const counts = new Map<string, number>()
  for (const i of issues) counts.set(i.kind, (counts.get(i.kind) ?? 0) + 1)
  const shown = issues.filter((i) => !kind || i.kind === kind)
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-ink-soft">
        عدم توفر التشكيلة لا يُعد خطأ. الأخطاء (أحمر) تحتاج تصحيحًا، والتنبيهات
        (أصفر) للمراجعة.
      </p>
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setKind('')}
          className={`min-h-8 rounded-full border px-3 text-xs ${!kind ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-line'}`}
        >
          الكل ({issues.length})
        </button>
        {[...counts.entries()].map(([k, n]) => (
          <button
            key={k}
            type="button"
            onClick={() => setKind(k)}
            className={`min-h-8 rounded-full border px-3 text-xs ${kind === k ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-line'}`}
          >
            {ISSUE_KINDS[k] ?? k} ({n})
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <EmptyState title="لا أخطاء محتملة" />
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-white">
          {shown.map((i) => (
            <li key={i.key}>
              <Link
                to={i.to}
                className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm hover:bg-ground"
              >
                <span
                  className={`rounded px-1.5 text-[10px] font-bold ${i.severity === 'error' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800'}`}
                >
                  {ISSUE_KINDS[i.kind]}
                </span>
                <span className="flex-1 text-ink">{i.text}</span>
                {i.match && (
                  <span className="text-xs text-ink-soft">
                    <span className="ltr-nums">{i.match.match_date}</span> ·{' '}
                    {i.match.home?.name_ar} × {i.match.away?.name_ar}
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Duplicates() {
  const qc = useQueryClient()
  const { role } = useAuth()
  const [type, setType] = useState<'players' | 'coaches' | 'referees'>(
    'players',
  )
  const people = useQuery({
    queryKey: ['dup-people', type],
    queryFn: async () => {
      const cols =
        'id, name_ar, alt_names, date_of_birth, birth_precision, birth_year, birth_month, birth_year_to, nationality_country_code'
      return fetchAll<Person>(() => supabase.from(type).select(cols)).catch(
        () =>
          fetchAll<Person>(() =>
            supabase.from(type).select('id, name_ar, date_of_birth'),
          ),
      )
    },
  })
  const pairs = useMemo(
    () => (people.data ? duplicatePairs(people.data) : null),
    [people.data],
  )
  const [merging, setMerging] = useState<{ keep: string; drop: string } | null>(
    null,
  )
  const preview = useQuery({
    queryKey: ['merge-preview', type, merging],
    enabled: !!merging,
    queryFn: async () => {
      const count = async (table: string, col: string, id: string) =>
        (
          await supabase
            .from(table)
            .select('id', { count: 'exact', head: true })
            .eq(col, id)
        ).count ?? 0
      const id = merging!.drop
      if (type === 'players')
        return [
          [await count('appearances', 'player_id', id), 'مشاركة'],
          [await count('goals', 'scorer_player_id', id), 'هدف'],
          [await count('match_cards', 'player_id', id), 'بطاقة'],
        ] as [number, string][]
      if (type === 'coaches')
        return [
          [
            (await count('matches', 'home_coach_id', id)) +
              (await count('matches', 'away_coach_id', id)),
            'مباراة',
          ],
          [await count('coaching_stints', 'coach_id', id), 'فترة تدريب'],
          [await count('match_cards', 'coach_id', id), 'بطاقة'],
        ] as [number, string][]
      return [
        [await count('match_officials', 'referee_id', id), 'مباراة'],
        [await count('individual_awards', 'referee_id', id), 'جائزة'],
      ] as [number, string][]
    },
  })
  const merge = useMutation({
    mutationFn: async () => {
      const fn =
        type === 'players'
          ? 'merge_players'
          : type === 'coaches'
            ? 'merge_coaches'
            : 'merge_referees'
      const { error } = await supabase.rpc(fn, {
        keep_id: merging!.keep,
        drop_id: merging!.drop,
      })
      if (error) throw error
    },
    onSuccess: () => {
      setMerging(null)
      qc.invalidateQueries()
    },
  })
  const name = (id: string) =>
    people.data?.find((p) => p.id === id)?.name_ar ?? '—'
  const path =
    type === 'players' ? 'players' : type === 'coaches' ? 'coaches' : 'referees'
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Select
          value={type}
          onChange={(e) => {
            setType(e.target.value as typeof type)
            setMerging(null)
          }}
          className="sm:w-48"
        >
          <option value="players">اللاعبون</option>
          <option value="coaches">المدربون</option>
          <option value="referees">الحكام</option>
        </Select>
        <span className="text-xs text-ink-soft">
          أزواج متطابقة الاسم أو إحدى التهجئات، باستثناء من اختلف تاريخ ميلادهما
          المسجل.
        </span>
      </div>
      {!pairs ? (
        <Spinner />
      ) : pairs.length === 0 ? (
        <EmptyState title="لا سجلات مكررة محتملة" />
      ) : (
        <ul className="flex flex-col gap-2">
          {pairs.map((p) => (
            <li
              key={`${p.a.id}|${p.b.id}`}
              className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-white px-3 py-2 text-sm"
            >
              <Link
                to={`/admin/${path}/${p.a.id}/edit`}
                className="font-medium hover:text-brand-700"
              >
                {p.a.name_ar}
              </Link>
              <span className="text-ink-soft">=؟</span>
              <Link
                to={`/admin/${path}/${p.b.id}/edit`}
                className="font-medium hover:text-brand-700"
              >
                {p.b.name_ar}
              </Link>
              <span className="text-xs text-ink-soft">{p.reason}</span>
              {role === 'admin' && (
                <span className="ms-auto flex gap-1">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setMerging({ keep: p.a.id, drop: p.b.id })}
                  >
                    دمج في الأول
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setMerging({ keep: p.b.id, drop: p.a.id })}
                  >
                    دمج في الثاني
                  </Button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {merging && (
        <Card className="flex flex-col gap-2 border-amber-300 bg-amber-50/40">
          <p className="text-sm font-bold text-ink">
            دمج «{name(merging.drop)}» في «{name(merging.keep)}»
          </p>
          {preview.data ? (
            <p className="text-xs text-ink">
              سيُنقل إلى «{name(merging.keep)}»:{' '}
              {preview.data.map(([n, label]) => (
                <span key={label}>
                  <span className="ltr-nums">{n}</span> {label}،{' '}
                </span>
              ))}
              وكل الارتباطات الأخرى. يبقى اسم المكرر تهجئةً بديلة، ثم يُحذف
              السجل المكرر. العملية مسجلة في سجل التعديلات ولا يمكن التراجع عنها
              تلقائيًا.
            </p>
          ) : (
            <Spinner />
          )}
          <div className="flex gap-2">
            <Button
              type="button"
              variant="danger"
              onClick={() => merge.mutate()}
              disabled={merge.isPending || !preview.data}
            >
              تأكيد الدمج
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setMerging(null)}
            >
              إلغاء
            </Button>
          </div>
          {merge.error && (
            <p className="text-xs text-red-600">
              {String((merge.error as Error).message)}
            </p>
          )}
        </Card>
      )}
    </div>
  )
}

function Users() {
  const qc = useQueryClient()
  const { role } = useAuth()
  const list = useQuery({
    queryKey: ['admin-users'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, display_name, role, created_at')
        .order('created_at')
      if (error) throw error
      return (data ?? []) as {
        id: string
        display_name: string | null
        role: string
        created_at: string
      }[]
    },
  })
  const change = useMutation({
    mutationFn: async ({ id, newRole }: { id: string; newRole: string }) => {
      const { error } = await supabase
        .from('profiles')
        .update({ role: newRole })
        .eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-users'] }),
  })
  if (role !== 'admin')
    return <EmptyState title="إدارة المستخدمين متاحة للمشرف فقط" />
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs text-ink-soft">
        القارئ يتصفح فقط، المحرر يضيف ويعدل البيانات، المشرف يدير المستخدمين
        والدمج. إنشاء الحسابات يتم من Supabase.
      </p>
      <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-white">
        {(list.data ?? []).map((u) => (
          <li
            key={u.id}
            className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm"
          >
            <span className="flex-1">
              {u.display_name ?? 'دون اسم'}{' '}
              <span className="ltr-nums text-[10px] text-ink-soft">
                {u.id.slice(0, 8)}
              </span>
            </span>
            <Select
              value={u.role}
              onChange={(e) =>
                change.mutate({ id: u.id, newRole: e.target.value })
              }
              className="sm:w-36"
              aria-label="الصلاحية"
            >
              <option value="viewer">قارئ</option>
              <option value="editor">محرر</option>
              <option value="admin">مشرف</option>
            </Select>
          </li>
        ))}
      </ul>
      {change.error && (
        <p className="text-xs text-red-600">
          {String((change.error as Error).message)}
        </p>
      )}
    </div>
  )
}

/**
 * Full birth dates on 1 January or 1 July — often filled in when only the
 * year was known (Phase 2 brief §3.12). Listed for review only: some are
 * real, so nothing is changed automatically.
 */
function DatesToReview() {
  const q = useQuery({
    queryKey: ['dates-to-review'],
    queryFn: async () => {
      const kinds = [
        ['players', 'لاعب'],
        ['coaches', 'مدرب'],
        ['referees', 'حكم'],
      ] as const
      const rows = await Promise.all(
        kinds.map(async ([table, label]) => {
          const list = await fetchAll<{
            id: string
            name_ar: string
            date_of_birth: string
          }>(() =>
            supabase
              .from(table)
              .select('id, name_ar, date_of_birth')
              .not('date_of_birth', 'is', null),
          )
          return list
            .filter((r) => /-(01-01|07-01)$/.test(r.date_of_birth))
            .map((r) => ({ ...r, table, label }))
        }),
      )
      return rows.flat()
    },
  })
  if (!q.data) return <Spinner />
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-ink-soft">
        تواريخ ميلاد كاملة تقع في الأول من يناير أو الأول من يوليو، وقد تكون
        أُدخلت سابقًا لاستكمال سنة الميلاد. بعضها قد يكون حقيقيًا، لذلك لا
        يُعدَّل أي منها تلقائيًا: افتح السجل، وإن كانت السنة فقط هي الموثقة
        فاختر «سنة فقط» في دقة تاريخ الميلاد.
      </p>
      {q.data.length === 0 ? (
        <EmptyState title="لا تواريخ ميلاد تحتاج إلى مراجعة" />
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-white">
          {q.data.map((r) => (
            <li key={`${r.table}-${r.id}`}>
              <Link
                to={`/admin/${r.table}/${r.id}/edit`}
                className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm hover:bg-ground"
              >
                <span className="rounded bg-amber-50 px-1.5 text-[10px] font-bold text-amber-800">
                  {r.label}
                </span>
                <span className="flex-1 text-ink">{r.name_ar}</span>
                <span className="ltr-nums text-xs text-ink-soft">
                  {r.date_of_birth}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
