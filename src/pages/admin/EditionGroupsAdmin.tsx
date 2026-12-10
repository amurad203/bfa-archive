// Groups and supplementary results of a competition edition (Phase 2 brief
// §2): groups and their teams, "complete the group" (missing pairings with a
// live table preview), supplementary results (no date required; never part
// of the Bahraini archive's statistics), the official table beside the
// computed one, the results matrix, knockout results for the bracket, and
// converting a supplementary result into an archive match.
import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useTeams } from '@/lib/refData'
import {
  groupMatches,
  groupResults,
  groupTeams,
  useEditionGroups,
  type EditionData,
  type EditionGroup,
  type Supplementary,
} from '@/lib/editionGroups'
import {
  TIEBREAKER_LABELS,
  computeTable,
  missingPairings,
  pointsOf,
  type GResult,
  type Tiebreaker,
} from '@/lib/groupTable'
import {
  parsePartial,
  writePartial,
  formatPartial,
  readPartial,
  periodCols,
} from '@/lib/partialDate'
import { KO_ROUNDS } from '@/lib/stage'
import { Combobox, type ComboOption } from '@/components/Combobox'
import { CountryPicker } from '@/components/CountryPicker'
import { GroupTable, ResultsMatrix } from '@/components/GroupViews'
import {
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Select,
  Spinner,
} from '@/components/ui'

const SUP_DATE = periodCols('date', 'match_date')
const err = (e: unknown) => (e ? String((e as Error).message ?? e) : '')
const num = (s: string) => (s.trim() === '' ? null : Number(s))

export function EditionGroupsAdmin() {
  const { csId } = useParams()
  const q = useEditionGroups(csId)
  const qc = useQueryClient()
  const refresh = () =>
    qc.invalidateQueries({ queryKey: ['edition-groups', csId] })
  if (q.isLoading) return <Spinner />
  if (!q.data) return <EmptyState title="النسخة غير موجودة" />
  const d = q.data
  return (
    <div className="flex flex-col gap-4">
      <div>
        <Link
          to={`/competition-seasons/${csId}`}
          className="text-xs text-ink-soft hover:text-brand-700"
        >
          صفحة النسخة ←
        </Link>
        <h1 className="text-xl font-bold text-zinc-800">
          المجموعات والنتائج التكميلية — {d.edition.competition?.name_ar}{' '}
          <span className="ltr-nums">{d.edition.season?.label}</span>
        </h1>
        <p className="text-xs text-ink-soft">
          النتائج التكميلية تُسجَّل لاستكمال جداول المجموعات والمصفوفة وشجرة
          البطولة فقط، ولا تدخل في إحصائيات الأرشيف البحريني. التاريخ والملعب
          وبقية التفاصيل اختيارية.
        </p>
      </div>
      <TiebreakEditor
        csId={csId!}
        current={d.rules?.tiebreakers ?? null}
        onSaved={refresh}
      />
      {d.groups.map((g) => (
        <GroupCard key={g.id} d={d} g={g} csId={csId!} onChanged={refresh} />
      ))}
      <NewGroup csId={csId!} count={d.groups.length} onSaved={refresh} />
      <Knockout d={d} csId={csId!} onChanged={refresh} />
    </div>
  )
}

