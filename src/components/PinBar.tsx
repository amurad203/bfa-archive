// The pinned-fields chooser shown with the save buttons (brief §1.2).
import { PINNABLE, type PinKey } from '@/lib/pins'

export function PinBar({
  pins,
  onToggle,
}: {
  pins: Set<PinKey>
  onToggle: (k: PinKey) => void
}) {
  return (
    <fieldset className="flex flex-col gap-1.5 rounded-lg border border-line p-2.5">
      <legend className="px-1 text-xs font-bold text-ink-soft">
        📌 تُحفظ للمباراة التالية عند «حفظ وإضافة أخرى»
      </legend>
      <div className="flex flex-wrap gap-1.5">
        {PINNABLE.map((p) => {
          const on = pins.has(p.key)
          return (
            <label
              key={p.key}
              className={`flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs ${on ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-line text-ink-soft'}`}
            >
              <input
                type="checkbox"
                checked={on}
                onChange={() => onToggle(p.key)}
                className="accent-brand-600"
              />
              {p.label}
            </label>
          )
        })}
      </div>
      <p className="text-[11px] text-ink-soft">
        الفريقان والنتيجة والأحداث لا تُثبَّت أبدًا.
      </p>
    </fieldset>
  )
}
