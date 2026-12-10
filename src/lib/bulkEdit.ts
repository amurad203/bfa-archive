// Editing several matches at once (Phase 2 brief §1.6). Only shared details
// can be changed — never scores or events, and nothing is deleted. Every
// change is previewed first, recorded in the change history by the audit
// triggers, and the last batch can be undone with the exact old values.

/** Columns a bulk edit may set. */
export type EditField =
  | 'competition_season_id'
  | 'season_id'
  | 'stage'
  | 'match_date'
  | 'stadium_id'
  | 'verification_status'
export type EditValues = Partial<Record<EditField, string | null>>
/** The only columns a bulk edit can ever write (checked at run time too). */
export const EDIT_FIELDS: EditField[] = [
  'competition_season_id',
  'season_id',
  'stage',
  'match_date',
  'stadium_id',
  'verification_status',
]

export interface EditableMatch {
  id: string
  competition_season_id: string | null
  season_id: string | null
  stage: string | null
  match_date: string
  stadium_id: string | null
  verification_status: string
}

export interface PlannedChange {
  id: string
  before: EditValues
  after: EditValues
}

/**
 * What would change for each selected match: only fields whose value
 * actually differs. Matches with nothing to change are left out.
 */
export function planEdit(
  matches: EditableMatch[],
  values: EditValues,
): PlannedChange[] {
  const out: PlannedChange[] = []
  for (const m of matches) {
    const before: EditValues = {}
    const after: EditValues = {}
    for (const k of EDIT_FIELDS) {
      const v = values[k]
      if (v === undefined) continue
      const cur = (m[k] as string | null) ?? null
      if (cur !== v) {
        before[k] = cur
        after[k] = v
      }
    }
    if (Object.keys(after).length) out.push({ id: m.id, before, after })
  }
  return out
}

/** Undo data for the last batch: the old values, and source links added. */
export interface UndoRecord {
  at: string
  changes: { id: string; before: EditValues }[]
  addedLinks: string[]
}

export const FIELD_LABELS: Record<EditField, string> = {
  competition_season_id: 'البطولة / النسخة',
  season_id: 'الموسم',
  stage: 'المرحلة',
  match_date: 'التاريخ',
  stadium_id: 'الملعب',
  verification_status: 'حالة التوثيق',
}