// ---- Tie-break order of the edition (brief §2.6) ----------------------------
function TiebreakEditor({
  csId,
  current,
  onSaved,
}: {
  csId: string
  current: Tiebreaker[] | null
  onSaved: () => void
}) {
  const [list, setList] = useState<Tiebreaker[]>(current ?? [])
  const all = Object.keys(TIEBREAKER_LABELS) as Tiebreaker[]
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('competition_rules').upsert(
        {
          competition_season_id: csId,
          tiebreakers: list.length ? list : null,
        },
        { onConflict: 'competition_season_id' },
      )
      if (error) throw error
    },
    onSuccess: onSaved,
  })
  const move = (i: number, by: number) => {
    const l = [...list]
    const [x] = l.splice(i, 1)
    l.splice(i + by, 0, x)
    setList(l)
  }
  return (
    <Card className="flex flex-col gap-2">
      <h2 className="font-bold text-zinc-700">
        ترتيب كسر التعادل في هذه النسخة
      </h2>
      <p className="text-xs text-ink-soft">
        بعد النقاط، بالترتيب. اتركه فارغًا إن لم يكن موثقًا (يُعرض حينها فارق
        الأهداف ثم الأهداف المسجلة مع التنبيه).
      </p>
      <ol className="flex flex-col gap-1 text-sm">
        {list.map((t, i) => (
          <li key={t} className="flex items-center gap-2">
            <span className="ltr-nums w-5 text-ink-soft">{i + 1}</span>
            <span className="flex-1">{TIEBREAKER_LABELS[t]}</span>
            <button
              type="button"
              disabled={i === 0}
              onClick={() => move(i, -1)}
              aria-label="أعلى"
              className="px-1 disabled:opacity-30"
            >
              ▲
            </button>
            <button
              type="button"
              disabled={i === list.length - 1}
              onClick={() => move(i, 1)}
              aria-label="أسفل"
              className="px-1 disabled:opacity-30"
            >
              ▼
            </button>
            <button
              type="button"
              onClick={() => setList(list.filter((x) => x !== t))}
              className="text-xs text-red-600"
            >
              إزالة
            </button>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-2">
        <Select
          value=""
          onChange={(e) =>
            e.target.value && setList([...list, e.target.value as Tiebreaker])
          }
          className="sm:w-72"
          aria-label="إضافة معيار"
        >
          <option value="">+ إضافة معيار…</option>
          {all
            .filter((t) => !list.includes(t))
            .map((t) => (
              <option key={t} value={t}>
                {TIEBREAKER_LABELS[t]}
              </option>
            ))}
        </Select>
        <Button
          type="button"
          variant="secondary"
          onClick={() => save.mutate()}
          disabled={save.isPending}
        >
          حفظ الترتيب
        </Button>
        {save.error && (
          <span className="text-xs text-red-600">{err(save.error)}</span>
        )}
      </div>
    </Card>
  )
}

// ---- New group --------------------------------------------------------------
function NewGroup({
  csId,
  count,
  onSaved,
}: {
  csId: string
  count: number
  onSaved: () => void
}) {
  const blank = { name: '', stage: '', legs: '1', qualify: '' }
  const [f, setF] = useState(blank)
  const add = useMutation({
    mutationFn: async () => {
      if (!f.name.trim()) throw new Error('اسم المجموعة مطلوب')
      const { error } = await supabase.from('edition_groups').insert({
        competition_season_id: csId,
        name: f.name.trim(),
        stage_label: f.stage.trim() || null,
        legs: f.legs ? Number(f.legs) : null,
        qualify_count: num(f.qualify),
        sort_order: count,
      })
      if (error) throw error
    },
    onSuccess: () => {
      setF(blank)
      onSaved()
    },
  })
  return (
    <Card className="flex flex-col gap-2">
      <h2 className="font-bold text-zinc-700">إضافة مجموعة</h2>
      <div className="grid gap-2 sm:grid-cols-4">
        <Field label="الاسم">
          <Input
            value={f.name}
            onChange={(e) => setF({ ...f, name: e.target.value })}
            placeholder="المجموعة أ"
          />
        </Field>
        <Field
          label="نص المرحلة في مبارياتها"
          hint="مثل: مجموعة (A) — تنضم مباريات الأرشيف التي تحمله تلقائيًا"
        >
          <Input
            value={f.stage}
            onChange={(e) => setF({ ...f, stage: e.target.value })}
          />
        </Field>
        <Field label="النظام">
          <Select
            value={f.legs}
            onChange={(e) => setF({ ...f, legs: e.target.value })}
          >
            <option value="1">دور واحد</option>
            <option value="2">ذهاب وإياب</option>
            <option value="">نظام آخر / غير معروف</option>
          </Select>
        </Field>
        <Field label="عدد المتأهلين">
          <Input
            value={f.qualify}
            onChange={(e) => setF({ ...f, qualify: e.target.value })}
            inputMode="numeric"
            dir="ltr"
          />
        </Field>
      </div>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          onClick={() => add.mutate()}
          disabled={add.isPending}
        >
          إضافة
        </Button>
        {add.error && (
          <span className="text-xs text-red-600">{err(add.error)}</span>
        )}
      </div>
    </Card>
  )
}

// ---- One group --------------------------------------------------------------
function GroupCard({
  d,
  g,
  csId,
  onChanged,
}: {
  d: EditionData
  g: EditionGroup
  csId: string
  onChanged: () => void
}) {
  const teamIds = groupTeams(d, g)
  const results = groupResults(d, g)
  const pts = pointsOf(d.rules)
  const opts = {
    win: pts.win,
    draw: pts.draw,
    loss: pts.loss,
    tiebreakers: d.rules?.tiebreakers ?? null,
    adjustments: new Map(
      d.official
        .filter((o) => o.group_id === g.id && o.points_adjustment)
        .map((o) => [o.team_id, Number(o.points_adjustment)]),
    ),
  }
  const table = computeTable(teamIds, results, opts)
  const [tab, setTab] = useState<'table' | 'complete' | 'results' | 'official'>(
    'table',
  )
  return (
    <Card className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-bold text-zinc-700">
          {g.name}{' '}
          <span className="text-xs font-normal text-ink-soft">
            {g.legs === 1
              ? 'دور واحد'
              : g.legs === 2
                ? 'ذهاب وإياب'
                : 'نظام آخر'}
            {g.stage_label && ` · «${g.stage_label}»`}
            {g.qualify_count != null && ` · يتأهل ${g.qualify_count}`}
          </span>
        </h2>
      </div>
      <GroupTeamsEditor
        g={g}
        members={d.members.get(g.id) ?? []}
        teams={d.teams}
        onChanged={onChanged}
      />
      <div className="flex flex-wrap gap-1 border-b border-line">
        {(
          [
            ['table', 'الترتيب والمصفوفة'],
            ['complete', 'استكمال نتائج المجموعة'],
            ['results', `النتائج (${results.length})`],
            ['official', 'الجدول الرسمي'],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            aria-pressed={tab === k}
            className={`min-h-9 border-b-2 px-3 text-xs font-medium ${tab === k ? 'border-brand-600 text-brand-700' : 'border-transparent text-ink-soft'}`}
          >
            {l}
          </button>
        ))}
      </div>
      {tab === 'table' && (
        <div className="flex flex-col gap-3">
          <GroupTable
            rows={table}
            teams={d.teams}
            official={d.official.filter((o) => o.group_id === g.id)}
            qualify={g.qualify_count}
            pointsDocumented={pts.documented}
            tiebreakers={d.rules?.tiebreakers ?? null}
            supplementaryCount={
              results.filter((r) => r.kind === 'supplementary').length
            }
          />
          <ResultsMatrix teamIds={teamIds} teams={d.teams} results={results} />
        </div>
      )}
      {tab === 'complete' && (
        <CompleteGroup
          d={d}
          g={g}
          csId={csId}
          teamIds={teamIds}
          results={results}
          opts={opts}
          onSaved={onChanged}
        />
      )}
      {tab === 'results' && <GroupResults d={d} g={g} onChanged={onChanged} />}
      {tab === 'official' && (
        <OfficialTable
          d={d}
          g={g}
          teamIds={teamIds}
          computed={table}
          onSaved={onChanged}
        />
      )}
    </Card>
  )
}

function GroupTeamsEditor({
  g,
  members,
  teams,
  onChanged,
}: {
  g: EditionGroup
  members: string[]
  teams: EditionData['teams']
  onChanged: () => void
}) {
  const all = useTeams()
  const qc = useQueryClient()
  const options: ComboOption[] = (all.data ?? []).map(
    (t: { id: string; name_ar: string }) => ({ id: t.id, label: t.name_ar }),
  )
  const [pick, setPick] = useState<string | null>(null)
  const [foreign, setForeign] = useState<{
    name: string
    country: string | null
  } | null>(null)
  const add = useMutation({
    mutationFn: async (teamId: string) => {
      const { error } = await supabase
        .from('edition_group_teams')
        .insert({ group_id: g.id, team_id: teamId, sort_order: members.length })
      if (error) throw error
    },
    onSuccess: () => {
      setPick(null)
      onChanged()
    },
  })
  const remove = useMutation({
    mutationFn: async (teamId: string) => {
      const { error } = await supabase
        .from('edition_group_teams')
        .delete()
        .eq('group_id', g.id)
        .eq('team_id', teamId)
      if (error) throw error
    },
    onSuccess: onChanged,
  })
  // Brief §2.10: a short record for a foreign team — name and country only.
  const createForeign = useMutation({
    mutationFn: async () => {
      if (!foreign?.name.trim()) throw new Error('اسم الفريق مطلوب')
      const name = foreign.name.trim()
      const dup = (all.data ?? []).find(
        (t: { name_ar: string }) => t.name_ar.trim() === name,
      )
      if (dup) throw new Error('يوجد فريق بهذا الاسم — اختره من القائمة')
      const { data, error } = await supabase
        .from('teams')
        .insert({
          name_ar: name,
          team_type: 'club',
          country_code: foreign.country,
        })
        .select('id')
        .single()
      if (error) throw error
      return data.id as string
    },
    onSuccess: (id) => {
      setForeign(null)
      qc.invalidateQueries({ queryKey: ['ref', 'teams'] })
      add.mutate(id)
    },
  })
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-1.5">
        {members.map((t) => (
          <span
            key={t}
            className="flex items-center gap-1 rounded-full bg-ground px-2.5 py-1 text-xs"
          >
            {teams.get(t)?.name_ar ?? '…'}
            <button
              type="button"
              onClick={() => remove.mutate(t)}
              className="text-red-600"
              aria-label={`إزالة ${teams.get(t)?.name_ar ?? ''}`}
            >
              ✕
            </button>
          </span>
        ))}
        {members.length === 0 && (
          <span className="text-xs text-ink-soft">
            لم تُحدد فرق المجموعة بعد.
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="w-60">
          <Combobox
            options={options}
            value={pick}
            onChange={setPick}
            placeholder="إضافة فريق…"
          />
        </div>
        <Button
          type="button"
          variant="secondary"
          disabled={!pick}
          onClick={() => pick && add.mutate(pick)}
        >
          إضافة
        </Button>
        <button
          type="button"
          onClick={() =>
            setForeign(foreign ? null : { name: '', country: null })
          }
          className="text-xs text-brand-700 hover:underline"
        >
          + فريق أجنبي غير مسجل
        </button>
      </div>
      {foreign && (
        <div className="flex flex-wrap items-end gap-2 rounded-lg bg-ground p-2">
          <Field label="اسم الفريق">
            <Input
              value={foreign.name}
              onChange={(e) => setForeign({ ...foreign, name: e.target.value })}
            />
          </Field>
          <Field label="الدولة">
            <div className="w-56">
              <CountryPicker
                value={foreign.country}
                onChange={(c) => setForeign({ ...foreign, country: c })}
              />
            </div>
          </Field>
          <Button
            type="button"
            onClick={() => createForeign.mutate()}
            disabled={createForeign.isPending}
          >
            إنشاء وإضافة
          </Button>
        </div>
      )}
      {(add.error || remove.error || createForeign.error) && (
        <span className="text-xs text-red-600">
          {err(add.error ?? remove.error ?? createForeign.error)}
        </span>
      )}
    </div>
  )
}

// ---- Complete the group (brief §2.4, §2.5) ---------------------------------
interface Draft {
  key: string
  home: string
  away: string
  hs: string
  as: string
  date: string
}
function CompleteGroup({
  d,
  g,
  csId,
  teamIds,
  results,
  opts,
  onSaved,
}: {
  d: EditionData
  g: EditionGroup
  csId: string
  teamIds: string[]
  results: GResult[]
  opts: Parameters<typeof computeTable>[2]
  onSaved: () => void
}) {
  const suggest = (): Draft[] =>
    missingPairings(teamIds, results, (g.legs ?? 1) as 1 | 2).map((p, i) => ({
      key: `p${i}-${p.home}-${p.away}`,
      ...p,
      hs: '',
      as: '',
      date: '',
    }))
  const [rows, setRows] = useState<Draft[]>(suggest)
  const set = (k: string, p: Partial<Draft>) =>
    setRows((rs) => rs.map((r) => (r.key === k ? { ...r, ...p } : r)))
  const name = (t: string) => d.teams.get(t)?.name_ar ?? '—'
  const filled = rows.filter((r) => r.hs.trim() !== '' && r.as.trim() !== '')
  // Live preview: the table as it would be with these results (brief §2.5).
  const preview = useMemo(
    () =>
      computeTable(
        teamIds,
        [
          ...results,
          ...filled.map((r): GResult => ({
            id: r.key,
            home: r.home,
            away: r.away,
            hs: Number(r.hs),
            as: Number(r.as),
            status: 'played',
            kind: 'supplementary',
          })),
        ],
        opts,
      ),
    [teamIds, results, filled, opts],
  )
  const save = useMutation({
    mutationFn: async () => {
      const recs = []
      for (const r of filled) {
        if (!/^\d+$/.test(r.hs.trim()) || !/^\d+$/.test(r.as.trim()))
          throw new Error(
            `النتيجة غير صحيحة: ${name(r.home)} × ${name(r.away)}`,
          )
        if (r.home === r.away) throw new Error('الفريق نفسه في الطرفين')
        const pd = parsePartial(r.date)
        if (!pd || pd.precision === 'year_range')
          throw new Error(`التاريخ غير صحيح: ${r.date}`)
        recs.push({
          competition_season_id: csId,
          group_id: g.id,
          home_team_id: r.home,
          away_team_id: r.away,
          home_score: Number(r.hs),
          away_score: Number(r.as),
          status: 'played',
          ...writePartial(pd, SUP_DATE),
        })
      }
      if (!recs.length) throw new Error('أدخل نتيجة واحدة على الأقل')
      const { error } = await supabase
        .from('supplementary_results')
        .insert(recs)
      if (error) throw error
    },
    onSuccess: () => {
      setRows([])
      onSaved()
    },
  })
  if (teamIds.length < 2)
    return <p className="text-xs text-ink-soft">أضف فرق المجموعة أولًا.</p>
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-ink-soft">
        المواجهات المقترحة محسوبة من فرق المجموعة ونظامها والمباريات الموجودة.
        عدّلها وفق النظام التاريخي الفعلي: احذف ما لم يُلعب، وبدّل المضيف، أو
        أضف مواجهة. يكفي إدخال النتيجة؛ التاريخ اختياري (كامل أو شهر أو سنة).
      </p>
      {rows.length === 0 ? (
        <EmptyState title="لا مواجهات ناقصة وفق نظام المجموعة" />
      ) : (
        <ul className="flex flex-col gap-1.5">
          {rows.map((r) => (
            <li
              key={r.key}
              className="grid grid-cols-[1fr_3rem_3rem_1fr] items-center gap-1.5 sm:grid-cols-[1fr_3rem_3rem_1fr_8rem_auto]"
            >
              <Select
                value={r.home}
                onChange={(e) => set(r.key, { home: e.target.value })}
                aria-label="الفريق الأول"
              >
                {teamIds.map((t) => (
                  <option key={t} value={t}>
                    {name(t)}
                  </option>
                ))}
              </Select>
              <Input
                value={r.hs}
                onChange={(e) => set(r.key, { hs: e.target.value })}
                inputMode="numeric"
                dir="ltr"
                className="text-center"
                aria-label={`نتيجة ${name(r.home)}`}
              />
              <Input
                value={r.as}
                onChange={(e) => set(r.key, { as: e.target.value })}
                inputMode="numeric"
                dir="ltr"
                className="text-center"
                aria-label={`نتيجة ${name(r.away)}`}
              />
              <Select
                value={r.away}
                onChange={(e) => set(r.key, { away: e.target.value })}
                aria-label="الفريق الثاني"
              >
                {teamIds.map((t) => (
                  <option key={t} value={t}>
                    {name(t)}
                  </option>
                ))}
              </Select>
              <Input
                value={r.date}
                onChange={(e) => set(r.key, { date: e.target.value })}
                dir="ltr"
                placeholder="التاريخ (اختياري)"
                aria-label="التاريخ"
              />
              <span className="flex gap-1">
                <button
                  type="button"
                  onClick={() => set(r.key, { home: r.away, away: r.home })}
                  className="px-1 text-xs text-ink-soft"
                  title="تبديل المضيف"
                >
                  ⇄
                </button>
                <button
                  type="button"
                  onClick={() => setRows(rows.filter((x) => x.key !== r.key))}
                  className="px-1 text-xs text-red-600"
                  aria-label="حذف"
                >
                  ✕
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="secondary"
          onClick={() =>
            setRows([
              ...rows,
              {
                key: `n${Date.now()}`,
                home: teamIds[0],
                away: teamIds[1],
                hs: '',
                as: '',
                date: '',
              },
            ])
          }
        >
          + مواجهة
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={() => setRows(suggest())}
        >
          إعادة الاقتراح
        </Button>
      </div>
      <div className="flex flex-col gap-1">
        <h3 className="text-sm font-bold text-ink">
          معاينة الترتيب بعد هذه النتائج
        </h3>
        <GroupTable
          rows={preview}
          teams={d.teams}
          official={[]}
          qualify={g.qualify_count}
          pointsDocumented={pointsOf(d.rules).documented}
          tiebreakers={d.rules?.tiebreakers ?? null}
          supplementaryCount={
            results.filter((x) => x.kind === 'supplementary').length +
            filled.length
          }
        />
      </div>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          onClick={() => save.mutate()}
          disabled={save.isPending || filled.length === 0}
        >
          حفظ {filled.length} نتيجة تكميلية
        </Button>
        {save.error && (
          <span className="text-xs text-red-600">{err(save.error)}</span>
        )}
      </div>
    </div>
  )
}

// ---- Results of a group: archive matches and supplementary results --------
function GroupResults({
  d,
  g,
  onChanged,
}: {
  d: EditionData
  g: EditionGroup
  onChanged: () => void
}) {
  const archive = groupMatches(d, g)
  const sup = d.supplementary.filter((s) => s.group_id === g.id)
  const name = (t: string) => d.teams.get(t)?.name_ar ?? '—'
  // Archive matches of this edition between two of the group's teams that
  // are not linked to any group yet (e.g. recorded without a stage).
  const members = new Set(d.members.get(g.id) ?? [])
  const linkable = d.matches.filter(
    (m) =>
      !m.group_id &&
      !archive.some((x) => x.id === m.id) &&
      members.has(m.home_team_id) &&
      members.has(m.away_team_id),
  )
  const link = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from('matches')
        .update({ group_id: g.id })
        .in(
          'id',
          linkable.map((m) => m.id),
        )
      if (error) throw error
    },
    onSuccess: onChanged,
  })
  return (
    <div className="flex flex-col gap-2 text-sm">
      {linkable.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-brand-50 px-2.5 py-2 text-xs">
          <span className="flex-1">
            <span className="ltr-nums">{linkable.length}</span> مباراة أرشيفية
            في هذه النسخة بين فريقين من المجموعة غير مرتبطة بها.
          </span>
          <Button
            type="button"
            variant="secondary"
            onClick={() => link.mutate()}
            disabled={link.isPending}
          >
            ربطها بالمجموعة
          </Button>
          {link.error && (
            <span className="text-red-600">{err(link.error)}</span>
          )}
        </div>
      )}
      {archive.map((m) => (
        <div
          key={m.id}
          className="flex flex-wrap items-center gap-2 rounded-lg border border-line px-2.5 py-1.5"
        >
          <span className="rounded bg-emerald-50 px-1.5 text-[10px] font-bold text-emerald-700">
            أرشيف
          </span>
          <span className="ltr-nums text-xs text-ink-soft">{m.match_date}</span>
          <span className="flex-1">
            {name(m.home_team_id)}{' '}
            <span className="ltr-nums font-bold">
              {m.home_score ?? '؟'}–{m.away_score ?? '؟'}
            </span>{' '}
            {name(m.away_team_id)}
          </span>
          <Link
            to={`/admin/matches/${m.id}/edit`}
            className="text-xs text-brand-700 hover:underline"
          >
            تعديل
          </Link>
        </div>
      ))}
      {sup.map((s) => (
        <SupplementaryRow key={s.id} s={s} name={name} onChanged={onChanged} />
      ))}
      {archive.length + sup.length === 0 && <EmptyState title="لا نتائج بعد" />}
    </div>
  )
}

function SupplementaryRow({
  s,
  name,
  onChanged,
}: {
  s: Supplementary
  name: (t: string) => string
  onChanged: () => void
}) {
  const [date, setDate] = useState(s.match_date ?? '')
  const [converting, setConverting] = useState(false)
  const remove = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from('supplementary_results')
        .update({ deleted_at: new Date().toISOString() })
        .eq('id', s.id)
      if (error) throw error
    },
    onSuccess: onChanged,
  })
  // Brief §2.12: same result, details and source; no duplicate.
  const convert = useMutation({
    mutationFn: async () => {
      if (!s.match_date) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date))
          throw new Error('أدخل التاريخ الكامل للمباراة')
        const { error } = await supabase
          .from('supplementary_results')
          .update({
            match_date: date,
            date_precision: 'full',
            date_year: null,
            date_month: null,
          })
          .eq('id', s.id)
        if (error) throw error
      }
      const { data, error } = await supabase.rpc('convert_supplementary', {
        sup_id: s.id,
      })
      if (error) throw error
      return data as string
    },
    onSuccess: onChanged,
  })
  const when = formatPartial(readPartial(s, SUP_DATE))
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-dashed border-line px-2.5 py-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded bg-ground px-1.5 text-[10px] font-bold text-ink-soft">
          تكميلية
        </span>
        {when && <span className="text-xs text-ink-soft">{when}</span>}
        <span className="flex-1">
          {name(s.home_team_id)}{' '}
          <span className="ltr-nums font-bold">
            {s.home_score ?? '؟'}–{s.away_score ?? '؟'}
          </span>{' '}
          {name(s.away_team_id)}
        </span>
        <button
          type="button"
          onClick={() => setConverting(!converting)}
          className="text-xs text-brand-700 hover:underline"
        >
          تحويل إلى مباراة أرشيفية
        </button>
        <button
          type="button"
          onClick={() => remove.mutate()}
          className="text-xs text-red-600 hover:underline"
        >
          إزالة
        </button>
      </div>
      {converting && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          تصبح مباراة كاملة في الأرشيف بالنتيجة والمعلومات والمصدر نفسها،
          وتُحتسب في إحصائياته.
          {!s.match_date && (
            <Input
              type="date"
              dir="ltr"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-40"
              aria-label="تاريخ المباراة"
            />
          )}
          <Button
            type="button"
            onClick={() => convert.mutate()}
            disabled={convert.isPending}
          >
            تأكيد التحويل
          </Button>
        </div>
      )}
      {(remove.error || convert.error) && (
        <span className="text-xs text-red-600">
          {err(remove.error ?? convert.error)}
        </span>
      )}
    </div>
  )
}

