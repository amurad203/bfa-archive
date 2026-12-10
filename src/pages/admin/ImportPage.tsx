// CSV import with preview and validation (admin brief §27). Rows are checked
// (required fields, dates, numbers, countries) and compared with existing
// records by normalised name before anything is written; only the rows the
// editor keeps are inserted. Accepts CSV (UTF-8) and Excel .xlsx files.
import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { normalizeAr } from '@/lib/normalize'
import { fetchAll } from '@/lib/stats'
import { parseCsv } from '@/lib/csv'
import { excelSerialToDate, readXlsx } from '@/lib/xlsx'
import {
  BIRTH,
  formatPartial,
  parsePartial,
  readPartial,
  writePartial,
} from '@/lib/partialDate'
import { Button, Card, EmptyState, Select } from '@/components/ui'

interface FieldSpec {
  name: string
  label: string
  required?: boolean
  kind?: 'date' | 'partialDate' | 'int' | 'country' | 'list' | 'enum'
  options?: string[]
}
const ENTITIES: Record<
  string,
  { label: string; table: string; fields: FieldSpec[] }
> = {
  players: {
    label: 'اللاعبون',
    table: 'players',
    fields: [
      { name: 'name_ar', label: 'الاسم بالعربية', required: true },
      { name: 'name_en', label: 'الاسم بالإنجليزية' },
      { name: 'known_as', label: 'الشهرة' },
      { name: 'alt_names', label: 'أسماء أخرى (يفصلها ؛)', kind: 'list' },
      {
        name: 'nationality_country_code',
        label: 'رمز الجنسية (BH, KW…)',
        kind: 'country',
      },
      {
        name: 'date_of_birth',
        label: 'تاريخ الميلاد (كامل، شهر وسنة، سنة، حوالي، نطاق)',
        kind: 'partialDate',
      },
      { name: 'birth_place', label: 'مكان الميلاد' },
      {
        name: 'position',
        label: 'المركز (GK/DF/MF/FW)',
        kind: 'enum',
        options: ['GK', 'DF', 'MF', 'FW'],
      },
      { name: 'height_cm', label: 'الطول (سم)', kind: 'int' },
      { name: 'notes', label: 'ملاحظات' },
    ],
  },
  coaches: {
    label: 'المدربون',
    table: 'coaches',
    fields: [
      { name: 'name_ar', label: 'الاسم بالعربية', required: true },
      { name: 'name_en', label: 'الاسم بالإنجليزية' },
      {
        name: 'nationality_country_code',
        label: 'رمز الجنسية',
        kind: 'country',
      },
      {
        name: 'date_of_birth',
        label: 'تاريخ الميلاد',
        kind: 'partialDate',
      },
      { name: 'notes', label: 'ملاحظات' },
    ],
  },
  referees: {
    label: 'الحكام',
    table: 'referees',
    fields: [
      { name: 'name_ar', label: 'الاسم بالعربية', required: true },
      { name: 'name_en', label: 'الاسم بالإنجليزية' },
      {
        name: 'nationality_country_code',
        label: 'رمز الجنسية',
        kind: 'country',
      },
      {
        name: 'date_of_birth',
        label: 'تاريخ الميلاد',
        kind: 'partialDate',
      },
      { name: 'notes', label: 'ملاحظات' },
    ],
  },
  stadiums: {
    label: 'الملاعب',
    table: 'stadiums',
    fields: [
      { name: 'name_ar', label: 'الاسم بالعربية', required: true },
      { name: 'name_en', label: 'الاسم بالإنجليزية' },
      { name: 'city', label: 'المدينة' },
      { name: 'country_code', label: 'رمز الدولة', kind: 'country' },
      { name: 'capacity', label: 'السعة', kind: 'int' },
      { name: 'opened_year', label: 'سنة الافتتاح', kind: 'int' },
    ],
  },
}

interface Checked {
  line: number
  values: Record<string, unknown>
  errors: string[]
  duplicateOf: string | null
}

