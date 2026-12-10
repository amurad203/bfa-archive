// Pinned fields for quick match entry (Phase 2 brief §1.2): which shared
// details to keep for the next match. Kept per browser — a convenience, not
// shared between editors. Teams, scores and events are never pinnable.
import { useState } from 'react'

export const PINNABLE = [
  { key: 'competition', label: 'البطولة' },
  { key: 'season', label: 'الموسم' },
  { key: 'stage', label: 'المرحلة / الجولة / المجموعة' },
  { key: 'date', label: 'التاريخ' },
  { key: 'stadium', label: 'الملعب' },
  { key: 'referee', label: 'الحكم' },
  { key: 'type', label: 'نوع المباراة والفئة' },
  { key: 'source', label: 'المصدر' },
  { key: 'status', label: 'حالة المباراة' },
] as const
export type PinKey = (typeof PINNABLE)[number]['key']

const KEY = 'bfa-match-pins'
const DEFAULT: PinKey[] = ['competition', 'season', 'stage', 'type']

function read(): Set<PinKey> {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return new Set(JSON.parse(raw) as PinKey[])
  } catch {
    /* storage unavailable: fall back to the defaults */
  }
  return new Set(DEFAULT)
}

export function usePins() {
  const [pins, setPins] = useState<Set<PinKey>>(read)
  const toggle = (k: PinKey) => {
    const next = new Set(pins)
    if (next.has(k)) next.delete(k)
    else next.add(k)
    setPins(next)
    try {
      localStorage.setItem(KEY, JSON.stringify([...next]))
    } catch {
      /* keep the in-memory choice */
    }
  }
  return { pins, toggle }
}
