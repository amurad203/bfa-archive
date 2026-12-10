// Full backup and non-destructive restore (admin brief §27).
//
// A backup is one JSON file with every archive table, soft-deleted rows
// included. Restoring compares a backup with the current data and only ever
// re-adds rows that have gone, or puts back earlier values of rows that have
// changed — it never deletes anything, including rows added since the backup.
// Every restored row is recorded in the change history by the audit triggers.
import { supabase } from './supabase'
import { fetchAll } from './stats'

/** Restore order: every table after the tables it references. */
export const BACKUP_TABLES = [
  'competitions',
  'countries',
  'families',
  'seasons',
  'sources',
  'data_claims',
  'media_items',
  'players',
  'referees',
  'source_links',
  'stadiums',
  'coaches',
  'media_links',
  'stadium_capacities',
  'teams',
  'coaching_stints',
  'competition_seasons',
  'edition_groups',
  'edition_group_teams',
  'group_standings',
  'family_members',
  'fifa_rankings',
  'individual_awards',
  'player_team_affiliations',
  'rivalries',
  'team_lineage',
  'team_name_history',
  'competition_rules',
  'standings',
  'ties',
  'matches',
  'appearances',
  'goals',
  'match_card_totals',
  'match_cards',
  'match_data_status',
  'match_officials',
  'match_incidents',
  'manual_records',
  'supplementary_results',
  'missed_penalties',
  'shootout_kicks',
  'substitutions',
] as const
export type BackupTable = (typeof BACKUP_TABLES)[number]

export const TABLE_LABELS: Record<BackupTable, string> = {
  competitions: 'البطولات',
  countries: 'الدول',
  families: 'العائلات',
  seasons: 'المواسم',
  sources: 'المصادر',
  data_claims: 'الروايات المتعارضة',
  media_items: 'الأرشيف المصور',
  players: 'اللاعبون',
  referees: 'الحكام',
  source_links: 'روابط المصادر',
  stadiums: 'الملاعب',
  coaches: 'المدربون',
  media_links: 'روابط الأرشيف المصور',
  stadium_capacities: 'سعات الملاعب',
  teams: 'الأندية والمنتخبات',
  coaching_stints: 'فترات التدريب',
  competition_seasons: 'نسخ البطولات',
  edition_groups: 'المجموعات',
  edition_group_teams: 'فرق المجموعات',
  group_standings: 'جداول المجموعات الرسمية',
  supplementary_results: 'النتائج التكميلية',
  family_members: 'أفراد العائلات',
  fifa_rankings: 'تصنيف الفيفا',
  individual_awards: 'الجوائز الفردية',
  player_team_affiliations: 'انتقالات اللاعبين',
  rivalries: 'الديربيات',
  team_lineage: 'تاريخ الأندية',
  team_name_history: 'أسماء الأندية السابقة',
  competition_rules: 'قوانين النسخ',
  standings: 'جداول الترتيب',
  ties: 'المواجهات المزدوجة',
  matches: 'المباريات',
  appearances: 'التشكيلات',
  goals: 'الأهداف',
  match_card_totals: 'مجاميع البطاقات',
  match_cards: 'البطاقات',
  match_data_status: 'حالة البيانات',
  match_officials: 'طواقم التحكيم',
  match_incidents: 'الإصابات والأحداث الأخرى',
  manual_records: 'الأرقام القياسية اليدوية',
  missed_penalties: 'ركلات الجزاء الضائعة',
  shootout_kicks: 'ركلات الترجيح',
  substitutions: 'التبديلات',
}

/** Primary key column (all tables use `id` except countries). */
export const pkOf = (t: string) => (t === 'countries' ? 'code' : 'id')

/** Columns computed by the database — never written back. */
const GENERATED = new Set(['name_ar_normalized'])
/** Columns ignored when deciding whether a row has changed. */
const VOLATILE = new Set(['updated_at', ...GENERATED])

export const BACKUP_FORMAT = 'bfa-archive-backup'
export type Row = Record<string, unknown>
export interface Backup {
  format: typeof BACKUP_FORMAT
  version: 1
  created_at: string
  counts: Record<string, number>
  tables: Partial<Record<BackupTable, Row[]>>
}

/** Read every archive table in full (admin only — RLS decides what is visible). */
export async function buildBackup(
  onProgress?: (table: string) => void,
): Promise<Backup> {
  const tables: Backup['tables'] = {}
  const counts: Record<string, number> = {}
  // Six tables at a time.
  for (let i = 0; i < BACKUP_TABLES.length; i += 6) {
    const group = BACKUP_TABLES.slice(i, i + 6)
    onProgress?.(group[0])
    const rows = await Promise.all(
      group.map((t) =>
        fetchAll<Row>(() => supabase.from(t).select('*').order(pkOf(t))),
      ),
    )
    group.forEach((t, k) => {
      tables[t] = rows[k]
      counts[t] = rows[k].length
    })
  }
  return {
    format: BACKUP_FORMAT,
    version: 1,
    created_at: new Date().toISOString(),
    counts,
    tables,
  }
}

