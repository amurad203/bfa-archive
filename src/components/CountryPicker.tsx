import { useMemo } from 'react'
import { useCountries } from '@/lib/refData'
import { Combobox, type ComboOption } from './Combobox'

// Shown first before typing: Bahrain, then the Gulf.
const PINNED = ['BH', 'SA', 'AE', 'KW', 'QA', 'OM', 'IQ', 'YE']

/**
 * Searchable country picker (≈250 countries). Type in Arabic or English;
 * Bahrain and the Gulf are listed first when nothing is typed.
 */
export function CountryPicker({
  value,
  onChange,
  placeholder = 'اختر الدولة…',
}: {
  value: string | null
  onChange: (code: string | null) => void
  placeholder?: string
}) {
  const { data } = useCountries()
  const options: ComboOption[] = useMemo(
    () =>
      (data ?? []).map((c) => ({
        id: c.code,
        label: `${c.flag_emoji ? `${c.flag_emoji} ` : ''}${c.name_ar}`,
        sublabel: c.name_en,
      })),
    [data],
  )
  return (
    <Combobox
      options={options}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      recentIds={PINNED}
    />
  )
}
