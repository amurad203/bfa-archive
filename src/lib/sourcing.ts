// Source verification labels and the public loaders for event sources and
// conflicting accounts (admin brief §25).
import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'

export const VERIFICATION = [
  { value: 'confirmed', label: 'مؤكدة' },
  { value: 'incomplete', label: 'غير مكتملة' },
  { value: 'under_review', label: 'قيد المراجعة' },
  { value: 'conflicting', label: 'متعارضة بين المصادر' },
  { value: 'unavailable', label: 'غير متوفرة' },
]

/** Sources attached to individual events of a match, keyed by event id. */
export function useEventSources(eventIds: string[]) {
  return useQuery({
    queryKey: ['public-event-sources', eventIds],
    enabled: eventIds.length > 0,
    queryFn: async () => {
      const { data } = await supabase
        .from('source_links')
        .select(
          'entity_id, snippet, page_or_timestamp, verification, source:source_id(title, publication, publication_date, url)',
        )
        .in('entity_id', eventIds)
      const out = new Map<string, any[]>()
      for (const l of (data ?? []) as any[])
        out.set(l.entity_id, [...(out.get(l.entity_id) ?? []), l])
      return out
    },
  })
}

export function useClaims(entityType: string, entityId: string | undefined) {
  return useQuery({
    queryKey: ['public-claims', entityType, entityId],
    enabled: !!entityId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('data_claims')
        .select(
          'id, field, claim, is_accepted, acceptance_reason, source:source_id(title)',
        )
        .eq('entity_type', entityType)
        .eq('entity_id', entityId!)
      return (error ? [] : (data ?? [])) as any[]
    },
  })
}
