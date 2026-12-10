// Full backup download and non-destructive restore (admin brief §27).
import { useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/lib/auth'
import {
  BACKUP_TABLES,
  TABLE_LABELS,
  buildBackup,
  changedFields,
  diffTable,
  pkOf,
  restoreRows,
  validateBackup,
  type Backup,
  type BackupTable,
  type RestoreResult,
  type Row,
  type TableDiff,
} from '@/lib/backup'
import { Button, Card, EmptyState, Spinner } from '@/components/ui'

const rowName = (r: Row) =>
  String(r.name_ar ?? r.label ?? r.title ?? r.match_date ?? r.id ?? '').slice(
    0,
    60,
  )

function download(backup: Backup) {
  const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `bfa-backup-${backup.created_at.slice(0, 10)}.json`
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

export function BackupPage() {
  const { role } = useAuth()
  if (role !== 'admin')
    return <EmptyState title="النسخ الاحتياطي والاستعادة متاحان للمشرف فقط" />
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-bold text-zinc-800">
        النسخ الاحتياطي والاستعادة
      </h1>
      <BackupCard />
      <RestoreCard />
    </div>
  )
}

function BackupCard() {
  const [busy, setBusy] = useState<string | null>(null)
  const [done, setDone] = useState<Backup | null>(null)
  const [error, setError] = useState<string | null>(null)
  const run = async () => {
    setError(null)
    setDone(null)
    try {
      const b = await buildBackup((t) =>
        setBusy(TABLE_LABELS[t as BackupTable]),
      )
      download(b)
      setDone(b)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(null)
    }
  }
  const total = done ? Object.values(done.counts).reduce((a, b) => a + b, 0) : 0
  return (
    <Card className="flex flex-col gap-3">
      <h2 className="font-bold text-zinc-700">نسخة احتياطية كاملة</h2>
      <p className="text-xs text-ink-soft">
        ملف واحد (JSON) يحتوي كل جداول الأرشيف بكل صفوفها، بما فيها السجلات
        المحذوفة حذفًا مؤقتًا. لا يشمل ملفات الصور نفسها (تبقى في مخزن الملفات)
        ولا حسابات المستخدمين. احفظ الملف في مكان آمن.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" onClick={run} disabled={!!busy}>
          {busy ? `جارٍ القراءة: ${busy}…` : 'تنزيل نسخة احتياطية'}
        </Button>
        {done && (
          <span className="text-sm text-emerald-700">
            تم: <span className="ltr-nums">{total}</span> صف من{' '}
            <span className="ltr-nums">{Object.keys(done.counts).length}</span>{' '}
            جدولًا.
          </span>
        )}
        {error && <span className="text-sm text-red-600">{error}</span>}
      </div>
    </Card>
  )
}

type Pick = { missing: boolean; changed: boolean }

function RestoreCard() {
  const qc = useQueryClient()
  const [backup, setBackup] = useState<Backup | null>(null)
  const [diffs, setDiffs] = useState<TableDiff[] | null>(null)
  const [columns, setColumns] = useState<Map<string, Set<string> | null>>(
    new Map(),
  )
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pick, setPick] = useState<Record<string, Pick>>({})
  const [open, setOpen] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [results, setResults] = useState<RestoreResult[] | null>(null)

  const onFile = async (file: File) => {
    setError(null)
    setDiffs(null)
    setResults(null)
    setConfirming(false)
    let parsed: unknown
    try {
      parsed = JSON.parse(await file.text())
    } catch {
      setError('تعذّرت قراءة الملف — ليس ملف JSON صالحًا.')
      return
    }
    const problem = validateBackup(parsed)
    if (problem) {
      setError(problem)
      return
    }
    const b = parsed as Backup
    setBackup(b)
    try {
      const current = await buildBackup((t) =>
        setBusy(TABLE_LABELS[t as BackupTable]),
      )
      const ds: TableDiff[] = []
      const cols = new Map<string, Set<string> | null>()
      for (const t of BACKUP_TABLES) {
        const now = current.tables[t] ?? []
        cols.set(t, now.length ? new Set(Object.keys(now[0])) : null)
        if (!b.tables[t]) continue
        ds.push(diffTable(t, b.tables[t]!, now))
      }
      setColumns(cols)
      setDiffs(ds)
      setPick({})
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const plan = useMemo(
    () =>
      (diffs ?? [])
        .map((d) => ({
          table: d.table,
          columns: columns.get(d.table) ?? null,
          rows: [
            ...(pick[d.table]?.missing ? d.missing : []),
            ...(pick[d.table]?.changed ? d.changed.map((c) => c.backup) : []),
          ],
        }))
        .filter((p) => p.rows.length > 0),
    [diffs, pick, columns],
  )
  const planCount = plan.reduce((s, p) => s + p.rows.length, 0)

  const restore = async () => {
    setError(null)
    try {
      const r = await restoreRows(plan, (t) =>
        setBusy(TABLE_LABELS[t as BackupTable]),
      )
      setResults(r)
      setDiffs(null)
      setConfirming(false)
      qc.invalidateQueries()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const toggle = (t: string, k: keyof Pick, v: boolean) =>
    setPick({
      ...pick,
      [t]: { ...(pick[t] ?? { missing: false, changed: false }), [k]: v },
    })
  const differing = (diffs ?? []).filter(
    (d) => d.missing.length || d.changed.length || d.added,
  )

  return (
    <Card className="flex flex-col gap-3">
      <h2 className="font-bold text-zinc-700">الاستعادة من نسخة احتياطية</h2>
      <p className="text-xs text-ink-soft">
        تُقارَن النسخة بالبيانات الحالية جدولًا جدولًا. يمكنك إعادة الصفوف
        المحذوفة منذ النسخة، أو إرجاع القيم السابقة للصفوف المعدّلة. الاستعادة
        لا تحذف شيئًا أبدًا: ما أضيف بعد النسخة يبقى كما هو، وكل صف مستعاد
        يُسجَّل في سجل التعديلات.
      </p>
      <input
        type="file"
        accept=".json,application/json"
        onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])}
        className="text-sm"
        aria-label="ملف النسخة الاحتياطية"
      />
      {backup && (
        <p className="text-xs text-ink-soft">
          النسخة بتاريخ{' '}
          <span className="ltr-nums">
            {backup.created_at.slice(0, 16).replace('T', ' ')}
          </span>
        </p>
      )}
      {busy && <Spinner label={`جارٍ العمل: ${busy}…`} />}
      {error && <p className="text-sm text-red-600">{error}</p>}

      {diffs && !busy && (
        <>
          {differing.length === 0 ? (
            <EmptyState title="البيانات الحالية مطابقة للنسخة الاحتياطية" />
          ) : (
            <div className="overflow-x-auto rounded-lg border border-line">
              <table className="w-full text-sm">
                <thead className="bg-ground text-[11px] text-ink-soft">
                  <tr>
                    <th className="px-2 py-1.5 text-start">الجدول</th>
                    <th className="px-2 py-1.5">محذوف منذ النسخة</th>
                    <th className="px-2 py-1.5">معدّل منذ النسخة</th>
                    <th className="px-2 py-1.5">مضاف بعد النسخة</th>
                    <th className="px-2 py-1.5" />
                  </tr>
                </thead>
                <tbody>
                  {differing.map((d) => (
                    <DiffRow
                      key={d.table}
                      d={d}
                      pick={pick[d.table]}
                      onToggle={toggle}
                      open={open === d.table}
                      onOpen={() => setOpen(open === d.table ? null : d.table)}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-xs text-ink-soft">
            «مضاف بعد النسخة» للعلم فقط — لا يُمس.
          </p>
          {planCount > 0 && !confirming && (
            <div>
              <Button type="button" onClick={() => setConfirming(true)}>
                مراجعة الاستعادة ({planCount} صف)
              </Button>
            </div>
          )}
          {confirming && (
            <div className="flex flex-col gap-2 rounded-lg border border-amber-300 bg-amber-50/40 p-3">
              <p className="text-sm font-bold text-ink">
                ستُكتب <span className="ltr-nums">{planCount}</span> صفًا من
                النسخة الاحتياطية:
              </p>
              <ul className="text-xs text-ink">
                {plan.map((p) => (
                  <li key={p.table}>
                    {TABLE_LABELS[p.table]}:{' '}
                    <span className="ltr-nums">{p.rows.length}</span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-ink-soft">
                الصفوف المعدّلة تعود إلى قيمها في النسخة. لن يُحذف أي صف.
              </p>
              <div className="flex gap-2">
                <Button type="button" variant="danger" onClick={restore}>
                  تأكيد الاستعادة
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setConfirming(false)}
                >
                  إلغاء
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      {results && (
        <div className="flex flex-col gap-1 text-sm">
          <p className="font-bold text-ink">نتيجة الاستعادة</p>
          {results.length === 0 && <p>لم يُختر شيء.</p>}
          {results.map((r) => (
            <div key={r.table}>
              {TABLE_LABELS[r.table]}: أعيد{' '}
              <span className="ltr-nums">{r.restored}</span>
              {r.failed.length > 0 && (
                <span className="text-red-700">
                  {' '}
                  · تعذّر <span className="ltr-nums">
                    {r.failed.length}
                  </span>:{' '}
                  {r.failed
                    .slice(0, 3)
                    .map((f) => f.message)
                    .join(' · ')}
                </span>
              )}
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}

function DiffRow({
  d,
  pick,
  onToggle,
  open,
  onOpen,
}: {
  d: TableDiff
  pick?: Pick
  onToggle: (t: string, k: keyof Pick, v: boolean) => void
  open: boolean
  onOpen: () => void
}) {
  const cell = (k: keyof Pick, n: number) => (
    <td className="px-2 py-1.5 text-center">
      {n > 0 ? (
        <label className="inline-flex items-center gap-1">
          <input
            type="checkbox"
            checked={!!pick?.[k]}
            onChange={(e) => onToggle(d.table, k, e.target.checked)}
            aria-label={`استعادة ${k === 'missing' ? 'المحذوف' : 'المعدّل'} في ${TABLE_LABELS[d.table]}`}
          />
          <span className="ltr-nums">{n}</span>
        </label>
      ) : (
        <span className="text-ink-soft">—</span>
      )}
    </td>
  )
  return (
    <>
      <tr className="border-t border-line">
        <td className="px-2 py-1.5">{TABLE_LABELS[d.table]}</td>
        {cell('missing', d.missing.length)}
        {cell('changed', d.changed.length)}
        <td className="px-2 py-1.5 text-center text-ink-soft">
          <span className="ltr-nums">{d.added || '—'}</span>
        </td>
        <td className="px-2 py-1.5 text-center">
          {(d.missing.length > 0 || d.changed.length > 0) && (
            <button
              type="button"
              onClick={onOpen}
              className="text-xs text-brand-700 hover:underline"
            >
              {open ? 'إخفاء' : 'التفاصيل'}
            </button>
          )}
        </td>
      </tr>
      {open && (
        <tr className="bg-ground/50">
          <td colSpan={5} className="px-3 py-2 text-xs">
            {d.missing.slice(0, 20).map((r) => (
              <div key={String(r[pkOf(d.table)])}>
                محذوف: {rowName(r) || String(r[pkOf(d.table)])}
              </div>
            ))}
            {d.changed.slice(0, 20).map((c) => (
              <div key={String(c.backup[pkOf(d.table)])}>
                معدّل: {rowName(c.current) || String(c.current[pkOf(d.table)])}{' '}
                —{' '}
                {changedFields(c.backup, c.current)
                  .map(
                    (f) =>
                      `${f}: ${JSON.stringify(c.current[f] ?? null)} ← ${JSON.stringify(c.backup[f] ?? null)}`,
                  )
                  .join(' · ')}
              </div>
            ))}
            {d.missing.length + d.changed.length > 40 && (
              <div className="text-ink-soft">… والمزيد</div>
            )}
          </td>
        </tr>
      )}
    </>
  )
}