// ---- Official table as documented (brief §2.8) -----------------------------
function OfficialTable({
  d,
  g,
  teamIds,
  computed,
  onSaved,
}: {
  d: EditionData
  g: EditionGroup
  teamIds: string[]
  computed: ReturnType<typeof computeTable>
  onSaved: () => void
}) {
  const cols = [
    ['position', 'المركز'],
    ['played', 'لعب'],
    ['wins', 'فاز'],
    ['draws', 'تعادل'],
    ['losses', 'خسر'],
    ['goals_for', 'له'],
    ['goals_against', 'عليه'],
    ['points', 'النقاط'],
    ['points_adjustment', 'خصم/إضافة'],
  ] as const
  const existing = new Map(
    d.official.filter((o) => o.group_id === g.id).map((o) => [o.team_id, o]),
  )
  const init = () =>
    Object.fromEntries(
      teamIds.map((t) => {
        const o = existing.get(t)
        return [
          t,
          {
            ...Object.fromEntries(
              cols.map(([k]) => [k, o?.[k] != null ? String(o[k]) : '']),
            ),
            adjustment_reason: o?.adjustment_reason ?? '',
            difference_note: o?.difference_note ?? '',
          } as Record<string, string>,
        ]
      }),
    )
  const [v, setV] = useState<Record<string, Record<string, string>>>(init)
  const comp = new Map(computed.map((r) => [r.team, r]))
  const save = useMutation({
    mutationFn: async () => {
      const rows = teamIds
        .filter(
          (t) =>
            cols.some(([k]) => v[t][k].trim() !== '') ||
            v[t].difference_note.trim(),
        )
        .map((t) => ({
          group_id: g.id,
          team_id: t,
          ...Object.fromEntries(
            cols.map(([k]) => [
              k,
              k === 'points_adjustment' ? (num(v[t][k]) ?? 0) : num(v[t][k]),
            ]),
          ),
          adjustment_reason: v[t].adjustment_reason.trim() || null,
          difference_note: v[t].difference_note.trim() || null,
        }))
      if (!rows.length) throw new Error('لا شيء للحفظ')
      const { error } = await supabase
        .from('group_standings')
        .upsert(rows, { onConflict: 'group_id,team_id' })
      if (error) throw error
    },
    onSuccess: onSaved,
  })
  const computedOf = (t: string, k: string) => {
    const r = comp.get(t)
    if (!r) return null
    return (
      (
        {
          position: r.position,
          played: r.p,
          wins: r.w,
          draws: r.d,
          losses: r.l,
          goals_for: r.gf,
          goals_against: r.ga,
          points: r.pts,
        } as Record<string, number>
      )[k] ?? null
    )
  }
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs text-ink-soft">
        الجدول كما ورد في المصادر، حتى لو لم تتوفر كل النتائج. لا يغيّر النتائج
        ولا يُختلق منه شيء؛ الخانة الملونة تختلف عن المحسوب — وثّق السبب.
      </p>
      <div className="overflow-x-auto rounded-lg border border-line">
        <table className="text-xs">
          <thead className="bg-ground text-ink-soft">
            <tr>
              <th className="px-1.5 py-1 text-start">الفريق</th>
              {cols.map(([k, l]) => (
                <th key={k} className="px-1 py-1">
                  {l}
                </th>
              ))}
              <th className="px-1 py-1">سبب الخصم</th>
              <th className="px-1 py-1">سبب الاختلاف</th>
            </tr>
          </thead>
          <tbody>
            {teamIds.map((t) => (
              <tr key={t} className="border-t border-line">
                <td className="px-1.5 py-1 font-medium">
                  {d.teams.get(t)?.name_ar}
                </td>
                {cols.map(([k]) => {
                  const c = computedOf(t, k)
                  const differs =
                    v[t][k] !== '' && c != null && Number(v[t][k]) !== c
                  return (
                    <td key={k} className="p-0.5">
                      <input
                        value={v[t][k]}
                        onChange={(e) =>
                          setV({ ...v, [t]: { ...v[t], [k]: e.target.value } })
                        }
                        inputMode="numeric"
                        dir="ltr"
                        title={c != null ? `المحسوب: ${c}` : undefined}
                        aria-label={`${d.teams.get(t)?.name_ar}: ${k}`}
                        className={`w-11 rounded border px-1 py-0.5 text-center ${differs ? 'border-amber-400 bg-amber-50' : 'border-line bg-white'}`}
                      />
                    </td>
                  )
                })}
                <td className="p-0.5">
                  <input
                    value={v[t].adjustment_reason}
                    onChange={(e) =>
                      setV({
                        ...v,
                        [t]: { ...v[t], adjustment_reason: e.target.value },
                      })
                    }
                    className="w-28 rounded border border-line bg-white px-1 py-0.5"
                    aria-label="سبب الخصم"
                  />
                </td>
                <td className="p-0.5">
                  <input
                    value={v[t].difference_note}
                    onChange={(e) =>
                      setV({
                        ...v,
                        [t]: { ...v[t], difference_note: e.target.value },
                      })
                    }
                    className="w-40 rounded border border-line bg-white px-1 py-0.5"
                    aria-label="سبب الاختلاف"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="secondary"
          onClick={() => save.mutate()}
          disabled={save.isPending}
        >
          حفظ الجدول الرسمي
        </Button>
        {save.error && (
          <span className="text-xs text-red-600">{err(save.error)}</span>
        )}
      </div>
    </div>
  )
}

// ---- Knockout results for the bracket (brief §2.9) -------------------------
function Knockout({
  d,
  csId,
  onChanged,
}: {
  d: EditionData
  csId: string
  onChanged: () => void
}) {
  const all = useTeams()
  const options: ComboOption[] = (all.data ?? []).map(
    (t: { id: string; name_ar: string }) => ({ id: t.id, label: t.name_ar }),
  )
  const ko = d.supplementary.filter((s) => !s.group_id)
  const blank = {
    stage: KO_ROUNDS[0] as string,
    leg: '',
    home: null as string | null,
    away: null as string | null,
    hs: '',
    as: '',
    hp: '',
    ap: '',
    qualified: '',
    method: '',
    date: '',
  }
  const [f, setF] = useState(blank)
  const add = useMutation({
    mutationFn: async () => {
      if (!f.home || !f.away) throw new Error('اختر الفريقين')
      if (f.home === f.away) throw new Error('الفريق نفسه في الطرفين')
      const pd = parsePartial(f.date)
      if (!pd || pd.precision === 'year_range')
        throw new Error('التاريخ غير صحيح')
      const { error } = await supabase.from('supplementary_results').insert({
        competition_season_id: csId,
        stage: f.leg ? `${f.stage} - ${f.leg}` : f.stage,
        home_team_id: f.home,
        away_team_id: f.away,
        home_score: num(f.hs),
        away_score: num(f.as),
        home_pens: num(f.hp),
        away_pens: num(f.ap),
        qualified_team_id: f.qualified || null,
        decision_method: f.method || null,
        status: 'played',
        ...writePartial(pd, SUP_DATE),
      })
      if (error) throw error
    },
    onSuccess: () => {
      setF({ ...blank, stage: f.stage })
      onChanged()
    },
  })
  const name = (t: string) => d.teams.get(t)?.name_ar ?? '—'
  return (
    <Card className="flex flex-col gap-3">
      <h2 className="font-bold text-zinc-700">
        نتائج تكميلية للأدوار الإقصائية
      </h2>
      <p className="text-xs text-ink-soft">
        لاستكمال شجرة البطولة دون توثيق كل المباريات الأجنبية بالتفصيل. تظهر في
        صفحة النسخة مع مباريات الأرشيف في الدور نفسه.
      </p>
      {ko.map((s) => (
        <SupplementaryRow key={s.id} s={s} name={name} onChanged={onChanged} />
      ))}
      <div className="grid gap-2 sm:grid-cols-4">
        <Field label="الدور">
          <Select
            value={f.stage}
            onChange={(e) => setF({ ...f, stage: e.target.value })}
          >
            {KO_ROUNDS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="المباراة">
          <Select
            value={f.leg}
            onChange={(e) => setF({ ...f, leg: e.target.value })}
          >
            <option value="">مباراة واحدة</option>
            <option value="ذهاب">ذهاب</option>
            <option value="إياب">إياب</option>
          </Select>
        </Field>
        <Field label="الفريق الأول">
          <Combobox
            options={options}
            value={f.home}
            onChange={(v) => setF({ ...f, home: v })}
          />
        </Field>
        <Field label="الفريق الثاني">
          <Combobox
            options={options}
            value={f.away}
            onChange={(v) => setF({ ...f, away: v })}
          />
        </Field>
        <Field label="النتيجة">
          <div className="flex gap-1">
            <Input
              value={f.hs}
              onChange={(e) => setF({ ...f, hs: e.target.value })}
              inputMode="numeric"
              dir="ltr"
              aria-label="نتيجة الأول"
            />
            <Input
              value={f.as}
              onChange={(e) => setF({ ...f, as: e.target.value })}
              inputMode="numeric"
              dir="ltr"
              aria-label="نتيجة الثاني"
            />
          </div>
        </Field>
        <Field label="ركلات الترجيح">
          <div className="flex gap-1">
            <Input
              value={f.hp}
              onChange={(e) => setF({ ...f, hp: e.target.value })}
              inputMode="numeric"
              dir="ltr"
              aria-label="ترجيح الأول"
            />
            <Input
              value={f.ap}
              onChange={(e) => setF({ ...f, ap: e.target.value })}
              inputMode="numeric"
              dir="ltr"
              aria-label="ترجيح الثاني"
            />
          </div>
        </Field>
        <Field label="المتأهل">
          <Select
            value={f.qualified}
            onChange={(e) => setF({ ...f, qualified: e.target.value })}
          >
            <option value="">—</option>
            {[f.home, f.away].filter(Boolean).map((t) => (
              <option key={t!} value={t!}>
                {name(t!) === '—'
                  ? options.find((o) => o.id === t)?.label
                  : name(t!)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="التاريخ (اختياري)">
          <Input
            value={f.date}
            onChange={(e) => setF({ ...f, date: e.target.value })}
            dir="ltr"
            placeholder="1986-03-01 / 1986"
          />
        </Field>
      </div>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          onClick={() => add.mutate()}
          disabled={add.isPending}
        >
          إضافة نتيجة إقصائية
        </Button>
        {add.error && (
          <span className="text-xs text-red-600">{err(add.error)}</span>
        )}
      </div>
    </Card>
  )
}
