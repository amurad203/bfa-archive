import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import {
  useCoaches,
  useCompetitions,
  usePlayers,
  useSeasons,
  useReferees,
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
import {
  CardsSection,
  DataStatusSection,
  DecisionFields,
  SubstitutionsSection,
} from './matchEvents'
import {
  emptyTotals,
  legacyDecidedBy,
  minutesFor,
  statusPayload,
  type CardRow,
  type CardTotals,
  type DataStatus,
  type SubEvent,
} from '@/lib/matchEvents'
import {
  GROUP_LETTERS,
  KO_ROUNDS,
  LEGS,
  STAGE_TYPES,
  buildStage,
  defaultStageType,
  emptyStage,
  parseStage,
  type StageParts,
  type StageType,
} from '@/lib/stage'
import { AuditTimeline } from '@/components/AuditTimeline'
import { ClaimsPanel, EventSources } from './SourcingPanels'
import { IncidentsPanel } from './IncidentsPanel'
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
  /** Who made the goal — optional, only when documented. */
  assistId: string | null
  minute: string
  minuteUnknown: boolean
  isOwnGoal: boolean
  isPenalty: boolean
  /** Decisive property — independent of how it was scored. */
  decisive: '' | 'golden' | 'silver'
  id?: string // goals.id once saved (kept so linked data survives)
}

interface LineupPlayer {
  key: string
  id?: string // appearances.id once saved
  playerId: string | null
  shirt: string
  position: string
  isStarter: boolean
  isCaptain: boolean
  /** Named in the squad but did not take part. */
  squadOnly?: boolean
  /** Minutes as saved, kept when this save cannot calculate them. */
  stored?: {
    playerId: string
    isStarter: boolean
    minuteIn: number | null
    minuteOut: number | null
    minutes: number | null
  }
}

interface ShootoutKick {
  key: string
  side: Side
  playerId: string | null
  scored: boolean
}

interface MissedPen {
  key: string
  side: Side
  playerId: string | null
  minute: string
  outcome: string
}

