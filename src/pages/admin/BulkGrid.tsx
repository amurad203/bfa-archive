// Grid entry for bulk matches (Phase 2 brief §1.4): type or paste rows from
// Excel, or open a CSV / Excel file; "match and preview" turns rows whose
// names all match into matches in the list below. Rows with problems stay
// here with the problem cells marked, so nothing typed is lost.
import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { fetchAll } from '@/lib/stats'
import { parseCsv } from '@/lib/csv'
import { excelSerialToDate, readXlsx } from '@/lib/xlsx'
import {
  GRID_COLUMNS,
  buildIndex,
  emptyGridRow,
  headerMap,
  parseTsv,
  pasteInto,
  resolveGridRow,
  type GridKey,
  type GridRow,
  type Indexes,
} from '@/lib/gridEntry'
import type { BulkRow } from '@/lib/bulkMatches'
import { Button, Card, Spinner } from '@/components/ui'

type Named = { id: string } & Record<string, unknown>
const names = (r: Named, cols: string[]) =>
  cols.flatMap((c) => {
    const v = r[c]
    return Array.isArray(v) ? (v as string[]) : [v as string | null]
  })

/** Every name the archive knows for teams, competitions, seasons, stadiums, sources. */
function useIndexes() {
  return useQuery({
    queryKey: ['grid-name-index'],
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<Indexes> => {
      const [teams, history, comps, seasons, stadiums, sources] =
        await Promise.all([
          fetchAll<Named>(() =>
            supabase
              .from('teams')
              .select('id, name_ar, name_en, short_name_ar'),
          ),
          fetchAll<Named>(() =>
            supabase
              .from('team_name_history')
              .select('id, team_id, name_ar, name_en'),
          ),
          fetchAll<Named>(() =>
            supabase
              .from('competitions')
              .select('id, name_ar, name_en, former_names'),
          ),
          fetchAll<Named>(() => supabase.from('seasons').select('id, label')),
          fetchAll<Named>(() =>
            supabase
              .from('stadiums')
              .select('id, name_ar, name_en, former_names'),
          ),
          fetchAll<Named>(() => supabase.from('sources').select('id, title')),
        ])
      const former = new Map<string, (string | null)[]>()
      for (const h of history) {
        const t = h.team_id as string
        former.set(t, [
          ...(former.get(t) ?? []),
          h.name_ar as string,
          h.name_en as string | null,
        ])
      }
      return {
        teams: buildIndex(
          teams.map((t) => ({
            id: t.id,
            names: [
              ...names(t, ['name_ar', 'name_en', 'short_name_ar']),
              ...(former.get(t.id) ?? []),
            ],
          })),
        ),
        competitions: buildIndex(
          comps.map((c) => ({
            id: c.id,
            names: names(c, ['name_ar', 'name_en', 'former_names']),
          })),
        ),
        seasons: buildIndex(
          seasons.map((s) => ({ id: s.id, names: [s.label as string] })),
        ),
        stadiums: buildIndex(
          stadiums.map((s) => ({
            id: s.id,
            names: names(s, ['name_ar', 'name_en', 'former_names']),
          })),
        ),
        sources: buildIndex(
          sources.map((s) => ({ id: s.id, names: [s.title as string] })),
        ),
      }
    },
  })
}

