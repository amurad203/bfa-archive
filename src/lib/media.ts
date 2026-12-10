// Photo / press archive (admin brief §20): labels and the loader used by the
// public archive page and entity pages.
import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'

export const MEDIA_KINDS = [
  { value: 'match_photo', label: 'صورة مباراة' },
  { value: 'player_photo', label: 'صورة لاعب' },
  { value: 'team_photo', label: 'صورة فريق / تشكيلة' },
  { value: 'person_photo', label: 'صورة مدرب أو حكم' },
  { value: 'stadium_photo', label: 'صورة ملعب' },
  { value: 'trophy_photo', label: 'صورة تتويج' },
  { value: 'clipping', label: 'قصاصة صحفية' },
  { value: 'cover', label: 'غلاف رياضي' },
  { value: 'document', label: 'وثيقة تاريخية' },
  { value: 'programme', label: 'برنامج مباراة' },
  { value: 'ticket', label: 'تذكرة' },
  { value: 'logo', label: 'شعار تاريخي' },
  { value: 'kit', label: 'طقم تاريخي' },
  { value: 'other', label: 'أخرى' },
]
export const RIGHTS = [
  { value: 'owned', label: 'مملوكة للأرشيف' },
  { value: 'permitted', label: 'مصرح باستخدامها' },
  { value: 'public_domain', label: 'ملك عام' },
  { value: 'unknown', label: 'غير محسومة (لا تُنشر)' },
  { value: 'not_permitted', label: 'غير مصرح (لا تُنشر)' },
]

export interface MediaItem {
  id: string
  kind: string
  title: string
  description: string | null
  file_path: string | null
  taken_date: string | null
  published_date: string | null
  source_text: string | null
  rights: string
  source: { id: string; title: string; publication: string | null } | null
  links: { entity_type: string; entity_id: string }[]
}
const COLS =
  'id, kind, title, description, file_path, taken_date, published_date, source_text, rights, source:source_id(id, title, publication), links:media_links(entity_type, entity_id)'

/** Media linked to one entity (rights filtering happens in the database). */
export function useEntityMedia(
  entityType: string,
  entityId: string | undefined,
) {
  return useQuery({
    queryKey: ['entity-media', entityType, entityId],
    enabled: !!entityId,
    queryFn: async () => {
      const { data: links, error } = await supabase
        .from('media_links')
        .select('media_id')
        .eq('entity_type', entityType)
        .eq('entity_id', entityId!)
      if (error || !links?.length) return [] as MediaItem[]
      const { data } = await supabase
        .from('media_items')
        .select(COLS)
        .in(
          'id',
          links.map((l) => l.media_id),
        )
      return (data ?? []) as unknown as MediaItem[]
    },
  })
}

export function useAllMedia() {
  return useQuery({
    queryKey: ['all-media'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('media_items')
        .select(COLS)
        .order('taken_date', { ascending: false, nullsFirst: false })
        .limit(500)
      return (error ? [] : (data ?? [])) as unknown as MediaItem[]
    },
  })
}
