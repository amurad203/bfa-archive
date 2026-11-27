// Match stage ("المرحلة") is stored as one text column. The form builds it from
// a round type + detail so entries stay consistent, and parses older free-text
// values back into those parts on edit.
//
// Canonical forms (other pages rely on them — see isGroupStage / honours):
//   league    → "الجولة 2"
//   groups    → "مجموعة (A)"
//   knockout  → "نصف النهائي" or "نصف النهائي - ذهاب"
//   other     → any free text

export type StageType = '' | 'league' | 'groups' | 'knockout' | 'other'

export const STAGE_TYPES: { value: StageType; label: string }[] = [
  { value: 'league', label: 'دوري' },
  { value: 'groups', label: 'مجموعات' },
  { value: 'knockout', label: 'إقصائيات' },
  { value: 'other', label: 'أخرى' },
]

export const KO_ROUNDS = [
  'الدور التمهيدي',
  'دور الـ64',
  'دور الـ32',
  'دور الـ16',
  'ربع النهائي',
  'نصف النهائي',
  'تحديد المركز الثالث',
  'النهائي',
]
export const LEGS = ['ذهاب', 'إياب']
export const GROUP_LETTERS = 'ABCDEFGHIJKL'.split('')

export interface StageParts {
  type: StageType
  round: string // league round number
  group: string // group letter
  ko: string // knockout round
  leg: string // '' | ذهاب | إياب
  other: string // free text
}

export const emptyStage = (type: StageType = ''): StageParts => ({
  type,
  round: '',
  group: '',
  ko: '',
  leg: '',
  other: '',
})

const toLatin = (s: string) =>
  s.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))

// Older spellings → the canonical knockout round.
const KO_ALIASES: Record<string, string> = {
  نهائي: 'النهائي',
  'المباراة النهائية': 'النهائي',
  'نصف نهائي': 'نصف النهائي',
  'قبل النهائي': 'نصف النهائي',
  'ربع نهائي': 'ربع النهائي',
  'دور 16': 'دور الـ16',
  'دور ال16': 'دور الـ16',
  'دور الستة عشر': 'دور الـ16',
  'دور 32': 'دور الـ32',
  'دور ال32': 'دور الـ32',
  'دور 64': 'دور الـ64',
  'المركز الثالث': 'تحديد المركز الثالث',
  'تحديد المركز الثالث والرابع': 'تحديد المركز الثالث',
  التمهيدي: 'الدور التمهيدي',
  'دور تمهيدي': 'الدور التمهيدي',
}

export function parseStage(raw: string | null | undefined): StageParts {
  const s = toLatin((raw ?? '').trim())
  if (!s) return emptyStage()

  const league = /^(?:ال)?جولة\s*(\d+)$/.exec(s)
  if (league) return { ...emptyStage('league'), round: league[1] }

  const group =
    /^(?:ال)?مجموعة\s*\(?\s*([A-La-l])\s*\)?$/.exec(s) ??
    /^group\s*([A-La-l])$/i.exec(s)
  if (group) return { ...emptyStage('groups'), group: group[1].toUpperCase() }

  const [base, legPart] = s.split(/\s+-\s+/)
  const ko = KO_ROUNDS.includes(base) ? base : KO_ALIASES[base]
  if (ko && (!legPart || LEGS.includes(legPart)))
    return { ...emptyStage('knockout'), ko, leg: legPart ?? '' }

  return { ...emptyStage('other'), other: raw!.trim() }
}

export function buildStage(p: StageParts): string {
  switch (p.type) {
    case 'league':
      return p.round.trim() ? `الجولة ${toLatin(p.round.trim())}` : ''
    case 'groups':
      return p.group ? `مجموعة (${p.group})` : ''
    case 'knockout':
      return p.ko ? (p.leg ? `${p.ko} - ${p.leg}` : p.ko) : ''
    case 'other':
      return p.other.trim()
    default:
      return ''
  }
}

/** Suggested round type for a competition type, used for new matches. */
export function defaultStageType(competitionType?: string): StageType {
  if (competitionType === 'league') return 'league'
  if (competitionType === 'cup' || competitionType === 'super_cup')
    return 'knockout'
  return ''
}
