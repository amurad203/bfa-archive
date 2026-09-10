import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import {
  useCoaches,
  useCompetitions,
  usePlayers,
  useSeasons,
  useSources,
  useStadiums,
  useTeams,
} from '@/lib/refData'
import { Combobox, type ComboOption } from '@/components/Combobox'
import {
  QuickCreateModal,
  type QuickEntity,
} from '@/components/QuickCreateModal'
import { ImageUpload } from '@/components/ImageUpload'
import { AuditTimeline } from '@/components/AuditTimeline'
import {
  Button,
  Card,
  Field,
  Input,
  Select,
  Spinner,
  Textarea,
} from '@/components/ui'

type Section = 'local' | 'national_team' | 'friendly' | 'external'
type Side = 'home' | 'away'

interface GoalSlot {
  key: string
  side: Side
  scorerId: string | null
  minute: string
  minuteUnknown: boolean
  isOwnGoal: boolean
}

interface LineupPlayer {
  key: string
  playerId: string | null
  shirt: string
  position: string
  isStarter: boolean
  minuteIn: string
  minuteOut: string
  minuteUnknown: boolean
  yellow: string
  red: string
  subForId: string | null // for a substitute: the starter they replaced
}
interface Lineup {
  home: LineupPlayer[]
  away: LineupPlayer[]
}

interface SourceLinkRow {
  key: string
  sourceId: string
  snippet: string
  page: string
}

// Which field an add-new modal should populate when it returns.
type QuickTarget =
  | {
      kind:
        | 'home_team'
        | 'away_team'
        | 'stadium'
        | 'home_coach'
        | 'away_coach'
        | 'competition'
        | 'source'
    }
  | { kind: 'goal_scorer'; slotKey: string }
  | { kind: 'lineup_player'; side: Side; rowKey: string }

const draftKeyFor = (userId: string) => `match_draft_${userId}`

// Standard playing positions (Arabic) for the lineup dropdowns.
const POSITIONS = [
  'حارس مرمى',
  'قلب دفاع',
  'ظهير أيمن',
  'ظهير أيسر',
  'وسط دفاعي',
  'وسط ملعب',
  'وسط هجومي',
  'جناح أيمن',
  'جناح أيسر',
  'مهاجم',
  'مهاجم ثاني',
]

function PositionSelect({
  value,
  onChange,
}: {
  value: string
  onChange: (v: string) => void
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="min-h-9 rounded-lg border border-zinc-300 bg-white px-2 text-xs text-zinc-700 outline-none focus:border-brand-500"
    >
      <option value="">المركز…</option>
      {POSITIONS.map((p) => (
        <option key={p} value={p}>
          {p}
        </option>
      ))}
    </select>
  )
}