type OfficialRole = 'referee' | 'assistant_1' | 'assistant_2' | 'fourth' | 'var'
type Officials = Record<OfficialRole, string | null>
const OFFICIAL_ROLES: { role: OfficialRole; label: string }[] = [
  { role: 'referee', label: 'حكم الساحة' },
  { role: 'assistant_1', label: 'المساعد الأول' },
  { role: 'assistant_2', label: 'المساعد الثاني' },
  { role: 'fourth', label: 'الحكم الرابع' },
  { role: 'var', label: 'حكم الفيديو (VAR)' },
]
const emptyOfficials = (): Officials => ({
  referee: null,
  assistant_1: null,
  assistant_2: null,
  fourth: null,
  var: null,
})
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
  | { kind: 'official'; role: OfficialRole }
  | { kind: 'shootout_player'; rowKey: string }
  | { kind: 'missed_pen_player'; rowKey: string }
  | { kind: 'card_player'; rowKey: string }
  | { kind: 'sub_player'; rowKey: string; field: 'outId' | 'inId' }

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
  const referees = useReferees()

  // ---- form state ----
  const [section, setSection] = useState<Section>('local')
  const [nationalCategory, setNationalCategory] = useState('senior')
  const [seasonId, setSeasonId] = useState('')
  const [competitionId, setCompetitionId] = useState<string | null>(null)
  const [stageParts, setStageParts] = useState<StageParts>(emptyStage())
  // Stored as one text column; built from round type + detail.
  const stage = buildStage(stageParts)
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
  const [homeHt, setHomeHt] = useState('')
  const [awayHt, setAwayHt] = useState('')
  const [attendance, setAttendance] = useState('')
  const [officials, setOfficials] = useState<Officials>(emptyOfficials)
  // Free-text referee from records entered before referees were entities;
  // carried through on save so it isn't lost.
  const [legacyReferee, setLegacyReferee] = useState<string | null>(null)
  const [shootout, setShootout] = useState<ShootoutKick[]>([])
  const [missedPens, setMissedPens] = useState<MissedPen[]>([])
  const [cards, setCards] = useState<CardRow[]>([])
  const [cardTotals, setCardTotals] = useState<CardTotals>(emptyTotals)
  const [subs, setSubs] = useState<SubEvent[]>([])
  const [dataStatus, setDataStatus] = useState<DataStatus>({})
  const [decisionMethod, setDecisionMethod] = useState('')
  const [endedMinute, setEndedMinute] = useState('')
  const [score90, setScore90] = useState({ home: '', away: '' })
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
    setStageParts(emptyStage())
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
    setHomeHt('')
    setAwayHt('')
    setAttendance('')
    setOfficials(emptyOfficials())
    setLegacyReferee(null)
    setShootout([])
    setMissedPens([])
    setCards([])
    setCardTotals(emptyTotals())
    setSubs([])
    setDataStatus({})
    setDecisionMethod('')
    setEndedMinute('')
    setScore90({ home: '', away: '' })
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
  const refereeOptions: ComboOption[] = useMemo(
    () =>
      (referees.data ?? []).map((r) => ({
        id: r.id,
        label: r.name_ar,
        sublabel: r.name_en,
        group: (!r.country_code || r.country_code === 'BH'
          ? 'bh'
          : 'foreign') as 'bh' | 'foreign',
      })),
    [referees.data],
  )
  // Players picked in a side's lineup, so shootout / missed-penalty pickers
  // offer that team's squad first. Falls back to everyone when no lineup.
  const lineupIds = useMemo(
    () => ({
      home: lineup.home.map((r) => r.playerId).filter(Boolean) as string[],
      away: lineup.away.map((r) => r.playerId).filter(Boolean) as string[],
    }),
    [lineup],
  )
  // Picker order for events (brief §35.3): the match lineup first, then the
  // team's documented players in the same season, then everyone.
  const squad = useQuery({
    queryKey: ['season-squad', seasonId, homeTeamId, awayTeamId],
    enabled: !!seasonId && (!!homeTeamId || !!awayTeamId),
    queryFn: async () => {
      const teams = [homeTeamId, awayTeamId].filter(Boolean) as string[]
      const { data: ms } = await supabase
        .from('matches')
        .select('id')
        .eq('season_id', seasonId)
        .is('deleted_at', null)
        .or(
          `home_team_id.in.(${teams.join(',')}),away_team_id.in.(${teams.join(',')})`,
        )
      const ids = (ms ?? []).map((m: { id: string }) => m.id)
      if (ids.length === 0)
        return { home: [] as string[], away: [] as string[] }
      const [apps, scorers] = await Promise.all([
        supabase
          .from('appearances')
          .select('player_id, team_id')
          .in('match_id', ids)
          .in('team_id', teams)
          .is('deleted_at', null),
        supabase
          .from('goals')
          .select('scorer_player_id, team_id')
          .in('match_id', ids)
          .in('team_id', teams)
          .eq('is_own_goal', false)
          .is('deleted_at', null),
      ])
      const of = (t: string | null) =>
        t
          ? [
              ...new Set([
                ...(
                  (apps.data ?? []) as { player_id: string; team_id: string }[]
                )
                  .filter((x) => x.team_id === t)
                  .map((x) => x.player_id),
                ...(
                  (scorers.data ?? []) as {
                    scorer_player_id: string | null
                    team_id: string
                  }[]
                )
                  .filter((x) => x.team_id === t && x.scorer_player_id)
                  .map((x) => x.scorer_player_id!),
              ]),
            ]
          : []
      return { home: of(homeTeamId), away: of(awayTeamId) }
    },
  })
  const pickerIds = useMemo(
    () => ({
      home: [...new Set([...lineupIds.home, ...(squad.data?.home ?? [])])],
      away: [...new Set([...lineupIds.away, ...(squad.data?.away ?? [])])],
    }),
    [lineupIds, squad.data],
  )
  // Rules recorded for this competition season (brief §34.7) — used only for
  // review warnings, never to block saving.
  const rules = useQuery({
    queryKey: ['form-rules', competitionId, seasonId],
    enabled: !!competitionId && !!seasonId,
    queryFn: async () => {
      const { data: cs } = await supabase
        .from('competition_seasons')
        .select('id')
        .eq('competition_id', competitionId!)
        .eq('season_id', seasonId)
        .maybeSingle()
      if (!cs) return null
      const { data } = await supabase
        .from('competition_rules')
        .select(
          'golden_goal, silver_goal, away_goals, penalty_shootout, replays, extra_time_minutes',
        )
        .eq('competition_season_id', cs.id)
        .maybeSingle()
      return data as {
        golden_goal: boolean | null
        silver_goal: boolean | null
        away_goals: boolean | null
        penalty_shootout: boolean | null
        replays: boolean | null
        extra_time_minutes: number | null
      } | null
    },
  })
  const sideOptions = useMemo(() => {
    const forSide = (side: Side): ComboOption[] => {
      const ids = new Set(
        lineup[side].map((r) => r.playerId).filter(Boolean) as string[],
      )
      if (ids.size === 0) return playerOptions
      return playerOptions.filter((o) => ids.has(o.id))
    }
    return { home: forSide('home'), away: forSide('away') }
  }, [lineup, playerOptions])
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
      setStageParts(parseStage(m.stage))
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
      setHomeHt(m.home_score_ht?.toString() ?? '')
      setAwayHt(m.away_score_ht?.toString() ?? '')
      setAttendance(m.attendance?.toString() ?? '')
      setLegacyReferee(m.referee_name ?? null)
      setDecisionMethod(m.decision_method ?? '')
      setEndedMinute(m.ended_minute?.toString() ?? '')
      setScore90({
        home: m.home_score_90?.toString() ?? '',
        away: m.away_score_90?.toString() ?? '',
      })

      // Section: national team if either side is one, otherwise by the
      // competition's scope (local vs external), otherwise friendly.
      const { data: sideTeams } = await supabase
        .from('teams')
        .select('id, team_type, age_category')
        .in('id', [m.home_team_id, m.away_team_id])
      const national = (sideTeams ?? []).find(
        (t) => t.team_type === 'national_team',
      )
      let compScope: string | null = null
      if (m.competition_season_id) {
        const { data: cs } = await supabase
          .from('competition_seasons')
          .select('competition_id, competition:competition_id(scope)')
          .eq('id', m.competition_season_id)
          .single()
        if (active && cs) {
          setCompetitionId(cs.competition_id)
          compScope = (cs.competition as any)?.scope ?? null
        }
      }
      if (!active) return
      if (national) {
        setSection('national_team')
        setNationalCategory(national.age_category ?? 'senior')
      } else if (m.competition_season_id) {
        setSection(compScope && compScope !== 'local' ? 'external' : 'local')
      } else {
        setSection('friendly')
      }
      setGoals(
        (gs ?? []).map((g, i) => ({
          key: `db-${g.id ?? i}`,
          side: g.team_id === m.home_team_id ? 'home' : 'away',
          scorerId: g.scorer_player_id,
          assistId: g.assist_player_id ?? null,
          minute: g.minute?.toString() ?? '',
          minuteUnknown: g.minute == null,
          isOwnGoal: g.is_own_goal,
          isPenalty: g.is_penalty,
          decisive: g.decisive ?? '',
          id: g.id,
        })),
      )

      // Children, so an edit-save doesn't wipe them.
      const [
        { data: apps },
        { data: subsData },
        { data: links },
        { data: offs },
        { data: kicks },
        { data: missed },
        { data: cardRows },
        { data: totalRows },
        { data: statusRows },
      ] = await Promise.all([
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
        supabase
          .from('match_officials')
          .select('role, referee_id')
          .eq('match_id', id!),
        supabase
          .from('shootout_kicks')
          .select('*')
          .eq('match_id', id!)
          .order('kick_order'),
        supabase
          .from('missed_penalties')
          .select('*')
          .eq('match_id', id!)
          .order('minute', { nullsFirst: false }),
        supabase
          .from('match_cards')
          .select('*')
          .eq('match_id', id!)
          .order('minute', { nullsFirst: false }),
        supabase.from('match_card_totals').select('*').eq('match_id', id!),
        supabase.from('match_data_status').select('*').eq('match_id', id!),
      ])
      if (!active) return
      const offsMap = emptyOfficials()
      for (const o of offs ?? []) {
        if (o.role in offsMap) offsMap[o.role as OfficialRole] = o.referee_id
      }
      setOfficials(offsMap)
      setShootout(
        (kicks ?? []).map((k) => ({
          key: `db-${k.id}`,
          side: k.team_id === m.home_team_id ? 'home' : 'away',
          playerId: k.player_id,
          scored: k.scored,
        })),
      )
      setMissedPens(
        (missed ?? []).map((p) => ({
          key: `db-${p.id}`,
          side: p.team_id === m.home_team_id ? 'home' : 'away',
          playerId: p.player_id,
          minute: p.minute?.toString() ?? '',
          outcome: p.outcome ?? '',
        })),
      )
      const sideOf = (teamId: string | null): 'home' | 'away' =>
        teamId === m.away_team_id ? 'away' : 'home'
      setSubs(
        (subsData ?? []).map((x) => ({
          key: `db-${x.id}`,
          id: x.id,
          side: sideOf(x.team_id),
          minute: x.minute?.toString() ?? '',
          outId: x.player_out_id,
          inId: x.player_in_id,
        })),
      )
      setCards(
        (cardRows ?? []).map((c): CardRow => ({
          key: `db-${c.id}`,
          id: c.id,
          side: sideOf(c.team_id),
          who:
            c.coach_id || c.person_role === 'coach'
              ? 'coach'
              : c.player_id
                ? 'player'
                : 'unknown',
          playerId: c.player_id,
          coachId: c.coach_id,
          cardType: c.card_type,
          minute: c.minute?.toString() ?? '',
          role: c.person_role ?? 'unknown',
          reason: c.reason ?? '',
        })),
      )
      const totals = emptyTotals()
      for (const t of totalRows ?? [])
        totals[sideOf(t.team_id)] = {
          yellows: t.yellows?.toString() ?? '',
          reds: t.reds?.toString() ?? '',
        }
      setCardTotals(totals)
      const ds: DataStatus = {}
      for (const r of statusRows ?? [])
        ds[
          r.data_type === 'lineup' ? `lineup:${sideOf(r.team_id)}` : r.data_type
        ] = r.status
      setDataStatus(ds)
      const toRow = (a: Record<string, unknown>): LineupPlayer => ({
        key: `db-${a.id}`,
        id: a.id as string,
        playerId: a.player_id as string,
        shirt: (a.shirt_number as number | null)?.toString() ?? '',
        position: (a.position as string | null) ?? '',
        isStarter: a.is_starter as boolean,
        isCaptain: Boolean(a.is_captain),
        squadOnly: a.participation === 'squad_only',
        stored:
          a.minutes_played != null ||
          a.minute_in != null ||
          a.minute_out != null
            ? {
                playerId: a.player_id as string,
                isStarter: a.is_starter as boolean,
                minuteIn: (a.minute_in as number | null) ?? null,
                minuteOut: (a.minute_out as number | null) ?? null,
                minutes: (a.minutes_played as number | null) ?? null,
              }
            : undefined,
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

  // ---- a golden/silver goal suggests the decision method (never forced) ----
  const suggestedFor = useRef('')
  useEffect(() => {
    const kind = goals.some((g) => g.decisive === 'golden')
      ? 'golden'
      : goals.some((g) => g.decisive === 'silver')
        ? 'silver'
        : ''
    // Suggest once per newly marked goal; clearing the method stays cleared.
    if (!kind || suggestedFor.current === kind) return
    suggestedFor.current = kind
    setDecisionMethod((m) => m || `${kind}_goal`)
  }, [goals])

  // ---- suggest the round type from the competition (league → دوري…) ----
  useEffect(() => {
    if (isEdit || !competitionId) return
    const type = competitions.data?.find(
      (c) => c.id === competitionId,
    )?.competition_type
    const suggested = defaultStageType(type)
    if (suggested)
      setStageParts((p) => (p.type === '' ? emptyStage(suggested) : p))
  }, [competitionId, competitions.data, isEdit])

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
        homeHt,
        awayHt,
        attendance,
        officials,
        shootout,
        missedPens,
        cards,
        cardTotals,
        subs,
        dataStatus,
        decisionMethod,
        endedMinute,
        score90,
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
    homeHt,
    awayHt,
    attendance,
    officials,
    shootout,
    missedPens,
    cards,
    cardTotals,
    subs,
    dataStatus,
    decisionMethod,
    endedMinute,
    score90,
  ])

  function restoreDraft() {
    const raw = localStorage.getItem(draftKeyFor(userId))
    if (!raw) return
    const d = JSON.parse(raw)
    setSection(d.section)
    setNationalCategory(d.nationalCategory)
    setSeasonId(d.seasonId)
    setCompetitionId(d.competitionId)
    setStageParts(parseStage(d.stage))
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
    setHomeHt(d.homeHt ?? '')
    setAwayHt(d.awayHt ?? '')
    setAttendance(d.attendance ?? '')
    setOfficials({ ...emptyOfficials(), ...(d.officials ?? {}) })
    setShootout(d.shootout ?? [])
    setMissedPens(d.missedPens ?? [])
    setCards(d.cards ?? [])
    setCardTotals(d.cardTotals ?? emptyTotals())
    setSubs(d.subs ?? [])
    setDataStatus(d.dataStatus ?? {})
    setDecisionMethod(d.decisionMethod ?? '')
    setEndedMinute(d.endedMinute ?? '')
    setScore90(d.score90 ?? { home: '', away: '' })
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
    } else if (t.kind === 'official') {
      setOfficials((prev) => ({ ...prev, [t.role]: newId }))
    } else if (t.kind === 'shootout_player') {
      setShootout((prev) =>
        prev.map((k) => (k.key === t.rowKey ? { ...k, playerId: newId } : k)),
      )
    } else if (t.kind === 'card_player') {
      setCards((prev) =>
        prev.map((c) => (c.key === t.rowKey ? { ...c, playerId: newId } : c)),
      )
    } else if (t.kind === 'sub_player') {
      setSubs((prev) =>
        prev.map((x) => (x.key === t.rowKey ? { ...x, [t.field]: newId } : x)),
      )
    } else if (t.kind === 'missed_pen_player') {
      setMissedPens((prev) =>
        prev.map((p) => (p.key === t.rowKey ? { ...p, playerId: newId } : p)),
      )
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
          assist_player_id: g.isOwnGoal ? null : g.assistId,
          minute: g.minuteUnknown ? null : numOrNull(g.minute),
          is_own_goal: g.isOwnGoal,
          is_penalty: !g.isOwnGoal && g.isPenalty,
          goal_type: g.isOwnGoal ? 'own_goal' : g.isPenalty ? 'penalty' : null,
          decisive: g.decisive || null,
          id: g.id ?? null,
        }
      })

      const teamOf = (side: Side) => (side === 'home' ? homeTeamId : awayTeamId)
      // Kick order is per team (1, 2, 3… for each side), as entered.
      const orderBySide = { home: 0, away: 0 }
      const shootoutRows = shootout.map((k) => ({
        team_id: teamOf(k.side),
        player_id: k.playerId,
        kick_order: ++orderBySide[k.side],
        scored: k.scored,
      }))
      const missedRows = missedPens.map((p) => ({
        team_id: teamOf(p.side),
        player_id: p.playerId,
        minute: numOrNull(p.minute),
        outcome: p.outcome || null,
      }))
      const officialRows = OFFICIAL_ROLES.filter((o) => officials[o.role]).map(
        (o) => ({ role: o.role, referee_id: officials[o.role] }),
      )

      const hasPens = homePens !== '' && awayPens !== ''
      const decidedBy = legacyDecidedBy(decisionMethod, hasPens, extraTime)

      // Minutes only where known (never an assumed 90): came on / went off
      // from the substitutions list, sending-off from the cards list, and the
      // full match only when that team's substitutions are marked complete.
      const end =
        numOrNull(endedMinute) ??
        (['golden_goal', 'silver_goal'].includes(decisionMethod)
          ? null
          : extraTime
            ? 120
            : 90)
      const appearanceRows: Record<string, unknown>[] = []
      for (const side of ['home', 'away'] as Side[]) {
        const subsIn = new Map<string, number | null>()
        const subsOut = new Map<string, number | null>()
        for (const x of subs.filter((x) => x.side === side)) {
          if (x.inId) subsIn.set(x.inId, numOrNull(x.minute))
          if (x.outId) subsOut.set(x.outId, numOrNull(x.minute))
        }
        const sentOff = new Map<string, number | null>()
        for (const c of cards.filter((c) => c.side === side && c.playerId))
          if (c.cardType !== 'yellow')
            sentOff.set(c.playerId!, numOrNull(c.minute))
        const st = dataStatus.substitutions
        const subsComplete = st === 'complete' || st === 'none_confirmed'
        for (const r of lineup[side]) {
          if (!r.playerId) continue
          let t = minutesFor(r, {
            subsIn,
            subsOut,
            sentOff,
            subsComplete,
            matchEnd: end,
          })
          // Never erase minutes already saved: when they cannot be worked out
          // now (e.g. substitutions not marked complete), keep the stored
          // values as long as it is still the same player in the same role.
          const kept = r.stored
          if (
            t.minutes == null &&
            kept &&
            !r.squadOnly &&
            kept.playerId === r.playerId &&
            kept.isStarter === r.isStarter
          )
            t = {
              minuteIn: t.minuteIn ?? kept.minuteIn,
              minuteOut: t.minuteOut ?? kept.minuteOut,
              minutes: kept.minutes,
            }
          appearanceRows.push({
            id: r.id ?? null,
            team_id: teamOf(side),
            player_id: r.playerId,
            is_starter: r.isStarter,
            is_captain: r.isCaptain,
            participation: r.squadOnly
              ? 'squad_only'
              : r.isStarter
                ? 'starter'
                : 'substitute',
            shirt_number: r.shirt || null,
            position: r.position || null,
            minute_in: t.minuteIn,
            minute_out: t.minuteOut,
            minutes_played: t.minutes,
            participated_minute_unknown: !r.squadOnly && t.minutes == null,
          })
        }
      }
      const substitutionRows = subs
        .filter((x) => x.inId || x.outId)
        .map((x) => ({
          id: x.id ?? null,
          team_id: teamOf(x.side),
          minute: numOrNull(x.minute),
          player_out_id: x.outId,
          player_in_id: x.inId,
        }))
      const cardRowsOut = cards.map((c) => ({
        id: c.id ?? null,
        team_id: teamOf(c.side),
        player_id: c.who === 'player' ? c.playerId : null,
        coach_id: c.who === 'coach' ? c.coachId : null,
        card_type: c.cardType,
        minute: numOrNull(c.minute),
        person_role: c.who === 'coach' ? 'coach' : c.role,
        reason: c.reason || null,
      }))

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
          home_score_ht: status === 'played' ? numOrNull(homeHt) : null,
          away_score_ht: status === 'played' ? numOrNull(awayHt) : null,
          attendance: numOrNull(attendance),
          referee_name: legacyReferee,
          decided_by: decidedBy,
          decision_method: decisionMethod || null,
          ended_minute: numOrNull(endedMinute),
          home_score_90: numOrNull(score90.home),
          away_score_90: numOrNull(score90.away),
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
        cards: cardRowsOut,
        card_totals: (['home', 'away'] as Side[]).map((side) => ({
          team_id: teamOf(side),
          yellows: numOrNull(cardTotals[side].yellows),
          reds: numOrNull(cardTotals[side].reds),
        })),
        data_status: statusPayload(dataStatus, homeTeamId!, awayTeamId!),
        officials: officialRows,
        shootout: hasPens ? shootoutRows : [],
        missed_penalties: status === 'played' ? missedRows : [],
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
  // Events after a golden goal: a review note only — discipline after the
  // final whistle is legitimate, so nothing is blocked or removed.
  const golden = goals.find((g) => g.decisive === 'golden' && g.minute !== '')
  if (golden) {
    const gm = Number(golden.minute)
    const later =
      goals.filter((g) => g !== golden && Number(g.minute) > gm).length +
      subs.filter((x) => Number(x.minute) > gm).length
    if (later > 0)
      warnings.push(
        `${later} حدث مسجّل بعد الهدف الذهبي (د ${gm}) — للمراجعة فقط، لا يمنع الحفظ.`,
      )
  }
  if (goals.filter((g) => g.decisive === 'golden').length > 1)
    warnings.push('أكثر من هدف ذهبي في المباراة نفسها.')
  const r = rules.data
  if (r) {
    const note = ' حسب قوانين هذه النسخة المسجلة — للمراجعة فقط.'
    if (
      r.golden_goal === false &&
      (goals.some((g) => g.decisive === 'golden') ||
        decisionMethod === 'golden_goal')
    )
      warnings.push(`الهدف الذهبي غير معتمد${note}`)
    if (
      r.silver_goal === false &&
      (goals.some((g) => g.decisive === 'silver') ||
        decisionMethod === 'silver_goal')
    )
      warnings.push(`الهدف الفضي غير معتمد${note}`)
    if (
      r.penalty_shootout === false &&
      (decisionMethod === 'penalties' || homePens !== '' || awayPens !== '')
    )
      warnings.push(`ركلات الترجيح غير معتمدة${note}`)
    if (r.away_goals === false && decisionMethod === 'away_goals')
      warnings.push(`قاعدة الأهداف خارج الأرض غير معتمدة${note}`)
    if (r.replays === false && decisionMethod === 'replay')
      warnings.push(`إعادة المباريات غير معتمدة${note}`)
    if (
      r.extra_time_minutes === 0 &&
      (extraTime ||
        ['extra_time', 'golden_goal', 'silver_goal'].includes(decisionMethod))
    )
      warnings.push(`لا وقت إضافي في هذه النسخة${note}`)
  }
  for (const side of ['home', 'away'] as const) {
    if (lineupIds[side].length === 0) continue
    const outside = cards.filter(
      (c) =>
        c.side === side &&
        c.who === 'player' &&
        c.playerId &&
        !lineupIds[side].includes(c.playerId),
    ).length
    if (outside > 0)
      warnings.push(
        `${outside} بطاقة للاعب غير موجود في تشكيلة ${side === 'home' ? homeTeamName : awayTeamName} — للمراجعة فقط.`,
      )
  }
  const goalsMissingScorer = goals.filter((g) => !g.scorerId).length
  if (goalsMissingScorer > 0)
    warnings.push(`${goalsMissingScorer} هدف بلا هدّاف معروف.`)
  if (
    (homeHt !== '' && clampCount(homeHt) > clampCount(homeScore)) ||
    (awayHt !== '' && clampCount(awayHt) > clampCount(awayScore))
  )
    warnings.push('نتيجة الشوط الأول أكبر من النتيجة النهائية.')
  if (homePens !== '' && awayPens !== '' && shootout.length > 0) {
    const sh = shootout.filter((k) => k.side === 'home' && k.scored).length
    const sa = shootout.filter((k) => k.side === 'away' && k.scored).length
    if (sh !== clampCount(homePens) || sa !== clampCount(awayPens))
      warnings.push(
        `ركلات الترجيح المسجّلة (${sh}–${sa}) لا تطابق النتيجة (${homePens}–${awayPens}).`,
      )
  }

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

            <StageFields value={stageParts} onChange={setStageParts} />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
                {/* Half-time score */}
                <div className="mt-3 flex items-center justify-center gap-2 border-t border-line pt-3">
                  <input
                    type="number"
                    min={0}
                    dir="ltr"
                    placeholder="—"
                    aria-label={`الشوط الأول — ${homeTeamName}`}
                    value={homeHt}
                    onChange={(e) => setHomeHt(e.target.value)}
                    className="ltr-nums h-9 w-14 rounded-lg border border-line bg-white text-center text-sm font-bold text-ink outline-none focus:border-brand-500"
                  />
                  <span className="text-xs font-medium text-ink-soft">
                    الشوط الأول
                  </span>
                  <input
                    type="number"
                    min={0}
                    dir="ltr"
                    placeholder="—"
                    aria-label={`الشوط الأول — ${awayTeamName}`}
                    value={awayHt}
                    onChange={(e) => setAwayHt(e.target.value)}
                    className="ltr-nums h-9 w-14 rounded-lg border border-line bg-white text-center text-sm font-bold text-ink outline-none focus:border-brand-500"
                  />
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
                <Field label="وقت إضافي">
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

            {status === 'played' && (
              <DecisionFields
                method={decisionMethod}
                onMethod={setDecisionMethod}
                endedMinute={endedMinute}
                onEndedMinute={setEndedMinute}
                score90={score90}
                onScore90={setScore90}
                showScore90={
                  extraTime ||
                  [
                    'golden_goal',
                    'silver_goal',
                    'extra_time',
                    'penalties',
                  ].includes(decisionMethod)
                }
                homeName={homeTeamName}
                awayName={awayTeamName}
                hint="مستقلة عن النتيجة؛ تأهل بالمجموع أو بالأهداف خارج الأرض يُحدَّد هنا"
              />
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_160px]">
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
              <Field label="الحضور الجماهيري">
                <Input
                  type="number"
                  min={0}
                  dir="ltr"
                  placeholder="—"
                  value={attendance}
                  onChange={(e) => setAttendance(e.target.value)}
                />
              </Field>
            </div>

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

        {/* Officials */}
        <Card>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-bold text-zinc-700">طاقم التحكيم</h2>
            {legacyReferee && !officials.referee && (
              <span className="rounded bg-amber-50 px-2 py-1 text-xs text-amber-700">
                مسجّل سابقًا كنص: {legacyReferee}
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {OFFICIAL_ROLES.map((o) => (
              <Field key={o.role} label={o.label}>
                <Combobox
                  options={refereeOptions}
                  value={officials[o.role]}
                  onChange={(v) =>
                    setOfficials((prev) => ({ ...prev, [o.role]: v }))
                  }
                  placeholder="اختر الحكم…"
                  addNewLabel="إضافة حكم"
                  onAddNew={(term) =>
                    setQuick({
                      entity: 'referee',
                      target: { kind: 'official', role: o.role },
                      term,
                    })
                  }
                />
              </Field>
            ))}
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
            <h2 className="mb-1 font-bold text-zinc-700">التشكيلة</h2>
            <p className="mb-3 text-xs text-ink-soft">
              اختيارية — الأهداف والبطاقات والتبديلات تُسجَّل في أقسامها دون
              الحاجة إليها.
            </p>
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

        {status === 'played' && homePens !== '' && awayPens !== '' && (
          <Card>
            <h2 className="mb-1 font-bold text-zinc-700">
              ركلات الترجيح — المسددون
            </h2>
            <p className="mb-3 text-xs text-ink-soft">
              بالترتيب. لا تُحتسب ضمن الأهداف.
            </p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {(['home', 'away'] as Side[]).map((side) => (
                <ShootoutColumn
                  key={side}
                  title={side === 'home' ? homeTeamName : awayTeamName}
                  side={side}
                  rows={shootout.filter((k) => k.side === side)}
                  playerOptions={sideOptions[side]}
                  onChange={setShootout}
                  onAddPlayer={(rowKey, term) =>
                    setQuick({
                      entity: 'player',
                      target: { kind: 'shootout_player', rowKey },
                      term,
                    })
                  }
                />
              ))}
            </div>
          </Card>
        )}

        {status === 'played' && (
          <Card>
            <h2 className="mb-3 font-bold text-zinc-700">البطاقات</h2>
            <CardsSection
              rows={cards}
              onChange={setCards}
              homeName={homeTeamName}
              awayName={awayTeamName}
              playerOptions={playerOptions}
              coachOptions={coachOptions}
              lineupIds={pickerIds}
              totals={cardTotals}
              onTotals={setCardTotals}
              onAddPlayer={(rowKey, term) =>
                setQuick({
                  entity: 'player',
                  target: { kind: 'card_player', rowKey },
                  term,
                })
              }
            />
          </Card>
        )}

        {status === 'played' && (
          <Card>
            <h2 className="mb-3 font-bold text-zinc-700">التبديلات</h2>
            <SubstitutionsSection
              rows={subs}
              onChange={setSubs}
              homeName={homeTeamName}
              awayName={awayTeamName}
              playerOptions={playerOptions}
              lineupIds={pickerIds}
              onAddPlayer={(rowKey, field, term) =>
                setQuick({
                  entity: 'player',
                  target: { kind: 'sub_player', rowKey, field },
                  term,
                })
              }
            />
          </Card>
        )}

        {status === 'played' && (
          <Card>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-bold text-zinc-700">ضربات جزاء مهدرة</h2>
              <Button
                variant="ghost"
                onClick={() =>
                  setMissedPens((prev) => [
                    ...prev,
                    {
                      key: rid(),
                      side: 'home',
                      playerId: null,
                      minute: '',
                      outcome: '',
                    },
                  ])
                }
              >
                + إضافة
              </Button>
            </div>
            {missedPens.length === 0 ? (
              <p className="text-xs text-ink-soft">لا ضربات جزاء مهدرة.</p>
            ) : (
              <div className="flex flex-col gap-2">
                {missedPens.map((p) => (
                  <MissedPenRow
                    key={p.key}
                    row={p}
                    homeName={homeTeamName}
                    awayName={awayTeamName}
                    playerOptions={sideOptions[p.side]}
                    onPatch={(u) =>
                      setMissedPens((prev) =>
                        prev.map((x) => (x.key === p.key ? { ...x, ...u } : x)),
                      )
                    }
                    onRemove={() =>
                      setMissedPens((prev) =>
                        prev.filter((x) => x.key !== p.key),
                      )
                    }
                    onAddPlayer={(term) =>
                      setQuick({
                        entity: 'player',
                        target: { kind: 'missed_pen_player', rowKey: p.key },
                        term,
                      })
                    }
                  />
                ))}
              </div>
            )}
          </Card>
        )}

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
          <h2 className="mb-3 font-bold text-zinc-700">حالة اكتمال البيانات</h2>
          <DataStatusSection
            value={dataStatus}
            onChange={setDataStatus}
            homeName={homeTeamName}
            awayName={awayTeamName}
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

        {isEdit && id && <EventSources matchId={id} />}
        {isEdit && id && (
          <IncidentsPanel
            matchId={id}
            teams={[
              { id: homeTeamId, name: homeTeamName },
              { id: awayTeamId, name: awayTeamName },
            ]}
            playerOptions={playerOptions}
            pickerIds={{
              ...(homeTeamId ? { [homeTeamId]: pickerIds.home } : {}),
              ...(awayTeamId ? { [awayTeamId]: pickerIds.away } : {}),
            }}
          />
        )}
        {isEdit && id && <ClaimsPanel entityType="match" entityId={id} />}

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
            {!g.isOwnGoal && (
              <div className="mt-2">
                <Combobox
                  options={playerOptions}
                  value={g.assistId}
                  onChange={(v) => patch(g.key, { assistId: v })}
                  placeholder="صانع الهدف (اختياري)…"
                />
              </div>
            )}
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
                    patch(g.key, {
                      isOwnGoal: e.target.checked,
                      isPenalty: e.target.checked ? false : g.isPenalty,
                    })
                  }
                />
                هدف في مرماه (عكسي)
              </label>
              <label className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={g.isPenalty}
                  disabled={g.isOwnGoal}
                  onChange={(e) =>
                    patch(g.key, { isPenalty: e.target.checked })
                  }
                />
                ضربة جزاء
              </label>
              <label className="flex items-center gap-1">
                خاصية الهدف:
                <select
                  value={g.decisive}
                  onChange={(e) =>
                    patch(g.key, {
                      decisive: e.target.value as GoalSlot['decisive'],
                    })
                  }
                  className={`min-h-7 rounded-md border px-1 text-xs outline-none ${
                    g.decisive === 'golden'
                      ? 'border-amber-400 bg-amber-50 text-amber-800'
                      : g.decisive === 'silver'
                        ? 'border-zinc-400 bg-zinc-100 text-zinc-700'
                        : 'border-zinc-300 bg-white'
                  }`}
                >
                  <option value="">عادي</option>
                  <option value="golden">هدف ذهبي</option>
                  <option value="silver">هدف فضي</option>
                </select>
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
  // One captain per side: picking one clears the others.
  function toggleCaptain(key: string) {
    onChange(
      rows.map((r) => ({
        ...r,
        isCaptain: r.key === key ? !r.isCaptain : false,
      })),
    )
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
              onToggleCaptain={() => toggleCaptain(r.key)}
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
  onToggleCaptain,
  onRemove,
  onAddPlayer,
}: {
  index: number
  row: LineupPlayer
  playerOptions: ComboOption[]
  onPatch: (u: Partial<LineupPlayer>) => void
  onToggleCaptain: () => void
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
      {/* Captain */}
      <button
        type="button"
        onClick={onToggleCaptain}
        title={row.isCaptain ? 'إلغاء شارة القائد' : 'قائد الفريق'}
        aria-pressed={row.isCaptain}
        className={`flex size-7 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold ${
          row.isCaptain
            ? 'bg-brand-600 text-white'
            : 'bg-ground text-ink-soft hover:bg-brand-50'
        }`}
      >
        C
      </button>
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
  onPatch,
  onRemove,
  onAddPlayer,
}: {
  row: LineupPlayer
  playerOptions: ComboOption[]
  onPatch: (u: Partial<LineupPlayer>) => void
  onRemove: () => void
  onAddPlayer: (term: string) => void
}) {
  return (
    <div className="group flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-line bg-white p-2">
      <input
        dir="ltr"
        placeholder="#"
        value={row.shirt}
        onChange={(e) => onPatch({ shirt: e.target.value })}
        className="ltr-nums h-9 w-12 shrink-0 rounded-md border border-line bg-white text-center text-sm font-semibold outline-none focus:border-brand-500"
      />
      <div className="min-w-0 flex-1">
        <Combobox
          options={playerOptions}
          value={row.playerId}
          onChange={(v) => onPatch({ playerId: v })}
          placeholder="لاعب احتياطي…"
          addNewLabel="إضافة لاعب"
          onAddNew={onAddPlayer}
        />
      </div>
      <PositionSelect
        value={row.position}
        onChange={(v) => onPatch({ position: v })}
      />
      <label className="flex items-center gap-1 text-[11px] text-ink-soft">
        <input
          type="checkbox"
          checked={Boolean(row.squadOnly)}
          onChange={(e) => onPatch({ squadOnly: e.target.checked })}
        />
        لم يشارك
      </label>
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

// ---- shootout ----
function ShootoutColumn({
  title,
  side,
  rows,
  playerOptions,
  onChange,
  onAddPlayer,
}: {
  title: string
  side: Side
  rows: ShootoutKick[]
  playerOptions: ComboOption[]
  onChange: React.Dispatch<React.SetStateAction<ShootoutKick[]>>
  onAddPlayer: (rowKey: string, term: string) => void
}) {
  function patch(key: string, u: Partial<ShootoutKick>) {
    onChange((prev) => prev.map((k) => (k.key === key ? { ...k, ...u } : k)))
  }
  return (
    <div className="rounded-xl border border-line">
      <div className="flex items-center justify-between border-b border-line px-3 py-2">
        <h3 className="text-sm font-bold text-ink">{title}</h3>
        <span className="ltr-nums text-xs text-ink-soft">
          {rows.filter((r) => r.scored).length}/{rows.length}
        </span>
      </div>
      <div className="flex flex-col gap-1.5 p-2">
        {rows.map((k, i) => (
          <div key={k.key} className="group flex items-center gap-2">
            <span className="ltr-nums flex size-7 shrink-0 items-center justify-center rounded-md bg-ground text-xs font-bold text-ink-soft">
              {i + 1}
            </span>
            <div className="min-w-0 flex-1">
              <Combobox
                options={playerOptions}
                value={k.playerId}
                onChange={(v) => patch(k.key, { playerId: v })}
                placeholder="المسدد…"
                addNewLabel="إضافة لاعب"
                onAddNew={(term) => onAddPlayer(k.key, term)}
              />
            </div>
            <button
              type="button"
              onClick={() => patch(k.key, { scored: !k.scored })}
              aria-pressed={k.scored}
              className={`h-9 shrink-0 rounded-lg px-3 text-xs font-bold ${
                k.scored
                  ? 'bg-emerald-600 text-white'
                  : 'bg-red-50 text-red-700'
              }`}
            >
              {k.scored ? '✓ سجّل' : '✕ أهدر'}
            </button>
            <button
              type="button"
              onClick={() =>
                onChange((prev) => prev.filter((x) => x.key !== k.key))
              }
              className="shrink-0 rounded-md p-1.5 text-ink-soft opacity-0 hover:bg-red-50 hover:text-red-600 group-hover:opacity-100"
              aria-label="حذف"
            >
              ✕
            </button>
          </div>
        ))}
        <Button
          variant="ghost"
          onClick={() =>
            onChange((prev) => [
              ...prev,
              { key: rid(), side, playerId: null, scored: true },
            ])
          }
        >
          + ركلة
        </Button>
      </div>
    </div>
  )
}

// ---- missed penalty ----
function MissedPenRow({
  row,
  homeName,
  awayName,
  playerOptions,
  onPatch,
  onRemove,
  onAddPlayer,
}: {
  row: MissedPen
  homeName: string
  awayName: string
  playerOptions: ComboOption[]
  onPatch: (u: Partial<MissedPen>) => void
  onRemove: () => void
  onAddPlayer: (term: string) => void
}) {
  return (
    <div className="group grid grid-cols-[1fr_auto] items-center gap-2 rounded-lg border border-line p-2 sm:grid-cols-[140px_1fr_70px_130px_auto]">
      <select
        value={row.side}
        onChange={(e) =>
          onPatch({ side: e.target.value as Side, playerId: null })
        }
        className="col-span-2 min-h-9 rounded-lg border border-zinc-300 bg-white px-2 text-xs text-zinc-700 outline-none focus:border-brand-500 sm:col-span-1"
      >
        <option value="home">{homeName}</option>
        <option value="away">{awayName}</option>
      </select>
      <div className="col-span-2 min-w-0 sm:col-span-1">
        <Combobox
          options={playerOptions}
          value={row.playerId}
          onChange={(v) => onPatch({ playerId: v })}
          placeholder="اللاعب…"
          addNewLabel="إضافة لاعب"
          onAddNew={onAddPlayer}
        />
      </div>
      <input
        dir="ltr"
        placeholder="د"
        value={row.minute}
        onChange={(e) => onPatch({ minute: e.target.value })}
        className="ltr-nums h-9 rounded-md border border-line bg-white text-center text-xs font-semibold outline-none focus:border-brand-500"
      />
      <select
        value={row.outcome}
        onChange={(e) => onPatch({ outcome: e.target.value })}
        className="min-h-9 rounded-lg border border-zinc-300 bg-white px-2 text-xs text-zinc-700 outline-none focus:border-brand-500"
      >
        <option value="">النتيجة…</option>
        <option value="saved">تصدّى لها الحارس</option>
        <option value="off_target">خارج المرمى</option>
        <option value="woodwork">ارتطمت بالقائم/العارضة</option>
      </select>
      <button
        type="button"
        onClick={onRemove}
        className="rounded-md p-1.5 text-ink-soft hover:bg-red-50 hover:text-red-600 sm:opacity-0 sm:group-hover:opacity-100"
        aria-label="حذف"
      >
        ✕
      </button>
    </div>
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
    isCaptain: false,
  }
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
      assistId: null,
      minute: '',
      minuteUnknown: false,
      isOwnGoal: false,
      isPenalty: false,
      decisive: '',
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

// ---- round type + detail ("المرحلة") ----
function StageFields({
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
