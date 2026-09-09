import { normalizeAr } from './normalize'

/**
 * Bahrain-first ordering: Bahraini rows (country === 'BH') come before all
 * others, each group sorted by Arabic name. Used across dropdowns, directories,
 * and admin lists so the archive stays Bahrain-focused everywhere.
 */
export function bahrainiFirst<T>(
  rows: T[],
  countryOf: (r: T) => string | null | undefined,
  nameOf: (r: T) => string,
): T[] {
  return [...rows].sort((a, b) => {
    const aBh = countryOf(a) === 'BH' ? 0 : 1
    const bBh = countryOf(b) === 'BH' ? 0 : 1
    if (aBh !== bBh) return aBh - bBh
    return normalizeAr(nameOf(a)).localeCompare(normalizeAr(nameOf(b)), 'ar')
  })
}
