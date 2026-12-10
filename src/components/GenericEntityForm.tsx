import { useEffect, useState, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { CountryPicker } from './CountryPicker'
import { Button, Card, Field, Input, Select, Spinner, Textarea } from './ui'
import { ImageUpload } from './ImageUpload'
import { DuplicateWarning } from './DuplicateWarning'
import { AuditTimeline } from './AuditTimeline'
import { Combobox } from './Combobox'
import { usePlayers, useSources } from '@/lib/refData'
import {
  BIRTH,
  DEATH,
  EMPTY,
  readPartial,
  validatePartial,
  writePartial,
  type DateCols,
  type PartialDate,
  type Precision,
} from '@/lib/partialDate'
import { PartialDateInput } from './PartialDateInput'

function SourcePick({
  value,
  onChange,
}: {
  value: string
  onChange: (v: string) => void
}) {
  const sources = useSources()
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">—</option>
      {(sources.data ?? []).map((s) => (
        <option key={s.id} value={s.id}>
          {s.title}
        </option>
      ))}
    </Select>
  )
}

const PARTIAL_COLS: Record<'birth' | 'death', DateCols> = {
  birth: BIRTH,
  death: DEATH,
}
const parsePd = (s: string | undefined): PartialDate => {
  try {
    return s ? (JSON.parse(s) as PartialDate) : EMPTY
  } catch {
    return EMPTY
  }
}

function PlayerPick({
  value,
  onChange,
}: {
  value: string | null
  onChange: (v: string | null) => void
}) {
  const players = usePlayers()
  return (
    <Combobox
      options={(players.data ?? []).map(
        (p: { id: string; name_ar: string }) => ({
          id: p.id,
          label: p.name_ar,
        }),
      )}
      value={value}
      onChange={onChange}
      placeholder="ابحث عن اللاعب…"
    />
  )
}

export type FieldDef = {
  name: string
  label: string
  type:
    | 'text'
    | 'textarea'
    | 'number'
    | 'select'
    | 'country'
    | 'date'
    | 'image'
    /** text[] column, typed as comma-separated values. */
    | 'list'
    /** uuid of a player, picked by name. */
    | 'player'
    /** A partial historical date stored across several columns (0025). */
    | 'partialDate'
    /** uuid of a source, picked from the sources list. */
    | 'source'
  required?: boolean
  hint?: string
  dir?: 'rtl' | 'ltr'
  options?: { value: string; label: string }[]
  /** Storage folder for image fields. */
  folder?: string
  /** Full width even in a 2-col grid. */
  full?: boolean
  /** If set, render a section heading BEFORE this field. */
  section?: string
  /**
   * If set, the field is hidden by default behind a checkbox with this label.
   * Ticking the checkbox reveals the actual field. Auto-shown when the record
   * being edited already has a value.
   */
  revealLabel?: string
  /** partialDate fields: which date (columns) and the precisions offered. */
  partial?: 'birth' | 'death'
  precisions?: Precision[]
}

interface Props {
  table: string
  listKey: string
  listPath: string
  titleNew: string
  titleEdit: string
  fields: FieldDef[]
  /** Column used as the delete-confirm display name. */
  nameField: string
  /** Field to run duplicate detection on (needs a name_ar_normalized column). */
  dedupeField?: string
  /** Detail path base for duplicate matches (e.g. "/players"). */
  dedupeLink?: string
  /** Show a change-history timeline (table must have an audit trigger). */
  audited?: boolean
  /** Extra editors shown under the form once the record exists. */
  extra?: (id: string) => ReactNode
}

