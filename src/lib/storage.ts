import { supabase } from './supabase'

const BUCKET = 'media'

/**
 * Resize + re-encode an image to JPEG in the browser before upload, so one
 * photo per match stays small (~a few hundred KB). Keeps storage/bandwidth low
 * (see the sizing discussion: ~thousands of matches per GB).
 */
export async function compressImage(
  file: File,
  maxDim = 1400,
  quality = 0.82,
): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height))
  const w = Math.round(bitmap.width * scale)
  const h = Math.round(bitmap.height * scale)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas unsupported')
  ctx.drawImage(bitmap, 0, 0, w, h)
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', quality),
  )
  if (!blob) throw new Error('compression failed')
  return blob
}

/** Upload a compressed image and return its storage path (stored in *_url). */
export async function uploadImage(folder: string, file: File): Promise<string> {
  const blob = await compressImage(file)
  const path = `${folder}/${crypto.randomUUID()}.jpg`
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, blob, { contentType: 'image/jpeg', upsert: false })
  if (error) throw error
  return path
}

/**
 * Resolve a stored value to a displayable URL. A full http(s) URL (pasted by
 * the curator) is used as-is; anything else is treated as a storage path and
 * signed (private bucket).
 */
export async function resolveImageUrl(
  value: string | null | undefined,
): Promise<string | null> {
  if (!value) return null
  if (/^https?:\/\//i.test(value)) return value
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(value, 3600)
  if (error) return null
  return data.signedUrl
}
