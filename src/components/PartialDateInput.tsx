// Input for a partial historical date (Phase 2 brief §3.2): pick how much of
// the date is known, and only the matching fields appear. Nothing is
// required beyond what the chosen precision needs.
import {
  ALL_PRECISIONS,
  AR_MONTHS,
  EMPTY,
  PRECISION_LABELS,
  validatePartial,
  type PartialDate,
  type Precision,
} from '@/lib/partialDate'
import { Input, Select } from './ui'

const num = (s: string) => (s.trim() === '' ? null : Number(s))

export function PartialDateInput({
  value,
  onChange,
  precisions = ALL_PRECISIONS,
  label,
}: {
  value: PartialDate
  onChange: (v: PartialDate) => void
  precisions?: Precision[]
  /** Used for the accessible names of the inner fields. */
  label: string
}) {
  const p = value.precision
  const set = (patch: Partial<PartialDate>) => onChange({ ...value, ...patch })
  // Point out a problem only once something has been typed; saving still
  // refuses an incomplete date.
  const typed =
    !!value.date ||
    value.year != null ||
    value.month != null ||
    value.yearTo != null
  const error = p && typed ? validatePartial(value) : null
  const yearInput = (
    key: 'year' | 'yearTo',
    placeholder: string,
    aria: string,
  ) => (
    <Input
      value={value[key] ?? ''}
      onChange={(e) =>
        set({ [key]: num(e.target.value.replace(/[^\d]/g, '')) })
      }
      inputMode="numeric"
      maxLength={4}
      dir="ltr"
      placeholder={placeholder}
      aria-label={`${label}: ${aria}`}
      className="w-24"
    />
  )
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={p ?? ''}
          onChange={(e) =>
            onChange({
              ...EMPTY,
              precision: (e.target.value || null) as Precision | null,
              // Keep the year when moving between year-based precisions.
              year: value.year,
            })
          }
          aria-label={`${label}: دقة التاريخ`}
          className="sm:w-40"
        >
          <option value="">— لم يُدخل —</option>
          {precisions.map((k) => (
            <option key={k} value={k}>
              {PRECISION_LABELS[k]}
            </option>
          ))}
        </Select>
        {p === 'full' && (
          <Input
            type="date"
            dir="ltr"
            value={value.date ?? ''}
            onChange={(e) => set({ date: e.target.value || null })}
            aria-label={label}
            className="sm:w-44"
          />
        )}
        {p === 'month' && (
          <>
            <Select
              value={value.month ?? ''}
              onChange={(e) => set({ month: num(e.target.value) })}
              aria-label={`${label}: الشهر`}
              className="sm:w-32"
            >
              <option value="">الشهر</option>
              {AR_MONTHS.map((m, i) => (
                <option key={m} value={i + 1}>
                  {m}
                </option>
              ))}
            </Select>
            {yearInput('year', 'السنة', 'السنة')}
          </>
        )}
        {(p === 'year' || p === 'approx_year') && (
          <>
            {p === 'approx_year' && (
              <span className="text-sm text-ink-soft">حوالي</span>
            )}
            {yearInput('year', 'السنة', 'السنة')}
          </>
        )}
        {p === 'year_range' && (
          <>
            <span className="text-sm text-ink-soft">بين</span>
            {yearInput('year', 'من', 'بداية النطاق')}
            <span className="text-sm text-ink-soft">و</span>
            {yearInput('yearTo', 'إلى', 'نهاية النطاق')}
          </>
        )}
      </div>
      {error && <span className="text-xs text-red-600">{error}</span>}
    </div>
  )
}