export function ImportPage() {
  const qc = useQueryClient()
  const [entity, setEntity] = useState<keyof typeof ENTITIES>('players')
  const spec = ENTITIES[entity]
  const [rows, setRows] = useState<string[][] | null>(null)
  const [map, setMap] = useState<Record<string, number>>({})
  const [skip, setSkip] = useState<Set<number>>(new Set())
  const [done, setDone] = useState<number | null>(null)
  const countries = useQuery({
    queryKey: ['import-countries'],
    queryFn: async () =>
      new Set(
        ((await supabase.from('countries').select('code')).data ?? []).map(
          (c: { code: string }) => c.code,
        ),
      ),
  })
  const existing = useQuery({
    queryKey: ['import-existing', spec.table],
    queryFn: async () =>
      fetchAll<{ id: string; name_ar: string }>(() =>
        supabase.from(spec.table).select('id, name_ar'),
      ),
  })
  const header = rows?.[0] ?? []
  const [fileError, setFileError] = useState<string | null>(null)
  const onFile = async (file: File) => {
    setDone(null)
    setFileError(null)
    let r: string[][]
    try {
      r = /\.xlsx$/i.test(file.name)
        ? await readXlsx(await file.arrayBuffer())
        : parseCsv(await file.text())
    } catch (e) {
      setFileError((e as Error).message)
      setRows(null)
      return
    }
    setRows(r)
    setSkip(new Set())
    // Auto-map columns whose header matches a field name or label.
    const auto: Record<string, number> = {}
    for (const f of spec.fields) {
      const i = (r[0] ?? []).findIndex((h) =>
        [f.name, f.label].some(
          (x) => normalizeAr(h).trim() === normalizeAr(x).trim(),
        ),
      )
      if (i >= 0) auto[f.name] = i
    }
    setMap(auto)
  }
  const checked: Checked[] = useMemo(() => {
    if (!rows) return []
    const names = new Map(
      (existing.data ?? []).map((e) => [normalizeAr(e.name_ar), e.name_ar]),
    )
    const seenInFile = new Set<string>()
    return rows.slice(1).map((r, idx) => {
      const values: Record<string, unknown> = {}
      const errors: string[] = []
      for (const f of spec.fields) {
        const col = map[f.name]
        let raw = col == null ? '' : (r[col] ?? '').trim()
        if (f.kind === 'partialDate') {
          // 1958 is a birth year, not an invalid date (Phase 2 §3.10).
          const pd = parsePartial(raw)
          if (!pd)
            errors.push(
              `${f.label}: صيغة غير صحيحة (مثال: 1958-05-15، 1958-05، 1958، حوالي 1958، 1957-1959)`,
            )
          else Object.assign(values, writePartial(pd, BIRTH))
          continue
        }
        // Excel keeps dates as day numbers.
        if (f.kind === 'date') raw = excelSerialToDate(raw) ?? raw
        if (!raw) {
          if (f.required) errors.push(`${f.label} مطلوب`)
          if (f.kind === 'list') values[f.name] = []
          continue
        }
        if (f.kind === 'date' && !validDate(raw))
          errors.push(`${f.label}: صيغة غير صحيحة`)
        if (f.kind === 'int' && !/^\d+$/.test(raw))
          errors.push(`${f.label}: ليس رقمًا`)
        if (
          f.kind === 'country' &&
          countries.data &&
          !countries.data.has(raw.toUpperCase())
        )
          errors.push(`${f.label}: رمز غير معروف`)
        if (f.kind === 'enum' && !f.options!.includes(raw.toUpperCase()))
          errors.push(`${f.label}: قيمة غير مسموحة`)
        values[f.name] =
          f.kind === 'int'
            ? Number(raw)
            : f.kind === 'country' || f.kind === 'enum'
              ? raw.toUpperCase()
              : f.kind === 'list'
                ? raw
                    .split(/[؛;]/)
                    .map((x) => x.trim())
                    .filter(Boolean)
                : raw
      }
      const n = normalizeAr(String(values.name_ar ?? ''))
      let duplicateOf = n && names.has(n) ? names.get(n)! : null
      if (!duplicateOf && n && seenInFile.has(n))
        duplicateOf = 'مكرر داخل الملف'
      if (n) seenInFile.add(n)
      return { line: idx + 2, values, errors, duplicateOf }
    })
  }, [rows, map, spec, existing.data, countries.data])
  const importable = checked.filter(
    (c) => c.errors.length === 0 && !c.duplicateOf && !skip.has(c.line),
  )
  const run = useMutation({
    mutationFn: async () => {
      for (let i = 0; i < importable.length; i += 100) {
        const { error } = await supabase
          .from(spec.table)
          .insert(importable.slice(i, i + 100).map((c) => c.values))
        if (error) throw error
      }
      return importable.length
    },
    onSuccess: (n) => {
      setDone(n)
      setRows(null)
      qc.invalidateQueries()
    },
  })
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-bold text-zinc-800">استيراد البيانات</h1>
      <Card className="flex flex-col gap-3">
        <p className="text-xs text-ink-soft">
          ملف Excel (.xlsx، الورقة الأولى) أو CSV بترميز UTF-8. الصف الأول
          عناوين الأعمدة. تُفحص كل الصفوف وتُقارن بالسجلات الموجودة قبل أي حفظ،
          ولا يُستورد إلا الصف السليم غير المكرر.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={entity}
            onChange={(e) => {
              setEntity(e.target.value as keyof typeof ENTITIES)
              setRows(null)
            }}
            className="sm:w-48"
          >
            {Object.entries(ENTITIES).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </Select>
          <input
            type="file"
            accept=".csv,text/csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])}
            className="text-sm"
          />
        </div>
        {fileError && <p className="text-sm text-red-600">{fileError}</p>}
        {done != null && (
          <p className="text-sm text-emerald-700">تم استيراد {done} سجل.</p>
        )}
      </Card>
      {rows && (
        <>
          <Card className="flex flex-col gap-2">
            <h2 className="font-bold text-zinc-700">مطابقة الأعمدة</h2>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {spec.fields.map((f) => (
                <label
                  key={f.name}
                  className="flex flex-col gap-1 text-xs text-ink-soft"
                >
                  {f.label}
                  {f.required && ' *'}
                  <select
                    value={map[f.name] ?? ''}
                    onChange={(e) =>
                      setMap({
                        ...map,
                        [f.name]:
                          e.target.value === ''
                            ? (undefined as unknown as number)
                            : Number(e.target.value),
                      })
                    }
                    className="min-h-9 rounded-lg border border-line bg-white px-2 text-xs text-ink"
                  >
                    <option value="">— لا يُستورد —</option>
                    {header.map((h, i) => (
                      <option key={i} value={i}>
                        {h || `عمود ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          </Card>
          <Card className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold text-zinc-700">المعاينة</h2>
              <span className="text-xs text-ink-soft">
                {checked.length} صف · سليم وجديد{' '}
                <b className="text-emerald-700">{importable.length}</b> · أخطاء{' '}
                {checked.filter((c) => c.errors.length).length} · مكرر{' '}
                {checked.filter((c) => c.duplicateOf).length}
              </span>
            </div>
            {checked.length === 0 ? (
              <EmptyState title="الملف لا يحتوي صفوف بيانات" />
            ) : (
              <div className="max-h-[480px] overflow-auto rounded-lg border border-line">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-ground">
                    <tr>
                      <th className="px-2 py-1.5">استيراد</th>
                      <th className="px-2 py-1.5">السطر</th>
                      {spec.fields
                        .filter((f) => map[f.name] != null)
                        .map((f) => (
                          <th key={f.name} className="px-2 py-1.5 text-start">
                            {f.label}
                          </th>
                        ))}
                      <th className="px-2 py-1.5 text-start">الفحص</th>
                    </tr>
                  </thead>
                  <tbody>
                    {checked.map((c) => {
                      const okRow = c.errors.length === 0 && !c.duplicateOf
                      return (
                        <tr
                          key={c.line}
                          className={`border-t border-line ${!okRow ? 'bg-red-50/50' : ''}`}
                        >
                          <td className="px-2 py-1 text-center">
                            <input
                              type="checkbox"
                              disabled={!okRow}
                              checked={okRow && !skip.has(c.line)}
                              onChange={(e) => {
                                const s = new Set(skip)
                                if (e.target.checked) s.delete(c.line)
                                else s.add(c.line)
                                setSkip(s)
                              }}
                              aria-label={`استيراد السطر ${c.line}`}
                            />
                          </td>
                          <td className="px-2 py-1 text-center">
                            <span className="ltr-nums">{c.line}</span>
                          </td>
                          {spec.fields
                            .filter((f) => map[f.name] != null)
                            .map((f) => (
                              <td key={f.name} className="px-2 py-1">
                                {f.kind === 'partialDate'
                                  ? (formatPartial(
                                      readPartial(c.values, BIRTH),
                                    ) ?? '')
                                  : Array.isArray(c.values[f.name])
                                    ? (c.values[f.name] as string[]).join('، ')
                                    : String(c.values[f.name] ?? '')}
                              </td>
                            ))}
                          <td className="px-2 py-1">
                            {okRow ? (
                              <span className="text-emerald-700">سليم</span>
                            ) : (
                              <span className="text-red-700">
                                {[
                                  ...c.errors,
                                  c.duplicateOf &&
                                    `موجود مسبقًا: ${c.duplicateOf}`,
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </span>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <div className="flex items-center gap-2">
              <Button
                type="button"
                onClick={() => run.mutate()}
                disabled={run.isPending || importable.length === 0}
              >
                استيراد {importable.length} سجل
              </Button>
              {run.error && (
                <span className="text-sm text-red-600">
                  {String((run.error as Error).message)}
                </span>
              )}
            </div>
          </Card>
        </>
      )}
    </div>
  )
}

/** yyyy-mm-dd that is a real calendar date (not 1980-13-40). */
function validDate(s: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(`${s}T12:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}