export function BulkGrid({
  rows,
  onRowsChange,
  onResolved,
}: {
  rows: GridRow[]
  onRowsChange: (rows: GridRow[]) => void
  onResolved: (rows: BulkRow[]) => void
}) {
  const ix = useIndexes()
  const [errors, setErrors] = useState<
    Record<string, Partial<Record<GridKey, string>>>
  >({})
  const [note, setNote] = useState<string | null>(null)
  const tableRef = useRef<HTMLTableElement>(null)

  const setCell = (ri: number, key: GridKey, v: string) => {
    const next = rows.map((r, i) => (i === ri ? { ...r, [key]: v } : r))
    onRowsChange(next)
    const rk = rows[ri].key
    if (errors[rk]?.[key]) {
      const { [key]: _gone, ...rest } = errors[rk]!
      void _gone
      setErrors({ ...errors, [rk]: rest })
    }
  }
  const focusCell = (ri: number, ci: number) =>
    requestAnimationFrame(() =>
      tableRef.current
        ?.querySelector<HTMLInputElement>(
          `input[data-r="${ri}"][data-c="${ci}"]`,
        )
        ?.focus(),
    )
  const onKey = (e: React.KeyboardEvent, ri: number, ci: number) => {
    if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault()
      if (ri === rows.length - 1) onRowsChange([...rows, emptyGridRow()])
      focusCell(ri + 1, ci)
    } else if (e.key === 'ArrowUp' && ri > 0) {
      e.preventDefault()
      focusCell(ri - 1, ci)
    }
  }
  const onPaste = (e: React.ClipboardEvent, ri: number, ci: number) => {
    const text = e.clipboardData.getData('text/plain')
    // A single value pastes normally; a block from Excel fills the grid.
    if (!/[\t\n]/.test(text.trim())) return
    e.preventDefault()
    const block = parseTsv(text)
    onRowsChange(pasteInto(rows, block, ri, ci))
    setNote(`لُصق ${block.length} صف`)
  }
  const openFile = async (file: File) => {
    try {
      const table = /\.xlsx$/i.test(file.name)
        ? await readXlsx(await file.arrayBuffer())
        : parseCsv(await file.text())
      if (table.length === 0) return
      const map = headerMap(table[0])
      // With a header row, columns go by name; otherwise in grid order.
      const body = map.size ? table.slice(1) : table
      const fresh = body.map((cells) => {
        const g = emptyGridRow()
        cells.forEach((v, i) => {
          const key = map.size ? map.get(i) : GRID_COLUMNS[i]?.key
          if (!key) return
          const text = String(v ?? '').trim()
          // Excel stores dates as day numbers: show them as dates.
          g[key] = key === 'date' ? (excelSerialToDate(text) ?? text) : text
        })
        return g
      })
      const kept = rows.filter((r) => GRID_COLUMNS.some((c) => r[c.key].trim()))
      onRowsChange([...kept, ...fresh])
      setNote(`أُضيف ${fresh.length} صف من الملف`)
    } catch (err) {
      setNote(`تعذّرت قراءة الملف: ${(err as Error).message}`)
    }
  }
  const resolve = () => {
    if (!ix.data) return
    const nextErrors: typeof errors = {}
    const ok: BulkRow[] = []
    const remaining: GridRow[] = []
    for (const g of rows) {
      if (!GRID_COLUMNS.some((c) => g[c.key].trim())) continue
      const r = resolveGridRow(g, ix.data, crypto.randomUUID())
      if (r.row) ok.push(r.row)
      else {
        remaining.push(g)
        nextErrors[g.key] = r.errors
      }
    }
    setErrors(nextErrors)
    onRowsChange(
      remaining.length ? remaining : [emptyGridRow(), emptyGridRow()],
    )
    if (ok.length) onResolved(ok)
    setNote(
      `${ok.length} صف جاهز نُقل إلى قائمة المباريات أدناه للمراجعة والحفظ` +
        (remaining.length ? ` · ${remaining.length} بحاجة إلى تصحيح` : ''),
    )
  }

  if (ix.isLoading) return <Spinner label="جارٍ تحميل أسماء الأرشيف…" />
  return (
    <Card className="flex flex-col gap-3">
      <div>
        <h2 className="font-bold text-zinc-700">إدخال جدولي</h2>
        <p className="text-xs text-ink-soft">
          اكتب أو الصق صفوفًا من Excel (حدّد الخانة الأولى ثم الصق)، أو افتح ملف
          CSV أو Excel بعناوين الأعمدة نفسها. الخانة الفارغة تأخذ المعلومة
          المشتركة. التاريخ بصيغة يوم/شهر/سنة أو سنة-شهر-يوم، ويمكن كتابة
          النتيجة «2-1» في خانة واحدة. الأسماء تُطابق مع الأسماء البديلة
          والسابقة.
        </p>
      </div>
      <div className="overflow-x-auto rounded-lg border border-line">
        <table ref={tableRef} className="border-collapse text-xs">
          <thead className="bg-ground text-ink-soft">
            <tr>
              <th className="px-1 py-1.5">#</th>
              {GRID_COLUMNS.map((c) => (
                <th
                  key={c.key}
                  className="px-1 py-1.5 text-start font-medium"
                  style={{ minWidth: c.width }}
                >
                  {c.label}
                </th>
              ))}
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, ri) => (
              <tr key={r.key} className="border-t border-line">
                <td className="ltr-nums px-1 text-center text-ink-soft">
                  {ri + 1}
                </td>
                {GRID_COLUMNS.map((c, ci) => {
                  const err = errors[r.key]?.[c.key]
                  return (
                    <td key={c.key} className="p-0.5">
                      <input
                        data-r={ri}
                        data-c={ci}
                        value={r[c.key]}
                        onChange={(e) => setCell(ri, c.key, e.target.value)}
                        onKeyDown={(e) => onKey(e, ri, ci)}
                        onPaste={(e) => onPaste(e, ri, ci)}
                        title={err}
                        aria-label={`${c.label} — السطر ${ri + 1}`}
                        aria-invalid={!!err}
                        dir={
                          ['date', 'hs', 'as', 'season'].includes(c.key)
                            ? 'ltr'
                            : 'rtl'
                        }
                        className={`w-full rounded border bg-white px-1.5 py-1 text-ink outline-none focus:border-brand-500 ${err ? 'border-red-400 bg-red-50' : 'border-transparent'}`}
                      />
                    </td>
                  )
                })}
                <td className="px-1">
                  <button
                    type="button"
                    onClick={() =>
                      onRowsChange(rows.filter((x) => x.key !== r.key))
                    }
                    className="text-red-600"
                    aria-label={`حذف السطر ${ri + 1}`}
                  >
                    ✕
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {Object.keys(errors).length > 0 && (
        <ul className="flex flex-col gap-0.5 text-xs text-red-700">
          {rows.map((r, ri) =>
            errors[r.key] && Object.keys(errors[r.key]!).length ? (
              <li key={r.key}>
                السطر <span className="ltr-nums">{ri + 1}</span>:{' '}
                {Object.entries(errors[r.key]!)
                  .map(
                    ([k, m]) =>
                      `${GRID_COLUMNS.find((c) => c.key === k)?.label} — ${m}`,
                  )
                  .join(' · ')}
              </li>
            ) : null,
          )}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" onClick={resolve}>
          مطابقة ومعاينة
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={() =>
            onRowsChange([...rows, ...Array.from({ length: 10 }, emptyGridRow)])
          }
        >
          + 10 صفوف
        </Button>
        <label className="inline-flex min-h-9 cursor-pointer items-center rounded-lg border border-line px-3 text-sm text-ink hover:bg-ground">
          فتح ملف CSV / Excel
          <input
            type="file"
            accept=".csv,text/csv,.xlsx"
            className="sr-only"
            onChange={(e) => {
              if (e.target.files?.[0]) openFile(e.target.files[0])
              e.target.value = ''
            }}
          />
        </label>
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            onRowsChange([emptyGridRow(), emptyGridRow(), emptyGridRow()])
            setErrors({})
            setNote(null)
          }}
        >
          مسح الجدول
        </Button>
        {note && <span className="text-xs text-ink">{note}</span>}
      </div>
    </Card>
  )
}
