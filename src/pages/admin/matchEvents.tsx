// Match-form sections that do NOT depend on the lineup (admin brief §34–36):
// cards (incl. unknown player, coach, team totals), substitutions, how the
// match was decided, and per-type data status.
import { Combobox, type ComboOption } from '@/components/Combobox'
import { Button, Field, Input, Select } from '@/components/ui'
import {
  type CardRow,
  type CardTotals,
  type CardType,
  DATA_TYPES,
  DECISION_METHODS,
  type DataStatus,
  LINEUP_STATUS_OPTIONS,
  type PersonRole,
  STATUS_OPTIONS,
  type Side,
  type SubEvent,
  ekey,
} from '@/lib/matchEvents'

const CARD_LABEL: Record<CardType, string> = {
  yellow: 'إنذار',
  second_yellow: 'إنذار ثانٍ (طرد)',
  red: 'طرد مباشر',
}

const ROLE_LABEL: Record<PersonRole, string> = {
  on_pitch: 'لاعب داخل الملعب',
  bench: 'لاعب احتياطي',
  substituted_off: 'لاعب تم استبداله',
  coach: 'مدرب',
  staff: 'عضو جهاز فني',
  unknown: 'صفة غير معروفة',
}

// ---------------------------------------------------------------------------
// UI
// ---------------------------------------------------------------------------

const selectCls =
  'min-h-9 rounded-lg border border-zinc-300 bg-white px-2 text-xs text-zinc-700 outline-none focus:border-brand-500'