export function GenericEntityForm({
  table,
  listKey,
  listPath,
  titleNew,
  titleEdit,
  fields,
  nameField,
  dedupeField,
  dedupeLink,
  audited,
  extra,
}: Props) {
  const { id } = useParams()
  const isEdit = Boolean(id)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [values, setValues] = useState<Record<string, string>>({})
  const [revealed, setRevealed] = useState<Record<string, boolean>>({})
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const { data: existing, isLoading } = useQuery({
    queryKey: [listKey, id],
    enabled: isEdit,
    queryFn: async () => {
      const { data, error } = await supabase
        .from(table)
        .select('*')
        .eq('id', id!)
        .single()
      if (error) throw error
      return data as Record<string, unknown>
    },
  })

  useEffect(() => {
    if (existing) {
      const next: Record<string, string> = {}
      const nextRevealed: Record<string, boolean> = {}
      for (const f of fields) {
        const v = existing[f.name]
        const pd =
          f.type === 'partialDate'
            ? readPartial(existing, PARTIAL_COLS[f.partial ?? 'birth'])
            : null
        const str = pd
          ? pd.precision
            ? JSON.stringify(pd)
            : ''
          : v == null
            ? ''
            : Array.isArray(v)
              ? v.join('، ')
              : String(v)
        next[f.name] = str
        // Auto-reveal any conditional field that already carries a value.
        if (f.revealLabel && str !== '') nextRevealed[f.name] = true
      }
      setValues(next)
      setRevealed(nextRevealed)
    } else if (!isEdit) {
      // Defaults for a new row.
      const next: Record<string, string> = {}
      for (const f of fields) {
        // Fields behind a checkbox (e.g. second nationality) start empty.
        next[f.name] = f.type === 'country' && !f.revealLabel ? 'BH' : ''
      }
      setValues(next)
    }
  }, [existing, isEdit]) // eslint-disable-line react-hooks/exhaustive-deps

  const save = useMutation({
    mutationFn: async () => {
      for (const f of fields) {
        if (f.required && !values[f.name]?.trim()) {
          throw new Error(`${f.label} مطلوب`)
        }
      }
      const payload: Record<string, unknown> = {}
      for (const f of fields) {
        if (f.type === 'partialDate') {
          // A hidden (unrevealed) date is saved as not entered.
          const pd =
            f.revealLabel && !revealed[f.name] ? EMPTY : parsePd(values[f.name])
          const problem = validatePartial(pd)
          if (problem) throw new Error(`${f.label}: ${problem}`)
          Object.assign(
            payload,
            writePartial(pd, PARTIAL_COLS[f.partial ?? 'birth']),
          )
          continue
        }
        // A field left hidden behind its checkbox is saved as empty.
        const raw =
          f.revealLabel && !revealed[f.name]
            ? ''
            : (values[f.name]?.trim() ?? '')
        payload[f.name] =
          f.type === 'list'
            ? raw
                .split(/[,،\n]/)
                .map((x) => x.trim())
                .filter(Boolean)
            : raw === ''
              ? null
              : f.type === 'number'
                ? Number(raw)
                : raw
      }
      if (isEdit) {
        const { error } = await supabase
          .from(table)
          .update(payload)
          .eq('id', id!)
        if (error) throw error
      } else {
        const { error } = await supabase.from(table).insert(payload)
        if (error) throw error
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [listKey] })
      navigate(listPath)
    },
    onError: (e) => setError((e as Error).message),
  })

  const remove = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from(table).delete().eq('id', id!)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [listKey] })
      navigate(listPath)
    },
    onError: (e) => setError((e as Error).message),
  })

  if (isEdit && isLoading) return <Spinner />

  function set(name: string, v: string) {
    setValues((prev) => ({ ...prev, [name]: v }))
  }

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-4 text-xl font-bold text-zinc-800">
        {isEdit ? titleEdit : titleNew}
      </h1>
      <Card>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            setError(null)
            save.mutate()
          }}
          className="grid grid-cols-1 gap-4 sm:grid-cols-2"
        >
          {fields.flatMap((f) => {
            const nodes: React.ReactNode[] = []
            if (f.section) {
              nodes.push(
                <div
                  key={`sec-${f.name}`}
                  className="mt-1 border-b border-line pb-1 sm:col-span-2"
                >
                  <h3 className="text-[11px] font-bold uppercase tracking-wide text-ink-soft">
                    {f.section}
                  </h3>
                </div>,
              )
            }
            // Conditional field: show only the reveal checkbox until it's ticked.
            if (f.revealLabel && !revealed[f.name]) {
              nodes.push(
                <div key={f.name} className={f.full ? 'sm:col-span-2' : ''}>
                  <label className="flex min-h-11 items-center gap-2 rounded-lg border border-dashed border-line bg-ground/50 px-3 text-sm text-ink-soft hover:text-ink">
                    <input
                      type="checkbox"
                      className="size-4"
                      onChange={(e) => {
                        if (e.target.checked)
                          setRevealed((r) => ({ ...r, [f.name]: true }))
                      }}
                    />
                    {f.revealLabel}
                  </label>
                </div>,
              )
              return nodes
            }
            nodes.push(
              <div key={f.name} className={f.full ? 'sm:col-span-2' : ''}>
                <Field label={f.label} required={f.required} hint={f.hint}>
                  {f.type === 'image' ? (
                    <ImageUpload
                      value={values[f.name] || null}
                      onChange={(v) => set(f.name, v ?? '')}
                      folder={f.folder ?? 'misc'}
                      label={f.label}
                    />
                  ) : f.type === 'textarea' ? (
                    <Textarea
                      value={values[f.name] ?? ''}
                      onChange={(e) => set(f.name, e.target.value)}
                    />
                  ) : f.type === 'select' ? (
                    <Select
                      value={values[f.name] ?? ''}
                      onChange={(e) => set(f.name, e.target.value)}
                    >
                      <option value="">—</option>
                      {f.options?.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </Select>
                  ) : f.type === 'partialDate' ? (
                    <PartialDateInput
                      label={f.label}
                      value={parsePd(values[f.name])}
                      onChange={(pd) => set(f.name, JSON.stringify(pd))}
                      precisions={f.precisions}
                    />
                  ) : f.type === 'source' ? (
                    <SourcePick
                      value={values[f.name] ?? ''}
                      onChange={(v) => set(f.name, v)}
                    />
                  ) : f.type === 'player' ? (
                    <PlayerPick
                      value={values[f.name] || null}
                      onChange={(v) => set(f.name, v ?? '')}
                    />
                  ) : f.type === 'country' ? (
                    <CountryPicker
                      value={values[f.name] || null}
                      onChange={(code) => set(f.name, code ?? '')}
                    />
                  ) : (
                    <Input
                      type={
                        f.type === 'number'
                          ? 'number'
                          : f.type === 'date'
                            ? 'date'
                            : 'text'
                      }
                      dir={
                        f.dir ??
                        (f.type === 'number' || f.type === 'date'
                          ? 'ltr'
                          : undefined)
                      }
                      step={f.type === 'number' ? 'any' : undefined}
                      value={values[f.name] ?? ''}
                      onChange={(e) => set(f.name, e.target.value)}
                    />
                  )}
                </Field>
                {f.name === dedupeField && (
                  <div className="mt-1">
                    <DuplicateWarning
                      table={table}
                      value={values[f.name] ?? ''}
                      excludeId={id}
                      linkBase={dedupeLink}
                    />
                  </div>
                )}
              </div>,
            )
            return nodes
          })}

          {error && (
            <p className="text-sm text-red-600 sm:col-span-2">{error}</p>
          )}

          <div className="flex items-center justify-between pt-2 sm:col-span-2">
            <div className="flex gap-2">
              <Button type="submit" disabled={save.isPending}>
                {save.isPending ? 'جارٍ الحفظ…' : 'حفظ'}
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => navigate(listPath)}
              >
                إلغاء
              </Button>
            </div>
            {isEdit && (
              <Button
                type="button"
                variant="danger"
                onClick={() => setConfirmDelete(true)}
              >
                حذف
              </Button>
            )}
          </div>
        </form>
      </Card>

      {extra && isEdit && id && extra(id)}

      {audited && isEdit && id && (
        <Card className="mt-4">
          <h2 className="mb-3 font-bold text-zinc-700">سجل التغييرات</h2>
          <AuditTimeline table={table} rowId={id} />
        </Card>
      )}

      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <Card className="w-full max-w-sm">
            <h2 className="text-lg font-bold text-zinc-800">تأكيد الحذف</h2>
            <p className="mt-2 text-sm text-zinc-600">
              هل تريد حذف «{values[nameField]}»؟
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() => setConfirmDelete(false)}
              >
                إلغاء
              </Button>
              <Button
                variant="danger"
                onClick={() => remove.mutate()}
                disabled={remove.isPending}
              >
                {remove.isPending ? 'جارٍ الحذف…' : 'حذف نهائي'}
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  )
}
