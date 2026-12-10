// Round type and detail ("المرحلة"): league round, group, knockout round
// and leg, or free text. Shared by the match form and bulk entry.
import {
  GROUP_LETTERS,
  KO_ROUNDS,
  LEGS,
  STAGE_TYPES,
  buildStage,
  emptyStage,
  type StageParts,
  type StageType,
} from '@/lib/stage'
import { Field, Input, Select } from './ui'

export function StageFields({
  value,
  onChange,
}: {
  value: StageParts
  onChange: (v: StageParts) => void
}) {
  const set = (u: Partial<StageParts>) => onChange({ ...value, ...u })
  const saved = buildStage(value)
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Field label="نوع الدور">
        <Select
          value={value.type}
          onChange={(e) => onChange(emptyStage(e.target.value as StageType))}
        >
          <option value="">—</option>
          {STAGE_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field
        label={
          value.type === 'league'
            ? 'الجولة'
            : value.type === 'groups'
              ? 'المجموعة'
              : value.type === 'knockout'
                ? 'الدور'
                : 'المرحلة'
        }
        hint={saved ? `تُحفظ: ${saved}` : undefined}
      >
        {value.type === 'league' ? (
          <Input
            type="number"
            min={1}
            dir="ltr"
            placeholder="مثال: 2"
            value={value.round}
            onChange={(e) => set({ round: e.target.value })}
          />
        ) : value.type === 'groups' ? (
          <Select
            value={value.group}
            onChange={(e) => set({ group: e.target.value })}
          >
            <option value="">اختر المجموعة…</option>
            {GROUP_LETTERS.map((g) => (
              <option key={g} value={g}>
                مجموعة ({g})
              </option>
            ))}
          </Select>
        ) : value.type === 'knockout' ? (
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <Select
              value={value.ko}
              onChange={(e) => set({ ko: e.target.value })}
            >
              <option value="">اختر الدور…</option>
              {KO_ROUNDS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </Select>
            <Select
              value={value.leg}
              onChange={(e) => set({ leg: e.target.value })}
              aria-label="الذهاب أو الإياب"
              className="!w-32"
            >
              <option value="">مباراة واحدة</option>
              {LEGS.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </Select>
          </div>
        ) : value.type === 'other' ? (
          <Input
            placeholder="مثال: الملحق، المباراة الفاصلة…"
            value={value.other}
            onChange={(e) => set({ other: e.target.value })}
          />
        ) : (
          <Input disabled placeholder="اختر نوع الدور أولًا" />
        )}
      </Field>
    </div>
  )
}