export function MatchForm() {
  const { id } = useParams()
  const isEdit = Boolean(id)
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const teams = useTeams()
  const players = usePlayers()
  const coaches = useCoaches()
  const stadiums = useStadiums()
  const competitions = useCompetitions()
  const seasons = useSeasons()
  const sources = useSources()

  // ---- form state ----
  const [section, setSection] = useState<Section>('local')
  const [nationalCategory, setNationalCategory] = useState('senior')
  const [seasonId, setSeasonId] = useState('')
  const [competitionId, setCompetitionId] = useState<string | null>(null)
  const [stage, setStage] = useState('')
  const [matchDate, setMatchDate] = useState('')
  const [kickoff, setKickoff] = useState('')
  const [homeTeamId, setHomeTeamId] = useState<string | null>(null)
  const [awayTeamId, setAwayTeamId] = useState<string | null>(null)
  const [homeScore, setHomeScore] = useState('')
  const [awayScore, setAwayScore] = useState('')
  const [status, setStatus] = useState('played')
  const [stadiumId, setStadiumId] = useState<string | null>(null)
  const [isNeutral, setIsNeutral] = useState(false)
  const [homeCoachId, setHomeCoachId] = useState<string | null>(null)
  const [awayCoachId, setAwayCoachId] = useState<string | null>(null)
  const [notes, setNotes] = useState('')
  const [verification, setVerification] = useState('under_review')
  const [goals, setGoals] = useState<GoalSlot[]>([])
  const [lineup, setLineup] = useState<Lineup>({ home: [], away: [] })
  const [sourceLinks, setSourceLinks] = useState<SourceLinkRow[]>([])
  const [photo, setPhoto] = useState<string | null>(null)
  const [extraTime, setExtraTime] = useState(false)
  const [homePens, setHomePens] = useState('')
  const [awayPens, setAwayPens] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)

  const [quick, setQuick] = useState<{
    entity: QuickEntity
    target: QuickTarget
    term: string
  } | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [draftFound, setDraftFound] = useState<string | null>(null)
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null)
  const [justSaved, setJustSaved] = useState<string | null>(null)

  function resetForm() {
    setSection('local')
    setNationalCategory('senior')
    setSeasonId('')
    setCompetitionId(null)
    setStage('')
    setMatchDate('')
    setKickoff('')
    setHomeTeamId(null)
    setAwayTeamId(null)
    setHomeScore('')
    setAwayScore('')
    setStatus('played')
    setStadiumId(null)
    setIsNeutral(false)
    setHomeCoachId(null)
    setAwayCoachId(null)
    setNotes('')
    setGoals([])
    setLineup({ home: [], away: [] })
    setSourceLinks([])
    setPhoto(null)
    setExtraTime(false)
    setHomePens('')
    setAwayPens('')
    setLastSavedAt(null)
  }

  const userId = 'local' // draft key namespace; real user id used once auth loads

  // Selected team names — used across score, goals, and lineup labels so the
  // curator always sees the actual team names instead of "المضيف/الضيف".
  const homeTeamName = useMemo(
    () => teams.data?.find((t) => t.id === homeTeamId)?.name_ar ?? 'المضيف',
    [teams.data, homeTeamId],
  )
  const awayTeamName = useMemo(
    () => teams.data?.find((t) => t.id === awayTeamId)?.name_ar ?? 'الضيف',
    [teams.data, awayTeamId],
  )

  // ---- combobox option lists ----
  const teamOptions: ComboOption[] = useMemo(() => {
    const list = teams.data ?? []
    const filtered =
      section === 'national_team'
        ? list.filter((t) => t.team_type === 'national_team')
        : list.filter((t) => t.team_type === 'club')
    return filtered.map((t) => ({
      id: t.id,
      label: t.name_ar,
      sublabel: t.name_en,
      group: (!t.country_code || t.country_code === 'BH' ? 'bh' : 'foreign') as
        'bh' | 'foreign',
    }))
  }, [teams.data, section])

  const playerOptions: ComboOption[] = useMemo(
    () =>
      (players.data ?? []).map((p) => ({
        id: p.id,
        label: p.name_ar,
        sublabel: p.name_en,
        group: (!p.country_code || p.country_code === 'BH'
          ? 'bh'
          : 'foreign') as 'bh' | 'foreign',
      })),
    [players.data],
  )
  const coachOptions: ComboOption[] = useMemo(
    () =>
      (coaches.data ?? []).map((c) => ({
        id: c.id,
        label: c.name_ar,
        sublabel: c.name_en,
        group: (!c.country_code || c.country_code === 'BH'
          ? 'bh'
          : 'foreign') as 'bh' | 'foreign',
      })),
    [coaches.data],
  )
  const stadiumOptions: ComboOption[] = useMemo(
    () =>
      (stadiums.data ?? []).map((s) => ({
        id: s.id,
        label: s.name_ar,
        sublabel: s.name_en,
        group: (!s.country_code || s.country_code === 'BH'
          ? 'bh'
          : 'foreign') as 'bh' | 'foreign',
      })),
    [stadiums.data],
  )
  const sourceOptions: ComboOption[] = useMemo(
    () => (sources.data ?? []).map((s) => ({ id: s.id, label: s.title })),
    [sources.data],
  )
  const competitionOptions: ComboOption[] = useMemo(() => {
    let list = competitions.data ?? []
    if (section === 'local') list = list.filter((c) => c.scope === 'local')
    else if (section === 'external')
      list = list.filter((c) => c.scope !== 'local')
    return list.map((c) => ({ id: c.id, label: c.name_ar }))
  }, [competitions.data, section])

  // ---- goal slots reconcile to the entered score ----
  useEffect(() => {
    const h = clampCount(homeScore)
    const a = clampCount(awayScore)
    setGoals((prev) => {
      const home = prev.filter((g) => g.side === 'home')
      const away = prev.filter((g) => g.side === 'away')
      const nextHome = resize(home, h, 'home')
      const nextAway = resize(away, a, 'away')
      return [...nextHome, ...nextAway]
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [homeScore, awayScore])

  // ---- load existing match (edit) ----
  useEffect(() => {
    if (!isEdit) return
    let active = true
    ;(async () => {
      const { data: m } = await supabase
        .from('matches')
        .select('*')
        .eq('id', id!)
        .single()
      const { data: gs } = await supabase
        .from('goals')
        .select('*')
        .eq('match_id', id!)
        .is('deleted_at', null)
        .order('minute', { nullsFirst: false })
      if (!active || !m) return
      setSeasonId(m.season_id ?? '')
      setCompetitionId(null) // resolved via competition_season on load below if needed
      setStage(m.stage ?? '')
      setMatchDate(m.match_date ?? '')
      setKickoff(m.kickoff_time ?? '')
      setHomeTeamId(m.home_team_id)
      setAwayTeamId(m.away_team_id)
      setHomeScore(m.home_score?.toString() ?? '')
      setAwayScore(m.away_score?.toString() ?? '')
      setStatus(m.status)
      setStadiumId(m.stadium_id)
      setIsNeutral(m.is_neutral_venue)
      setHomeCoachId(m.home_coach_id)
      setAwayCoachId(m.away_coach_id)
      setNotes(m.notes ?? '')
      setVerification(m.verification_status ?? 'under_review')
      setPhoto(m.photo_url ?? null)
      setExtraTime(
        m.decided_by === 'extra_time' || m.decided_by === 'penalties',
      )
      setHomePens(m.home_pens?.toString() ?? '')
      setAwayPens(m.away_pens?.toString() ?? '')
      if (m.competition_season_id) {
        const { data: cs } = await supabase
          .from('competition_seasons')
          .select('competition_id')
          .eq('id', m.competition_season_id)
          .single()
        if (active && cs) setCompetitionId(cs.competition_id)
        setSection('local')
      } else {
        setSection('friendly')
      }
      setGoals(
        (gs ?? []).map((g, i) => ({
          key: `db-${g.id ?? i}`,
          side: g.team_id === m.home_team_id ? 'home' : 'away',
          scorerId: g.scorer_player_id,
          minute: g.minute?.toString() ?? '',
          minuteUnknown: g.minute == null,
          isOwnGoal: g.is_own_goal,
        })),
      )

      // Lineup + subs + sources, so an edit-save doesn't wipe existing children.
      const [{ data: apps }, { data: subsData }, { data: links }] =
        await Promise.all([
          supabase
            .from('appearances')
            .select('*')
            .eq('match_id', id!)
            .is('deleted_at', null),
          supabase
            .from('substitutions')
            .select('*')
            .eq('match_id', id!)
            .is('deleted_at', null),
          supabase
            .from('source_links')
            .select('*')
            .eq('entity_type', 'match')
            .eq('entity_id', id!),
        ])
      if (!active) return
      const subForByPlayerIn = new Map<string, string>()
      for (const s of subsData ?? []) {
        if (s.player_in_id)
          subForByPlayerIn.set(s.player_in_id, s.player_out_id)
      }
      const toRow = (a: Record<string, unknown>): LineupPlayer => ({
        key: `db-${a.id}`,
        playerId: a.player_id as string,
        shirt: (a.shirt_number as number | null)?.toString() ?? '',
        position: (a.position as string | null) ?? '',
        isStarter: a.is_starter as boolean,
        minuteIn: (a.minute_in as number | null)?.toString() ?? '',
        minuteOut: (a.minute_out as number | null)?.toString() ?? '',
        minuteUnknown: a.participated_minute_unknown as boolean,
        yellow: (a.yellow_card_minute as number | null)?.toString() ?? '',
        red: (a.red_card_minute as number | null)?.toString() ?? '',
        subForId: subForByPlayerIn.get(a.player_id as string) ?? null,
      })
      setLineup({
        home: (apps ?? [])
          .filter((a) => a.team_id === m.home_team_id)
          .map(toRow),
        away: (apps ?? [])
          .filter((a) => a.team_id === m.away_team_id)
          .map(toRow),
      })
      setSourceLinks(
        (links ?? []).map((l) => ({
          key: `db-${l.id}`,
          sourceId: l.source_id,
          snippet: l.snippet ?? '',
          page: l.page_or_timestamp ?? '',
        })),
      )
    })()
    return () => {
      active = false
    }
  }, [id, isEdit])

  // ---- default home team to Bahrain national team of the chosen category ----
  useEffect(() => {
    if (section !== 'national_team' || isEdit) return
    const bh = (teams.data ?? []).find(
      (t) =>
        t.team_type === 'national_team' && t.age_category === nationalCategory,
    )
    if (bh) setHomeTeamId(bh.id)
  }, [section, nationalCategory, teams.data, isEdit])

  // ---- localStorage draft (new matches only) ----
  useEffect(() => {
    if (isEdit) return
    const raw = localStorage.getItem(draftKeyFor(userId))
    if (raw) {
      try {
        const parsed = JSON.parse(raw)
        setDraftFound(parsed._savedAt ?? 'مسودة سابقة')
      } catch {
        /* ignore */
      }
    }
  }, [isEdit])

  useEffect(() => {
    if (isEdit || draftFound) return
    const t = setTimeout(() => {
      const snapshot = {
        _savedAt: new Date().toLocaleString('ar'),
        section,
        nationalCategory,
        seasonId,
        competitionId,
        stage,
        matchDate,
        kickoff,
        homeTeamId,
        awayTeamId,
        homeScore,
        awayScore,
        status,
        stadiumId,
        isNeutral,
        homeCoachId,
        awayCoachId,
        notes,
        goals,
        lineup,
        sourceLinks,
        photo,
        extraTime,
        homePens,
        awayPens,
      }
      const hasContent = homeTeamId || awayTeamId || matchDate
      if (hasContent) {
        localStorage.setItem(draftKeyFor(userId), JSON.stringify(snapshot))
        setLastSavedAt(new Date().toLocaleTimeString('ar'))
      }
    }, 1500)
    return () => clearTimeout(t)
  }, [
    isEdit,
    draftFound,
    section,
    nationalCategory,
    seasonId,
    competitionId,
    stage,
    matchDate,
    kickoff,
    homeTeamId,
    awayTeamId,
    homeScore,
    awayScore,
    status,
    stadiumId,
    isNeutral,
    homeCoachId,
    awayCoachId,
    notes,
    goals,
    lineup,
    sourceLinks,
    photo,
    extraTime,
    homePens,
    awayPens,
  ])

  function restoreDraft() {
    const raw = localStorage.getItem(draftKeyFor(userId))
    if (!raw) return
    const d = JSON.parse(raw)
    setSection(d.section)
    setNationalCategory(d.nationalCategory)
    setSeasonId(d.seasonId)
    setCompetitionId(d.competitionId)
    setStage(d.stage)
    setMatchDate(d.matchDate)
    setKickoff(d.kickoff)
    setHomeTeamId(d.homeTeamId)
    setAwayTeamId(d.awayTeamId)
    setHomeScore(d.homeScore)
    setAwayScore(d.awayScore)
    setStatus(d.status)
    setStadiumId(d.stadiumId)
    setIsNeutral(d.isNeutral)
    setHomeCoachId(d.homeCoachId)
    setAwayCoachId(d.awayCoachId)
    setNotes(d.notes)
    setGoals(d.goals ?? [])
    setLineup(d.lineup ?? { home: [], away: [] })
    setSourceLinks(d.sourceLinks ?? [])
    setPhoto(d.photo ?? null)
    setExtraTime(d.extraTime ?? false)
    setHomePens(d.homePens ?? '')
    setAwayPens(d.awayPens ?? '')
    setDraftFound(null)
  }
  function discardDraft() {
    localStorage.removeItem(draftKeyFor(userId))
    setDraftFound(null)
  }

  // ---- add-new modal result ----
  function onQuickCreated(newId: string) {
    if (!quick) return
    const t = quick.target
    if (t.kind === 'home_team') setHomeTeamId(newId)
    else if (t.kind === 'away_team') setAwayTeamId(newId)
    else if (t.kind === 'stadium') setStadiumId(newId)
    else if (t.kind === 'home_coach') setHomeCoachId(newId)
    else if (t.kind === 'away_coach') setAwayCoachId(newId)
    else if (t.kind === 'competition') setCompetitionId(newId)
    else if (t.kind === 'goal_scorer')
      setGoals((prev) =>
        prev.map((g) => (g.key === t.slotKey ? { ...g, scorerId: newId } : g)),
      )
    else if (t.kind === 'lineup_player') {
      const side = t.side
      setLineup((prev) => ({
        ...prev,
        [side]: prev[side].map((r) =>
          r.key === t.rowKey ? { ...r, playerId: newId } : r,
        ),
      }))
    } else if (t.kind === 'source') {
      setSourceLinks((prev) => [
        ...prev,
        { key: rid(), sourceId: newId, snippet: '', page: '' },
      ])
    }
    setQuick(null)
  }

  // ---- validation ----
  const scoreMismatch =
    status === 'played' &&
    homeScore !== '' &&
    awayScore !== '' &&
    goals.length !== clampCount(homeScore) + clampCount(awayScore)

  function validate(): string | null {
    if (!matchDate) return 'تاريخ المباراة مطلوب'
    if (!homeTeamId || !awayTeamId) return 'الفريقان مطلوبان'
    if (homeTeamId === awayTeamId) return 'لا يمكن أن يكون الفريقان متطابقين'
    if (!status) return 'الحالة مطلوبة'
    if (status === 'played' && (homeScore === '' || awayScore === ''))
      return 'النتيجة مطلوبة لمباراة أُقيمت'
    return null
  }

  async function deleteMatch() {
    if (!id) return
    // Remove the match; child goals/appearances/subs cascade. Source links are
    // not a real FK, so clear them explicitly.
    await supabase
      .from('source_links')
      .delete()
      .eq('entity_type', 'match')
      .eq('entity_id', id)
    const { error } = await supabase.from('matches').delete().eq('id', id)
    if (error) {
      setSaveError(error.message)
      return
    }
    queryClient.invalidateQueries({ queryKey: ['matches'] })
    navigate('/admin/matches')
  }

  async function onSave(mode: 'draft' | 'publish' | 'again' = 'publish') {
    setSaveError(null)
    const err = validate()
    if (err) {
      setSaveError(err)
      return
    }
    setSaving(true)
    try {
      // Resolve competition_season for non-friendly sections.
      let competitionSeasonId: string | null = null
      if (section !== 'friendly' && competitionId && seasonId) {
        competitionSeasonId = await resolveCompetitionSeason(
          competitionId,
          seasonId,
        )
      }

      const goalRows = goals.map((g) => {
        // team_id is the CREDITED team = the column the goal counts for. For an
        // own goal the scorer (entered manually) belongs to the other team, but
        // the credit stays with this column's team.
        const teamId = g.side === 'home' ? homeTeamId : awayTeamId
        return {
          team_id: teamId,
          scorer_player_id: g.scorerId,
          minute: g.minuteUnknown ? null : numOrNull(g.minute),
          is_own_goal: g.isOwnGoal,
          goal_type: g.isOwnGoal ? 'own_goal' : null,
        }
      })

      const { appearanceRows, substitutionRows } = buildLineupPayload(
        lineup,
        homeTeamId!,
        awayTeamId!,
        extraTime ? 120 : 90,
      )

      const hasPens = homePens !== '' && awayPens !== ''
      const decidedBy = hasPens ? 'penalties' : extraTime ? 'extra_time' : null

      const payload = {
        id: id ?? null,
        match: {
          season_id: seasonId || null,
          competition_season_id: competitionSeasonId,
          stage: stage || null,
          match_date: matchDate,
          kickoff_time: kickoff || null,
          home_team_id: homeTeamId,
          away_team_id: awayTeamId,
          home_score: status === 'played' ? numOrNull(homeScore) : null,
          away_score: status === 'played' ? numOrNull(awayScore) : null,
          home_pens: hasPens ? numOrNull(homePens) : null,
          away_pens: hasPens ? numOrNull(awayPens) : null,
          decided_by: decidedBy,
          stadium_id: stadiumId,
          is_neutral_venue: isNeutral,
          home_coach_id: homeCoachId,
          away_coach_id: awayCoachId,
          status,
          // Respect a manual choice (e.g. "conflicting"); "publish" only
          // promotes an under-review record to verified.
          verification_status:
            mode === 'publish' && verification === 'under_review'
              ? 'verified'
              : verification,
          notes: notes || null,
          photo_url: photo,
        },
        goals: goalRows,
        appearances: appearanceRows,
        substitutions: substitutionRows,
        source_links: sourceLinks.map((s) => ({
          source_id: s.sourceId,
          snippet: s.snippet || null,
          page_or_timestamp: s.page || null,
        })),
      }

      // Single transactional write (match + goals + appearances + subs + sources).
      const { data: savedId, error } = await supabase.rpc('save_match', {
        payload,
      })
      if (error) throw error

      localStorage.removeItem(draftKeyFor(userId))
      queryClient.invalidateQueries({ queryKey: ['matches'] })

      if (mode === 'again') {
        resetForm()
        setJustSaved('تم حفظ المباراة ✓')
        window.scrollTo({ top: 0 })
      } else if (mode === 'publish' && savedId) {
        navigate(`/matches/${savedId}`)
      } else {
        navigate('/admin/matches')
      }
    } catch (e) {
      setSaveError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  if (teams.isLoading || seasons.isLoading) return <Spinner />

  const homeGoals = goals.filter((g) => g.side === 'home')
  const awayGoals = goals.filter((g) => g.side === 'away')

  // Non-blocking review warnings (spec §43).
  const homeStarters = lineup.home.filter(
    (r) => r.isStarter && r.playerId,
  ).length
  const awayStarters = lineup.away.filter(
    (r) => r.isStarter && r.playerId,
  ).length
  const warnings: string[] = []
  if (scoreMismatch)
    warnings.push(
      `النتيجة ${homeScore || 0}–${awayScore || 0} لكن تم توثيق ${goals.length} هدفًا.`,
    )
  if (homeStarters > 0 && homeStarters !== 11)
    warnings.push(`تشكيلة المضيف تحتوي على ${homeStarters} أساسيين فقط.`)
  if (awayStarters > 0 && awayStarters !== 11)
    warnings.push(`تشكيلة الضيف تحتوي على ${awayStarters} أساسيين فقط.`)
  if (sourceLinks.filter((s) => s.sourceId).length === 0)
    warnings.push('لا يوجد مصدر مرفق بهذه المباراة.')
  const goalsMissingScorer = goals.filter((g) => !g.scorerId).length
  if (goalsMissingScorer > 0)
    warnings.push(`${goalsMissingScorer} هدف بلا هدّاف معروف.`)

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="mb-4 text-xl font-bold text-zinc-800">
        {isEdit ? 'تعديل مباراة' : 'إضافة مباراة'}
      </h1>

      {justSaved && (
        <div className="mb-4 rounded-lg bg-green-50 p-3 text-sm font-medium text-green-800">
          {justSaved} — يمكنك إدخال مباراة جديدة الآن.
        </div>
      )}

      {draftFound && !isEdit && (
        <div className="mb-4 flex flex-col gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-800 sm:flex-row sm:items-center sm:justify-between">
          <span>لديك مسودة غير محفوظة من {draftFound}</span>
          <span className="flex gap-2">
            <Button variant="secondary" onClick={restoreDraft}>
              استعادة
            </Button>
            <Button variant="ghost" onClick={discardDraft}>
              تجاهل
            </Button>
          </span>
        </div>
      )}

      <div className="flex flex-col gap-4">
        {/* Basic info */}
        <Card>
          <h2 className="mb-3 font-bold text-zinc-700">المعلومات الأساسية</h2>
          <div className="flex flex-col gap-4">
            <Field label="القسم" required>
              <Select
                value={section}
                onChange={(e) => setSection(e.target.value as Section)}
              >
                <option value="local">محلي</option>
                <option value="national_team">منتخب وطني</option>
                <option value="friendly">ودية</option>
                <option value="external">مشاركة خارجية</option>
              </Select>
            </Field>

            {section === 'national_team' && (
              <Field label="المنتخب" required>
                <Select
                  value={nationalCategory}
                  onChange={(e) => setNationalCategory(e.target.value)}
                >
                  <option value="senior">أول</option>
                  <option value="olympic">أولمبي</option>
                  <option value="u23">تحت 23</option>
                  <option value="u20">تحت 20</option>
                  <option value="u17">تحت 17</option>
                  <option value="other">أخرى</option>
                </Select>
              </Field>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="الموسم">
                <Select
                  value={seasonId}
                  onChange={(e) => setSeasonId(e.target.value)}
                >
                  <option value="">—</option>
                  {(seasons.data ?? []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </Select>
              </Field>
              {section !== 'friendly' && (
                <Field label="البطولة">
                  <Combobox
                    options={competitionOptions}
                    value={competitionId}
                    onChange={setCompetitionId}
                    placeholder="اختر البطولة…"
                    addNewLabel="إضافة بطولة"
                    onAddNew={(term) =>
                      setQuick({
                        entity: 'competition',
                        target: { kind: 'competition' },
                        term,
                      })
                    }
                  />
                </Field>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Field label="التاريخ" required>
                <Input
                  type="date"
                  dir="ltr"
                  value={matchDate}
                  onChange={(e) => setMatchDate(e.target.value)}
                />
              </Field>
              <Field label="التوقيت">
                <Input
                  type="time"
                  dir="ltr"
                  value={kickoff}
                  onChange={(e) => setKickoff(e.target.value)}
                />
              </Field>
              <Field label="المرحلة" hint="نهائي، دور 16، الجولة 10…">
                <Input
                  value={stage}
                  onChange={(e) => setStage(e.target.value)}
                />
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="الفريق المضيف" required>
                <Combobox
                  options={teamOptions}
                  value={homeTeamId}
                  onChange={setHomeTeamId}
                  placeholder="الفريق المضيف…"
                  addNewLabel="إضافة فريق"
                  onAddNew={(term) =>
                    setQuick({
                      entity: 'team',
                      target: { kind: 'home_team' },
                      term,
                    })
                  }
                />
              </Field>
              <Field label="الفريق الضيف" required>
                <Combobox
                  options={teamOptions}
                  value={awayTeamId}
                  onChange={setAwayTeamId}
                  placeholder="الفريق الضيف…"
                  addNewLabel="إضافة فريق"
                  onAddNew={(term) =>
                    setQuick({
                      entity: 'team',
                      target: { kind: 'away_team' },
                      term,
                    })
                  }
                />
              </Field>
            </div>

            {/* Scoreboard: team names + big score inputs in one row */}
            {status === 'played' && (
              <div className="rounded-xl border border-line bg-ground p-4">
                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                  <div className="text-center">
                    <p className="mb-2 text-xs font-medium text-ink-soft">
                      {homeTeamName}
                    </p>
                    <input
                      type="number"
                      min={0}
                      dir="ltr"
                      value={homeScore}
                      onChange={(e) => setHomeScore(e.target.value)}
                      className="ltr-nums mx-auto h-16 w-24 rounded-xl border border-line bg-white text-center text-3xl font-extrabold text-brand-700 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
                    />
                  </div>
                  <div className="pt-6 text-xl font-bold text-ink-soft">×</div>
                  <div className="text-center">
                    <p className="mb-2 text-xs font-medium text-ink-soft">
                      {awayTeamName}
                    </p>
                    <input
                      type="number"
                      min={0}
                      dir="ltr"
                      value={awayScore}
                      onChange={(e) => setAwayScore(e.target.value)}
                      className="ltr-nums mx-auto h-16 w-24 rounded-xl border border-line bg-white text-center text-3xl font-extrabold text-brand-700 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="الحالة" required>
                <Select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  <option value="played">أُقيمت</option>
                  <option value="scheduled">مجدولة</option>
                  <option value="postponed">مؤجلة</option>
                  <option value="cancelled">ملغاة</option>
                  <option value="abandoned">متوقفة</option>
                  <option value="walkover">فوز إداري</option>
                </Select>
              </Field>
              <Field label="ملعب محايد">
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="size-5"
                    checked={isNeutral}
                    onChange={(e) => setIsNeutral(e.target.checked)}
                  />
                  محايد
                </label>
              </Field>
            </div>

            {status === 'played' && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Field label="وقت إضافي" hint="تُحتسب الدقائق حتى 120">
                  <label className="flex min-h-11 items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="size-5"
                      checked={extraTime}
                      onChange={(e) => setExtraTime(e.target.checked)}
                    />
                    امتدت لوقت إضافي
                  </label>
                </Field>
                <Field label="ركلات ترجيح — المضيف">
                  <Input
                    type="number"
                    min={0}
                    dir="ltr"
                    placeholder="—"
                    value={homePens}
                    onChange={(e) => setHomePens(e.target.value)}
                  />
                </Field>
                <Field label="ركلات ترجيح — الضيف">
                  <Input
                    type="number"
                    min={0}
                    dir="ltr"
                    placeholder="—"
                    value={awayPens}
                    onChange={(e) => setAwayPens(e.target.value)}
                  />
                </Field>
              </div>
            )}

            <Field label="الملعب">
              <Combobox
                options={stadiumOptions}
                value={stadiumId}
                onChange={setStadiumId}
                placeholder="الملعب…"
                addNewLabel="إضافة ملعب"
                onAddNew={(term) =>
                  setQuick({
                    entity: 'stadium',
                    target: { kind: 'stadium' },
                    term,
                  })
                }
              />
            </Field>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="مدرب المضيف">
                <Combobox
                  options={coachOptions}
                  value={homeCoachId}
                  onChange={setHomeCoachId}
                  placeholder="المدرب…"
                  addNewLabel="إضافة مدرب"
                  onAddNew={(term) =>
                    setQuick({
                      entity: 'coach',
                      target: { kind: 'home_coach' },
                      term,
                    })
                  }
                />
              </Field>
              <Field label="مدرب الضيف">
                <Combobox
                  options={coachOptions}
                  value={awayCoachId}
                  onChange={setAwayCoachId}
                  placeholder="المدرب…"
                  addNewLabel="إضافة مدرب"
                  onAddNew={(term) =>
                    setQuick({
                      entity: 'coach',
                      target: { kind: 'away_coach' },
                      term,
                    })
                  }
                />
              </Field>
            </div>

            <Field label="ملاحظات">
              <Textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </Field>
          </div>
        </Card>

        {/* Goals */}
        {status === 'played' && goals.length > 0 && (
          <Card>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-bold text-zinc-700">الأهداف</h2>
              {scoreMismatch && (
                <span className="rounded bg-amber-50 px-2 py-1 text-xs text-amber-700">
                  عدد الأهداف لا يطابق النتيجة
                </span>
              )}
            </div>
            <div className="flex flex-col gap-4">
              <GoalColumn
                title={`أهداف ${homeTeamName}`}
                slots={homeGoals}
                playerOptions={playerOptions}
                onChange={setGoals}
                onAddScorer={(slotKey, term) =>
                  setQuick({
                    entity: 'player',
                    target: { kind: 'goal_scorer', slotKey },
                    term,
                  })
                }
              />
              <GoalColumn
                title={`أهداف ${awayTeamName}`}
                slots={awayGoals}
                playerOptions={playerOptions}
                onChange={setGoals}
                onAddScorer={(slotKey, term) =>
                  setQuick({
                    entity: 'player',
                    target: { kind: 'goal_scorer', slotKey },
                    term,
                  })
                }
              />
            </div>
          </Card>
        )}

        {
          <Card>
            <h2 className="mb-3 font-bold text-zinc-700">
              التشكيلة والتبديلات
            </h2>
            <div className="flex flex-col gap-6">
              <LineupSide
                title={`تشكيلة ${homeTeamName}`}
                rows={lineup.home}
                playerOptions={playerOptions}
                onChange={(rows) => setLineup((p) => ({ ...p, home: rows }))}
                onAddPlayer={(rowKey, term) =>
                  setQuick({
                    entity: 'player',
                    target: { kind: 'lineup_player', side: 'home', rowKey },
                    term,
                  })
                }
              />
              <LineupSide
                title={`تشكيلة ${awayTeamName}`}
                rows={lineup.away}
                playerOptions={playerOptions}
                onChange={(rows) => setLineup((p) => ({ ...p, away: rows }))}
                onAddPlayer={(rowKey, term) =>
                  setQuick({
                    entity: 'player',
                    target: { kind: 'lineup_player', side: 'away', rowKey },
                    term,
                  })
                }
              />
            </div>
          </Card>
        }

        <Card>
          <h2 className="mb-3 font-bold text-zinc-700">صورة المباراة</h2>
          <ImageUpload
            value={photo}
            onChange={setPhoto}
            folder="matches"
            label="صورة"
          />
        </Card>

        <Card>
          <h2 className="mb-3 font-bold text-zinc-700">المصادر</h2>
          <SourcesSection
            rows={sourceLinks}
            sourceOptions={sourceOptions}
            onChange={setSourceLinks}
            onAddSource={(term) =>
              setQuick({ entity: 'source', target: { kind: 'source' }, term })
            }
          />
        </Card>

        <Card>
          <h2 className="mb-3 font-bold text-zinc-700">مراجعة وحفظ</h2>

          {/* Review summary */}
          <div className="mb-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            <ReviewStat label="الأهداف" value={goals.length} />
            <ReviewStat
              label="أساسي (م/ض)"
              text={`${homeStarters}/${awayStarters}`}
            />
            <ReviewStat
              label="بدلاء"
              value={
                lineup.home.filter((r) => !r.isStarter).length +
                lineup.away.filter((r) => !r.isStarter).length
              }
            />
            <ReviewStat
              label="مصادر"
              value={sourceLinks.filter((s) => s.sourceId).length}
            />
          </div>

          {warnings.length > 0 && (
            <ul className="mb-3 flex flex-col gap-1 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
              {warnings.map((w, i) => (
                <li key={i}>⚠ {w}</li>
              ))}
            </ul>
          )}

          <div className="mb-3">
            <Field label="حالة التوثيق">
              <Select
                value={verification}
                onChange={(e) => setVerification(e.target.value)}
              >
                <option value="under_review">قيد المراجعة</option>
                <option value="verified">موثّقة</option>
                <option value="conflicting">تعارض بين المصادر</option>
              </Select>
            </Field>
          </div>

          {lastSavedAt && (
            <p className="mb-2 text-xs text-zinc-400">
              تم الحفظ تلقائيًا · {lastSavedAt}
            </p>
          )}
          {saveError && (
            <p className="mb-3 text-sm text-red-600">{saveError}</p>
          )}

          <div className="flex flex-wrap gap-2">
            <Button onClick={() => onSave('publish')} disabled={saving}>
              {saving ? 'جارٍ الحفظ…' : 'حفظ ونشر'}
            </Button>
            <Button
              variant="secondary"
              onClick={() => onSave('draft')}
              disabled={saving}
            >
              حفظ كمسودة
            </Button>
            <Button
              variant="secondary"
              onClick={() => onSave('again')}
              disabled={saving}
            >
              حفظ وإضافة أخرى
            </Button>
            <Button variant="ghost" onClick={() => navigate('/admin/matches')}>
              إلغاء
            </Button>
          </div>

          {isEdit && (
            <div className="mt-4 border-t border-zinc-100 pt-3">
              <Button variant="danger" onClick={() => setConfirmDelete(true)}>
                حذف المباراة
              </Button>
            </div>
          )}
        </Card>

        {isEdit && id && (
          <Card>
            <h2 className="mb-3 font-bold text-zinc-700">سجل التغييرات</h2>
            <AuditTimeline table="matches" rowId={id} />
          </Card>
        )}
      </div>

      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <Card className="w-full max-w-sm">
            <h2 className="text-lg font-bold text-zinc-800">تأكيد الحذف</h2>
            <p className="mt-2 text-sm text-zinc-600">
              حذف هذه المباراة نهائيًا مع أهدافها وتشكيلتها؟ لا يمكن التراجع.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() => setConfirmDelete(false)}
              >
                إلغاء
              </Button>
              <Button variant="danger" onClick={deleteMatch}>
                حذف نهائي
              </Button>
            </div>
          </Card>
        </div>
      )}

      {quick && (
        <QuickCreateModal
          entity={quick.entity}
          initialName={quick.term}
          onCreated={onQuickCreated}
          onClose={() => setQuick(null)}
        />
      )}
    </div>
  )
}

// ---- goal column ----
function ReviewStat({
  label,
  value,
  text,
}: {
  label: string
  value?: number
  text?: string
}) {
  return (
    <div className="rounded-lg bg-zinc-50 p-2 text-center">
      <p className="ltr-nums text-lg font-bold text-brand-700">
        {text ?? value ?? 0}
      </p>
      <p className="text-xs text-zinc-500">{label}</p>
    </div>
  )
}

function GoalColumn({
  title,
  slots,
  playerOptions,
  onChange,
  onAddScorer,
}: {
  title: string
  slots: GoalSlot[]
  playerOptions: ComboOption[]
  onChange: React.Dispatch<React.SetStateAction<GoalSlot[]>>
  onAddScorer: (slotKey: string, term: string) => void
}) {
  if (slots.length === 0) return null
  function patch(key: string, updates: Partial<GoalSlot>) {
    onChange((prev) =>
      prev.map((g) => (g.key === key ? { ...g, ...updates } : g)),
    )
  }
  return (
    <div>
      <p className="mb-2 text-sm font-medium text-zinc-500">{title}</p>
      <div className="flex flex-col gap-3">
        {slots.map((g) => (
          <div key={g.key} className="rounded-lg border border-zinc-200 p-3">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_120px]">
              <Combobox
                options={playerOptions}
                value={g.scorerId}
                onChange={(v) => patch(g.key, { scorerId: v })}
                placeholder="اسم الهدّاف (اتركه فارغًا إن كان مجهولًا)…"
                addNewLabel="إضافة لاعب"
                onAddNew={(term) => onAddScorer(g.key, term)}
              />
              <Input
                type="number"
                min={0}
                dir="ltr"
                placeholder="الدقيقة"
                value={g.minute}
                disabled={g.minuteUnknown}
                onChange={(e) => patch(g.key, { minute: e.target.value })}
              />
            </div>
            <div className="mt-2 flex flex-wrap gap-4 text-xs text-zinc-600">
              <label className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={g.minuteUnknown}
                  onChange={(e) =>
                    patch(g.key, { minuteUnknown: e.target.checked })
                  }
                />
                الدقيقة غير معروفة
              </label>
              <label className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={g.isOwnGoal}
                  onChange={(e) =>
                    patch(g.key, { isOwnGoal: e.target.checked })
                  }
                />
                هدف في مرماه (عكسي)
              </label>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

// ---- lineup side ----
function LineupSide({
  title,
  rows,
  playerOptions,
  onChange,
  onAddPlayer,
}: {
  title: string
  rows: LineupPlayer[]
  playerOptions: ComboOption[]
  onChange: (rows: LineupPlayer[]) => void
  onAddPlayer: (rowKey: string, term: string) => void
}) {
  const starters = rows.filter((r) => r.isStarter)
  const subs = rows.filter((r) => !r.isStarter)

  function patch(key: string, updates: Partial<LineupPlayer>) {
    onChange(rows.map((r) => (r.key === key ? { ...r, ...updates } : r)))
  }
  function remove(key: string) {
    onChange(rows.filter((r) => r.key !== key))
  }
  function generateStarters() {
    const eleven = Array.from({ length: 11 }, () => blankLineupPlayer(true))
    onChange([...eleven, ...subs])
  }
  function addSub() {
    onChange([...rows, blankLineupPlayer(false)])
  }

  // Starters with a chosen player become "came on for" options for subs.
  const starterOptions: ComboOption[] = starters
    .filter((r) => r.playerId)
    .map((r) => {
      const p = playerOptions.find((o) => o.id === r.playerId)
      return { id: r.playerId as string, label: p?.label ?? '—' }
    })

  const filled = starters.filter((r) => r.playerId).length
  return (
    <div className="rounded-xl border border-line bg-white">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-bold text-ink">{title}</h3>
          {starters.length > 0 && (
            <span className="ltr-nums rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-medium text-brand-700">
              {filled}/11
            </span>
          )}
        </div>
        {starters.length === 0 && (
          <Button variant="secondary" onClick={generateStarters}>
            + توليد 11 أساسي
          </Button>
        )}
      </div>

      {/* Starters */}
      {starters.length > 0 && (
        <div className="p-2">
          {starters.map((r, i) => (
            <StarterRow
              key={r.key}
              index={i + 1}
              row={r}
              playerOptions={playerOptions}
              onPatch={(u) => patch(r.key, u)}
              onRemove={() => remove(r.key)}
              onAddPlayer={(term) => onAddPlayer(r.key, term)}
            />
          ))}
        </div>
      )}

      {/* Subs */}
      {(subs.length > 0 || starters.length > 0) && (
        <div className="border-t border-line bg-ground/50 p-3">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs font-bold uppercase tracking-wide text-ink-soft">
              البدلاء
            </p>
            {starters.length > 0 && (
              <Button variant="ghost" onClick={addSub}>
                + إضافة بديل
              </Button>
            )}
          </div>
          {subs.length > 0 ? (
            <div className="flex flex-col gap-2">
              {subs.map((r) => (
                <SubRow
                  key={r.key}
                  row={r}
                  playerOptions={playerOptions}
                  starterOptions={starterOptions}
                  onPatch={(u) => patch(r.key, u)}
                  onRemove={() => remove(r.key)}
                  onAddPlayer={(term) => onAddPlayer(r.key, term)}
                />
              ))}
            </div>
          ) : (
            <p className="text-xs text-ink-soft">لا بدلاء مضافون بعد.</p>
          )}
        </div>
      )}
    </div>
  )
}

function StarterRow({
  index,
  row,
  playerOptions,
  onPatch,
  onRemove,
  onAddPlayer,
}: {
  index: number
  row: LineupPlayer
  playerOptions: ComboOption[]
  onPatch: (u: Partial<LineupPlayer>) => void
  onRemove: () => void
  onAddPlayer: (term: string) => void
}) {
  return (
    <div className="group flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-ground">
      {/* Order number */}
      <span className="ltr-nums flex size-7 shrink-0 items-center justify-center rounded-md bg-ground text-xs font-bold text-ink-soft">
        {index}
      </span>
      {/* Shirt */}
      <input
        dir="ltr"
        placeholder="#"
        value={row.shirt}
        onChange={(e) => onPatch({ shirt: e.target.value })}
        className="ltr-nums h-9 w-12 shrink-0 rounded-md border border-line bg-white text-center text-sm font-semibold outline-none focus:border-brand-500"
      />
      {/* Player picker */}
      <div className="min-w-0 flex-1">
        <Combobox
          options={playerOptions}
          value={row.playerId}
          onChange={(v) => onPatch({ playerId: v })}
          placeholder="اختر اللاعب…"
          addNewLabel="إضافة لاعب"
          onAddNew={onAddPlayer}
        />
      </div>
      {/* Position (compact) */}
      <div className="shrink-0">
        <PositionSelect
          value={row.position}
          onChange={(v) => onPatch({ position: v })}
        />
      </div>
      {/* Card icons */}
      <CardChip
        color="yellow"
        value={row.yellow}
        onChange={(v) => onPatch({ yellow: v })}
      />
      <CardChip
        color="red"
        value={row.red}
        onChange={(v) => onPatch({ red: v })}
      />
      {/* Remove */}
      <button
        type="button"
        onClick={onRemove}
        className="shrink-0 rounded-md p-1.5 text-ink-soft opacity-0 hover:bg-red-50 hover:text-red-600 group-hover:opacity-100"
        aria-label="حذف"
      >
        ✕
      </button>
    </div>
  )
}

function SubRow({
  row,
  playerOptions,
  starterOptions,
  onPatch,
  onRemove,
  onAddPlayer,
}: {
  row: LineupPlayer
  playerOptions: ComboOption[]
  starterOptions: ComboOption[]
  onPatch: (u: Partial<LineupPlayer>) => void
  onRemove: () => void
  onAddPlayer: (term: string) => void
}) {
  return (
    <div className="group rounded-lg border border-dashed border-line bg-white p-2">
      <div className="flex items-center gap-2">
        {/* Minute + arrow */}
        <div className="flex shrink-0 items-center gap-1">
          <input
            dir="ltr"
            placeholder="د"
            disabled={row.minuteUnknown}
            value={row.minuteIn}
            onChange={(e) => onPatch({ minuteIn: e.target.value })}
            className="ltr-nums h-9 w-12 rounded-md border border-line bg-white text-center text-xs font-semibold outline-none focus:border-brand-500 disabled:opacity-40"
          />
          <span className="text-brand-500" aria-hidden>
            ↑
          </span>
        </div>
        {/* Player */}
        <div className="min-w-0 flex-1">
          <Combobox
            options={playerOptions}
            value={row.playerId}
            onChange={(v) => onPatch({ playerId: v })}
            placeholder="اللاعب البديل…"
            addNewLabel="إضافة لاعب"
            onAddNew={onAddPlayer}
          />
        </div>
        {/* Sub-for */}
        <div className="min-w-0 flex-1">
          <Combobox
            options={starterOptions}
            value={row.subForId}
            onChange={(v) => onPatch({ subForId: v })}
            placeholder="بديلًا لـ…"
          />
        </div>
        <button
          type="button"
          onClick={onRemove}
          className="shrink-0 rounded-md p-1.5 text-ink-soft opacity-0 hover:bg-red-50 hover:text-red-600 group-hover:opacity-100"
          aria-label="حذف"
        >
          ✕
        </button>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-3 px-1 text-[11px] text-ink-soft">
        <div className="flex items-center gap-1">
          <PositionSelect
            value={row.position}
            onChange={(v) => onPatch({ position: v })}
          />
        </div>
        <label className="flex items-center gap-1">
          <input
            type="checkbox"
            checked={row.minuteUnknown}
            onChange={(e) => onPatch({ minuteUnknown: e.target.checked })}
          />
          دقيقة غير معروفة
        </label>
      </div>
    </div>
  )
}

/** Compact yellow/red card chip: click to enable, then set minute. */
function CardChip({
  color,
  value,
  onChange,
}: {
  color: 'yellow' | 'red'
  value: string
  onChange: (v: string) => void
}) {
  const active = value !== ''
  const cls =
    color === 'yellow'
      ? active
        ? 'bg-amber-400 text-white'
        : 'bg-ground text-ink-soft hover:bg-amber-100'
      : active
        ? 'bg-red-500 text-white'
        : 'bg-ground text-ink-soft hover:bg-red-100'
  if (active) {
    return (
      <input
        dir="ltr"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={(e) => e.target.value === '' && onChange('')}
        title={color === 'yellow' ? 'بطاقة صفراء' : 'بطاقة حمراء'}
        className={`ltr-nums h-7 w-10 shrink-0 rounded-md text-center text-xs font-bold outline-none ${cls}`}
      />
    )
  }
  return (
    <button
      type="button"
      onClick={() => onChange('0')}
      title={color === 'yellow' ? 'إضافة بطاقة صفراء' : 'إضافة بطاقة حمراء'}
      className={`h-7 w-5 shrink-0 rounded-sm text-[10px] ${cls}`}
      aria-label={color === 'yellow' ? 'بطاقة صفراء' : 'بطاقة حمراء'}
    />
  )
}

// ---- sources ----
function SourcesSection({
  rows,
  sourceOptions,
  onChange,
  onAddSource,
}: {
  rows: SourceLinkRow[]
  sourceOptions: ComboOption[]
  onChange: (rows: SourceLinkRow[]) => void
  onAddSource: (term: string) => void
}) {
  function patch(key: string, updates: Partial<SourceLinkRow>) {
    onChange(rows.map((r) => (r.key === key ? { ...r, ...updates } : r)))
  }
  return (
    <div className="flex flex-col gap-3">
      {rows.length === 0 && (
        <p className="text-xs text-zinc-400">لا مصادر مرتبطة بعد.</p>
      )}
      {rows.map((r) => (
        <div key={r.key} className="rounded-lg border border-zinc-200 p-2">
          <Combobox
            options={sourceOptions}
            value={r.sourceId || null}
            onChange={(v) => patch(r.key, { sourceId: v ?? '' })}
            placeholder="اختر مصدرًا…"
            addNewLabel="إضافة مصدر"
            onAddNew={onAddSource}
          />
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_140px]">
            <Input
              placeholder="اقتباس / سياق"
              value={r.snippet}
              onChange={(e) => patch(r.key, { snippet: e.target.value })}
            />
            <Input
              placeholder="صفحة / وقت"
              value={r.page}
              onChange={(e) => patch(r.key, { page: e.target.value })}
            />
          </div>
          <button
            type="button"
            onClick={() => onChange(rows.filter((x) => x.key !== r.key))}
            className="mt-1 text-xs text-zinc-400 hover:text-red-600"
          >
            إزالة
          </button>
        </div>
      ))}
      <Button
        variant="secondary"
        onClick={() =>
          onChange([
            ...rows,
            { key: rid(), sourceId: '', snippet: '', page: '' },
          ])
        }
      >
        + ربط مصدر
      </Button>
    </div>
  )
}

// ---- helpers ----
function clampCount(v: string): number {
  const n = parseInt(v, 10)
  if (Number.isNaN(n) || n < 0) return 0
  return Math.min(n, 30)
}
function numOrNull(v: string): number | null {
  const n = parseInt(v, 10)
  return Number.isNaN(n) ? null : n
}
let ridCounter = 0
function rid(): string {
  // Monotonic counter (not Math.random) so generated row keys never collide —
  // a duplicate React key would silently merge two rows into one.
  ridCounter += 1
  return `r${ridCounter}`
}
function blankLineupPlayer(isStarter: boolean): LineupPlayer {
  return {
    key: rid(),
    playerId: null,
    shirt: '',
    position: '',
    isStarter,
    minuteIn: '',
    minuteOut: '',
    minuteUnknown: false,
    yellow: '',
    red: '',
    subForId: null,
  }
}

/** Convert the lineup UI state into appearances + substitutions rows. */
function buildLineupPayload(
  lineup: Lineup,
  homeTeamId: string,
  awayTeamId: string,
  matchMinutes: number, // 90, or 120 when the match went to extra time
) {
  const appearanceRows: Record<string, unknown>[] = []
  const substitutionRows: Record<string, unknown>[] = []

  // When each player left the pitch: a substitute coming on for a starter means
  // that starter went off at the sub's entry minute.
  const offAt = new Map<string, number>()
  for (const side of ['home', 'away'] as Side[]) {
    for (const r of lineup[side]) {
      if (!r.isStarter && r.subForId) {
        const min = numOrNull(r.minuteIn)
        if (min != null) offAt.set(r.subForId, min)
      }
    }
  }

  for (const side of ['home', 'away'] as Side[]) {
    const teamId = side === 'home' ? homeTeamId : awayTeamId
    for (const r of lineup[side]) {
      if (!r.playerId) continue

      // Auto-calculate minutes (spec §38). Unknown participation stays null.
      let minuteIn: number | null
      let minuteOut: number | null
      let minutesPlayed: number | null
      if (r.minuteUnknown) {
        minuteIn = null
        minuteOut = null
        minutesPlayed = null
      } else if (r.isStarter) {
        minuteIn = 0
        minuteOut = offAt.get(r.playerId) ?? matchMinutes
        minutesPlayed = minuteOut - minuteIn
      } else {
        minuteIn = numOrNull(r.minuteIn)
        minuteOut = r.playerId ? (offAt.get(r.playerId) ?? matchMinutes) : null
        minutesPlayed =
          minuteIn != null && minuteOut != null ? minuteOut - minuteIn : null
      }

      appearanceRows.push({
        team_id: teamId,
        player_id: r.playerId,
        is_starter: r.isStarter,
        shirt_number: r.shirt || null,
        position: r.position || null,
        minute_in: minuteIn,
        minute_out: minuteOut,
        minutes_played: minutesPlayed,
        participated_minute_unknown: r.minuteUnknown,
        yellow_card_minute: r.yellow || null,
        red_card_minute: r.red || null,
      })
      // A substitute linked to a starter creates a substitution row.
      if (!r.isStarter && r.subForId) {
        substitutionRows.push({
          team_id: teamId,
          minute: r.minuteIn || null,
          player_out_id: r.subForId,
          player_in_id: r.playerId,
        })
      }
    }
  }
  return { appearanceRows, substitutionRows }
}
function resize(current: GoalSlot[], target: number, side: Side): GoalSlot[] {
  if (current.length === target) return current
  if (current.length > target) return current.slice(0, target)
  const next = [...current]
  while (next.length < target) {
    next.push({
      key: `${side}-${rid()}`,
      side,
      scorerId: null,
      minute: '',
      minuteUnknown: false,
      isOwnGoal: false,
    })
  }
  return next
}
async function resolveCompetitionSeason(
  competitionId: string,
  seasonId: string,
): Promise<string> {
  const { data: existing } = await supabase
    .from('competition_seasons')
    .select('id')
    .eq('competition_id', competitionId)
    .eq('season_id', seasonId)
    .maybeSingle()
  if (existing) return existing.id
  const { data, error } = await supabase
    .from('competition_seasons')
    .insert({ competition_id: competitionId, season_id: seasonId })
    .select('id')
    .single()
  if (error) throw error
  return data.id
}