/** Check that a parsed file is an archive backup; returns an error or null. */
export function validateBackup(x: unknown): string | null {
  const b = x as Partial<Backup> | null
  if (!b || typeof b !== 'object') return 'الملف ليس نسخة احتياطية صالحة.'
  if (b.format !== BACKUP_FORMAT)
    return 'الملف ليس نسخة احتياطية من هذا الأرشيف.'
  if (b.version !== 1) return 'إصدار النسخة الاحتياطية غير مدعوم.'
  if (!b.tables || typeof b.tables !== 'object')
    return 'النسخة الاحتياطية لا تحتوي جداول.'
  for (const [t, rows] of Object.entries(b.tables)) {
    if (!(BACKUP_TABLES as readonly string[]).includes(t))
      return `جدول غير معروف في النسخة: ${t}`
    if (!Array.isArray(rows)) return `بيانات الجدول ${t} غير صالحة.`
    const pk = pkOf(t)
    if (rows.some((r) => !r || typeof r !== 'object' || r[pk] == null))
      return `صف بلا معرّف في الجدول ${t}.`
  }
  return null
}

const stable = (v: unknown): string =>
  JSON.stringify(v, (_k, val) =>
    val && typeof val === 'object' && !Array.isArray(val)
      ? Object.fromEntries(
          Object.keys(val as Row)
            .sort()
            .map((k) => [k, (val as Row)[k]]),
        )
      : val,
  )

/** Same content, ignoring updated_at and computed columns. */
export function sameRow(a: Row, b: Row): boolean {
  const keys = new Set(
    [...Object.keys(a), ...Object.keys(b)].filter((k) => !VOLATILE.has(k)),
  )
  for (const k of keys)
    if (stable(a[k] ?? null) !== stable(b[k] ?? null)) return false
  return true
}

/** The fields whose values differ (for previews). */
export function changedFields(backupRow: Row, current: Row): string[] {
  return Object.keys(backupRow).filter(
    (k) =>
      !VOLATILE.has(k) &&
      stable(backupRow[k] ?? null) !== stable(current[k] ?? null),
  )
}

export interface TableDiff {
  table: BackupTable
  /** In the backup, gone now. */
  missing: Row[]
  /** In both, with different values now. */
  changed: { backup: Row; current: Row }[]
  /** Added since the backup — always left untouched. */
  added: number
  same: number
}

export function diffTable(
  table: BackupTable,
  backupRows: Row[],
  currentRows: Row[],
): TableDiff {
  const pk = pkOf(table)
  const now = new Map(currentRows.map((r) => [String(r[pk]), r]))
  const inBackup = new Set<string>()
  const out: TableDiff = { table, missing: [], changed: [], added: 0, same: 0 }
  for (const b of backupRows) {
    const id = String(b[pk])
    inBackup.add(id)
    const c = now.get(id)
    if (!c) out.missing.push(b)
    else if (sameRow(b, c)) out.same++
    else out.changed.push({ backup: b, current: c })
  }
  for (const id of now.keys()) if (!inBackup.has(id)) out.added++
  return out
}

/**
 * A backup row ready to write: computed and volatile columns removed, and
 * columns the table no longer has (older backups) dropped.
 */
export function writableRow(row: Row, knownColumns: Set<string> | null): Row {
  const out: Row = {}
  for (const [k, v] of Object.entries(row)) {
    if (VOLATILE.has(k)) continue
    if (knownColumns && !knownColumns.has(k)) continue
    out[k] = v
  }
  return out
}

export interface RestoreResult {
  table: BackupTable
  restored: number
  failed: { id: string; message: string }[]
}

/**
 * Upsert the chosen rows table by table in dependency order. A batch that
 * fails is retried row by row so one conflicting row cannot block the rest.
 */
export async function restoreRows(
  plan: { table: BackupTable; rows: Row[]; columns: Set<string> | null }[],
  onProgress?: (table: string) => void,
): Promise<RestoreResult[]> {
  const order = new Map(BACKUP_TABLES.map((t, i) => [t, i]))
  const results: RestoreResult[] = []
  for (const step of [...plan].sort(
    (a, b) => order.get(a.table)! - order.get(b.table)!,
  )) {
    if (step.rows.length === 0) continue
    onProgress?.(step.table)
    const pk = pkOf(step.table)
    const rows = step.rows.map((r) => writableRow(r, step.columns))
    const res: RestoreResult = { table: step.table, restored: 0, failed: [] }
    for (let i = 0; i < rows.length; i += 200) {
      const batch = rows.slice(i, i + 200)
      const { error } = await supabase
        .from(step.table)
        .upsert(batch, { onConflict: pk })
      if (!error) {
        res.restored += batch.length
        continue
      }
      for (const r of batch) {
        const one = await supabase
          .from(step.table)
          .upsert(r, { onConflict: pk })
        if (one.error)
          res.failed.push({ id: String(r[pk]), message: one.error.message })
        else res.restored++
      }
    }
    results.push(res)
  }
  return results
}
