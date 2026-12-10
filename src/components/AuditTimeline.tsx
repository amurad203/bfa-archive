import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/auth'

interface AuditRow {
  id: number
  action: string
  old_data: Record<string, unknown> | null
  new_data: Record<string, unknown> | null
  changed_by: string | null
  changed_at: string
}

const actionLabel: Record<string, string> = {
  INSERT: 'أُنشئ السجل',
  UPDATE: 'تعديل',
  DELETE: 'حُذف السجل',
}

// Fields not worth surfacing in a human diff.
const skip = new Set([
  'id',
  'created_at',
  'updated_at',
  'created_by',
  'deleted_at',
  'name_ar_normalized',
])

// Friendlier Arabic labels for common fields.
const fieldLabel: Record<string, string> = {
  home_score: 'نتيجة المضيف',
  away_score: 'نتيجة الضيف',
  status: 'الحالة',
  verification_status: 'حالة التوثيق',
  match_date: 'التاريخ',
  notes: 'ملاحظات',
  stage: 'المرحلة',
  name_ar: 'الاسم',
  name_en: 'الاسم بالإنجليزية',
}

function diff(row: AuditRow): { label: string; from: string; to: string }[] {
  if (row.action !== 'UPDATE' || !row.old_data || !row.new_data) return []
  const out: { label: string; from: string; to: string }[] = []
  for (const key of Object.keys(row.new_data)) {
    if (skip.has(key)) continue
    const a = row.old_data[key]
    const b = row.new_data[key]
    if (JSON.stringify(a) === JSON.stringify(b)) continue
    out.push({
      label: fieldLabel[key] ?? key,
      from: a == null || a === '' ? '—' : String(a),
      to: b == null || b === '' ? '—' : String(b),
    })
  }
  return out
}

export function AuditTimeline({
  table,
  rowId,
}: {
  table: string
  rowId: string
}) {
  const qc = useQueryClient()
  const { isEditor } = useAuth()
  const [confirm, setConfirm] = useState<number | null>(null)
  // Restore = put back the old values of the fields this update changed.
  const restore = useMutation({
    mutationFn: async (r: AuditRow) => {
      if (!r.old_data || !r.new_data) return
      const payload: Record<string, unknown> = {}
      for (const key of Object.keys(r.new_data)) {
        if (skip.has(key)) continue
        if (JSON.stringify(r.old_data[key]) !== JSON.stringify(r.new_data[key]))
          payload[key] = r.old_data[key] ?? null
      }
      if (Object.keys(payload).length === 0) return
      const { error } = await supabase
        .from(table)
        .update(payload)
        .eq('id', rowId)
      if (error) throw error
    },
    onSuccess: () => {
      setConfirm(null)
      qc.invalidateQueries()
    },
  })
  const { data, isLoading } = useQuery({
    queryKey: ['audit', table, rowId],
    queryFn: async () => {
      const { data: rows } = await supabase
        .from('audit_log')
        .select('id, action, old_data, new_data, changed_by, changed_at')
        .eq('table_name', table)
        .eq('row_id', rowId)
        .order('changed_at', { ascending: false })
        .limit(50)
      const ids = [
        ...new Set(
          ((rows ?? []) as AuditRow[])
            .map((r) => r.changed_by)
            .filter(Boolean) as string[],
        ),
      ]
      let names = new Map<string, string>()
      if (ids.length) {
        const { data: profiles } = await supabase
          .from('profiles')
          .select('id, display_name')
          .in('id', ids)
        names = new Map(
          (profiles ?? []).map((p: any) => [p.id, p.display_name ?? 'محرّر']),
        )
      }
      return { rows: (rows ?? []) as AuditRow[], names }
    },
  })

  if (isLoading) return null
  const rows = data?.rows ?? []
  if (rows.length === 0)
    return <p className="text-xs text-zinc-400">لا سجل تغييرات بعد.</p>

  return (
    <ul className="flex flex-col gap-3 text-sm">
      {rows.map((r) => {
        const changes = diff(r)
        return (
          <li key={r.id} className="border-r-2 border-zinc-200 pe-3">
            <div className="flex items-center gap-2 text-xs text-zinc-500">
              <span className="font-medium text-zinc-700">
                {actionLabel[r.action] ?? r.action}
              </span>
              <span className="ltr-nums">
                {new Date(r.changed_at).toLocaleString('ar')}
              </span>
              {r.changed_by && data?.names.get(r.changed_by) && (
                <span>· {data.names.get(r.changed_by)}</span>
              )}
            </div>
            {changes.length > 0 && isEditor && (
              <div className="mt-1 flex items-center gap-2 text-xs">
                {confirm === r.id ? (
                  <>
                    <button
                      type="button"
                      onClick={() => restore.mutate(r)}
                      disabled={restore.isPending}
                      className="rounded bg-brand-600 px-2 py-0.5 font-medium text-white"
                    >
                      تأكيد استعادة القيم السابقة
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirm(null)}
                      className="text-zinc-500"
                    >
                      إلغاء
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirm(r.id)}
                    className="text-brand-700 hover:underline"
                  >
                    استعادة ما قبل هذا التعديل
                  </button>
                )}
                {restore.error && confirm === r.id && (
                  <span className="text-red-600">
                    {String((restore.error as Error).message)}
                  </span>
                )}
              </div>
            )}
            {changes.length > 0 && (
              <ul className="mt-1 flex flex-col gap-0.5 text-xs text-zinc-600">
                {changes.map((c, i) => (
                  <li key={i}>
                    {c.label}: <span className="text-zinc-400">{c.from}</span> ←{' '}
                    <span className="font-medium text-zinc-800">{c.to}</span>
                  </li>
                ))}
              </ul>
            )}
          </li>
        )
      })}
    </ul>
  )
}