export function CardsSection({
  rows,
  onChange,
  homeName,
  awayName,
  playerOptions,
  coachOptions,
  lineupIds,
  totals,
  onTotals,
  onAddPlayer,
}: {
  rows: CardRow[]
  onChange: (rows: CardRow[]) => void
  homeName: string
  awayName: string
  playerOptions: ComboOption[]
  coachOptions: ComboOption[]
  /** Players in each side's lineup — listed first, never required. */
  lineupIds: Record<Side, string[]>
  totals: CardTotals
  onTotals: (t: CardTotals) => void
  onAddPlayer: (rowKey: string, term: string) => void
}) {
  const patch = (key: string, u: Partial<CardRow>) =>
    onChange(rows.map((r) => (r.key === key ? { ...r, ...u } : r)))
  const add = (side: Side) =>
    onChange([
      ...rows,
      {
        key: ekey(),
        side,
        who: 'player',
        playerId: null,
        coachId: null,
        cardType: 'yellow',
        minute: '',
        role: 'unknown',
        reason: '',
      },
    ])
  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs text-ink-soft">
        تُسجَّل البطاقات دون الحاجة إلى التشكيلة. يظهر لاعبو التشكيلة أولًا إن
        وُجدت، ويمكن البحث في جميع اللاعبين. لا يُضاف اللاعب إلى التشكيلة
        تلقائيًا.
      </p>
      {(['home', 'away'] as Side[]).map((side) => {
        const list = rows.filter((r) => r.side === side)
        const name = side === 'home' ? homeName : awayName
        return (
          <div key={side} className="rounded-xl border border-line">
            <div className="flex items-center justify-between border-b border-line px-3 py-2">
              <h3 className="text-sm font-bold text-ink">{name}</h3>
              <Button variant="ghost" onClick={() => add(side)}>
                + بطاقة
              </Button>
            </div>
            <div className="flex flex-col gap-2 p-2">
              {list.length === 0 && (
                <p className="px-1 text-xs text-ink-soft">لا بطاقات مسجّلة.</p>
              )}
              {list.map((r) => (
                <div
                  key={r.key}
                  className="grid grid-cols-2 gap-2 rounded-lg border border-dashed border-line p-2 sm:grid-cols-[110px_1fr_150px_64px_auto]"
                >
                  <select
                    value={r.who}
                    onChange={(e) =>
                      patch(r.key, {
                        who: e.target.value as CardRow['who'],
                        playerId: null,
                        coachId: null,
                        role:
                          e.target.value === 'coach'
                            ? 'coach'
                            : r.role === 'coach'
                              ? 'unknown'
                              : r.role,
                      })
                    }
                    className={selectCls}
                    aria-label="صاحب البطاقة"
                  >
                    <option value="player">لاعب</option>
                    <option value="unknown">لاعب غير معروف</option>
                    <option value="coach">مدرب / جهاز فني</option>
                  </select>
                  <div className="col-span-2 min-w-0 sm:col-span-1">
                    {r.who === 'player' ? (
                      <Combobox
                        options={playerOptions}
                        value={r.playerId}
                        onChange={(v) => patch(r.key, { playerId: v })}
                        placeholder="ابحث عن اللاعب…"
                        recentIds={lineupIds[side]}
                        addNewLabel="إضافة لاعب"
                        onAddNew={(term) => onAddPlayer(r.key, term)}
                      />
                    ) : r.who === 'coach' ? (
                      <Combobox
                        options={coachOptions}
                        value={r.coachId}
                        onChange={(v) => patch(r.key, { coachId: v })}
                        placeholder="المدرب (اختياري)…"
                      />
                    ) : (
                      <p className="flex min-h-9 items-center px-1 text-xs text-ink-soft">
                        لا يُحتسب لأي لاعب
                      </p>
                    )}
                  </div>
                  <select
                    value={r.cardType}
                    onChange={(e) =>
                      patch(r.key, { cardType: e.target.value as CardType })
                    }
                    className={selectCls}
                    aria-label="نوع البطاقة"
                  >
                    {(Object.keys(CARD_LABEL) as CardType[]).map((k) => (
                      <option key={k} value={k}>
                        {CARD_LABEL[k]}
                      </option>
                    ))}
                  </select>
                  <input
                    dir="ltr"
                    inputMode="numeric"
                    placeholder="د"
                    aria-label="الدقيقة"
                    value={r.minute}
                    onChange={(e) => patch(r.key, { minute: e.target.value })}
                    className="ltr-nums h-9 rounded-md border border-line bg-white text-center text-xs font-semibold outline-none focus:border-brand-500"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onChange(rows.filter((x) => x.key !== r.key))
                    }
                    className="rounded-md p-1.5 text-ink-soft hover:bg-red-50 hover:text-red-600"
                    aria-label="حذف"
                  >
                    ✕
                  </button>
                  {r.who !== 'coach' && (
                    <select
                      value={r.role}
                      onChange={(e) =>
                        patch(r.key, { role: e.target.value as PersonRole })
                      }
                      className={`${selectCls} col-span-2 sm:col-span-2`}
                      aria-label="صفة اللاعب عند البطاقة"
                    >
                      {(
                        [
                          'unknown',
                          'on_pitch',
                          'bench',
                          'substituted_off',
                        ] as PersonRole[]
                      ).map((k) => (
                        <option key={k} value={k}>
                          {ROLE_LABEL[k]}
                        </option>
                      ))}
                    </select>
                  )}
                  <input
                    placeholder="السبب (اختياري)"
                    value={r.reason}
                    onChange={(e) => patch(r.key, { reason: e.target.value })}
                    className={`${selectCls} col-span-2 sm:col-span-3`}
                  />
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2 border-t border-line bg-ground/50 px-3 py-2 text-xs text-ink-soft">
              <span>إجمالي موثّق دون أسماء:</span>
              <input
                dir="ltr"
                inputMode="numeric"
                placeholder="—"
                aria-label={`عدد الإنذارات — ${name}`}
                value={totals[side].yellows}
                onChange={(e) =>
                  onTotals({
                    ...totals,
                    [side]: { ...totals[side], yellows: e.target.value },
                  })
                }
                className="ltr-nums h-8 w-12 rounded-md border border-line bg-white text-center"
              />
              <span>إنذار</span>
              <input
                dir="ltr"
                inputMode="numeric"
                placeholder="—"
                aria-label={`عدد حالات الطرد — ${name}`}
                value={totals[side].reds}
                onChange={(e) =>
                  onTotals({
                    ...totals,
                    [side]: { ...totals[side], reds: e.target.value },
                  })
                }
                className="ltr-nums h-8 w-12 rounded-md border border-line bg-white text-center"
              />
              <span>
                طرد — يُستخدم فقط عندما يذكر المصدر العدد دون الأسماء.
              </span>
            </div>
          </div>
        )
      })}
    </div>
  )
}

export function SubstitutionsSection({
  rows,
  onChange,
  homeName,
  awayName,
  playerOptions,
  lineupIds,
  onAddPlayer,
}: {
  rows: SubEvent[]
  onChange: (rows: SubEvent[]) => void
  homeName: string
  awayName: string
  playerOptions: ComboOption[]
  lineupIds: Record<Side, string[]>
  onAddPlayer: (rowKey: string, field: 'outId' | 'inId', term: string) => void
}) {
  const patch = (key: string, u: Partial<SubEvent>) =>
    onChange(rows.map((r) => (r.key === key ? { ...r, ...u } : r)))
  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs text-ink-soft">
        تُسجَّل التبديلات دون الحاجة إلى التشكيلة؛ يكفي معرفة أحد اللاعبين.
      </p>
      {(['home', 'away'] as Side[]).map((side) => {
        const list = rows.filter((r) => r.side === side)
        return (
          <div key={side} className="rounded-xl border border-line">
            <div className="flex items-center justify-between border-b border-line px-3 py-2">
              <h3 className="text-sm font-bold text-ink">
                {side === 'home' ? homeName : awayName}
              </h3>
              <Button
                variant="ghost"
                onClick={() =>
                  onChange([
                    ...rows,
                    { key: ekey(), side, minute: '', outId: null, inId: null },
                  ])
                }
              >
                + تبديل
              </Button>
            </div>
            <div className="flex flex-col gap-2 p-2">
              {list.length === 0 && (
                <p className="px-1 text-xs text-ink-soft">لا تبديلات مسجّلة.</p>
              )}
              {list.map((r) => (
                <div
                  key={r.key}
                  className="grid grid-cols-[56px_1fr_auto] items-center gap-2 sm:grid-cols-[56px_1fr_1fr_auto]"
                >
                  <input
                    dir="ltr"
                    inputMode="numeric"
                    placeholder="د"
                    aria-label="الدقيقة"
                    value={r.minute}
                    onChange={(e) => patch(r.key, { minute: e.target.value })}
                    className="ltr-nums h-9 rounded-md border border-line bg-white text-center text-xs font-semibold outline-none focus:border-brand-500"
                  />
                  <div className="min-w-0">
                    <Combobox
                      options={playerOptions}
                      value={r.inId}
                      onChange={(v) => patch(r.key, { inId: v })}
                      placeholder="↑ اللاعب الداخل…"
                      recentIds={lineupIds[side]}
                      addNewLabel="إضافة لاعب"
                      onAddNew={(term) => onAddPlayer(r.key, 'inId', term)}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onChange(rows.filter((x) => x.key !== r.key))
                    }
                    className="rounded-md p-1.5 text-ink-soft hover:bg-red-50 hover:text-red-600 sm:order-last"
                    aria-label="حذف"
                  >
                    ✕
                  </button>
                  <div className="col-span-2 min-w-0 sm:col-span-1">
                    <Combobox
                      options={playerOptions}
                      value={r.outId}
                      onChange={(v) => patch(r.key, { outId: v })}
                      placeholder="↓ اللاعب الخارج…"
                      recentIds={lineupIds[side]}
                      addNewLabel="إضافة لاعب"
                      onAddNew={(term) => onAddPlayer(r.key, 'outId', term)}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}

export function DecisionFields({
  method,
  onMethod,
  endedMinute,
  onEndedMinute,
  score90,
  onScore90,
  showScore90,
  homeName,
  awayName,
  hint,
}: {
  method: string
  onMethod: (v: string) => void
  endedMinute: string
  onEndedMinute: (v: string) => void
  score90: { home: string; away: string }
  onScore90: (v: { home: string; away: string }) => void
  showScore90: boolean
  homeName: string
  awayName: string
  hint?: string
}) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Field label="طريقة حسم المباراة" hint={hint}>
        <Select value={method} onChange={(e) => onMethod(e.target.value)}>
          <option value="">—</option>
          {DECISION_METHODS.map((d) => (
            <option key={d.value} value={d.value}>
              {d.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field
        label="دقيقة انتهاء المباراة الفعلية"
        hint="اختياري — مثلًا عند الهدف الذهبي"
      >
        <Input
          type="number"
          min={1}
          dir="ltr"
          placeholder="—"
          value={endedMinute}
          onChange={(e) => onEndedMinute(e.target.value)}
        />
      </Field>
      {showScore90 && (
        <Field label="النتيجة بعد الوقت الأصلي (90 دقيقة)" hint="اختياري">
          <div className="flex items-center gap-2">
            <Input
              type="number"
              min={0}
              dir="ltr"
              placeholder="—"
              aria-label={`${homeName} — بعد 90 دقيقة`}
              value={score90.home}
              onChange={(e) => onScore90({ ...score90, home: e.target.value })}
            />
            <span className="text-ink-soft">:</span>
            <Input
              type="number"
              min={0}
              dir="ltr"
              placeholder="—"
              aria-label={`${awayName} — بعد 90 دقيقة`}
              value={score90.away}
              onChange={(e) => onScore90({ ...score90, away: e.target.value })}
            />
          </div>
        </Field>
      )}
    </div>
  )
}

export function DataStatusSection({
  value,
  onChange,
  homeName,
  awayName,
}: {
  value: DataStatus
  onChange: (v: DataStatus) => void
  homeName: string
  awayName: string
}) {
  const set = (k: string, v: string) => onChange({ ...value, [k]: v })
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-ink-soft">
        كل نوع مستقل عن الآخر. عدم وجود إنذارات مسجّلة لا يعني أن المباراة خلت
        منها — اختر «لا توجد أحداث (مؤكد)» فقط عندما يؤكد المصدر ذلك.
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {(['home', 'away'] as Side[]).map((side) => (
          <Field
            key={side}
            label={`التشكيلة — ${side === 'home' ? homeName : awayName}`}
          >
            <Select
              value={value[`lineup:${side}`] ?? ''}
              onChange={(e) => set(`lineup:${side}`, e.target.value)}
            >
              <option value="">—</option>
              {LINEUP_STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </Field>
        ))}
        {DATA_TYPES.map((t) => (
          <Field key={t.value} label={t.label}>
            <Select
              value={value[t.value] ?? ''}
              onChange={(e) => set(t.value, e.target.value)}
            >
              <option value="">—</option>
              {STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </Field>
        ))}
      </div>
    </div>
  )
}
