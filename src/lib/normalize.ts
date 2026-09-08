// Client-side mirror of the SQL normalize_ar() (analysis §4) — used for
// fuzzy filtering inside dropdowns without a round-trip.

const TASHKEEL = /[ً-ٰٟـ]/g // harakat, superscript alef, tatweel

const FOLD: Record<string, string> = {
  أ: 'ا', // أ -> ا
  إ: 'ا', // إ -> ا
  آ: 'ا', // آ -> ا
  ٱ: 'ا', // ٱ -> ا
  ى: 'ي', // ى -> ي
  ة: 'ه', // ة -> ه
  ؤ: 'و', // ؤ -> و
  ئ: 'ي', // ئ -> ي
  ء: '', // ء -> (removed)
}

export function normalizeAr(input: string | null | undefined): string {
  if (!input) return ''
  return input
    .replace(TASHKEEL, '')
    .replace(/[أإآٱىةؤئء]/g, (c) => FOLD[c] ?? c)
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}
