import { useRef, useState } from 'react'
import { uploadImage } from '@/lib/storage'
import { StoredImage } from './StoredImage'
import { Button } from './ui'

/**
 * Upload field for a single image. Compresses in the browser, uploads to the
 * private media bucket, and reports the stored path via onChange. Also accepts
 * a pasted external URL (the value can be either).
 */
export function ImageUpload({
  value,
  onChange,
  folder,
  label = 'صورة',
}: {
  value: string | null
  onChange: (pathOrUrl: string | null) => void
  folder: string
  label?: string
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setError(null)
    setBusy(true)
    try {
      const path = await uploadImage(folder, file)
      onChange(path)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-3">
        {value ? (
          <StoredImage
            value={value}
            alt={label}
            className="size-16 rounded-lg border border-zinc-200 object-contain"
          />
        ) : (
          <div className="flex size-16 items-center justify-center rounded-lg border border-dashed border-zinc-300 text-xs text-zinc-400">
            {label}
          </div>
        )}
        <div className="flex flex-col gap-1">
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            onChange={onPick}
            hidden
          />
          <Button
            type="button"
            variant="secondary"
            onClick={() => inputRef.current?.click()}
            disabled={busy}
          >
            {busy ? 'جارٍ الرفع…' : value ? 'تغيير' : 'رفع صورة'}
          </Button>
          {value && (
            <button
              type="button"
              onClick={() => onChange(null)}
              className="text-xs text-zinc-400 hover:text-red-600"
            >
              إزالة
            </button>
          )}
        </div>
      </div>
      {/* Also allow pasting an external URL. */}
      <input
        dir="ltr"
        placeholder="أو الصق رابط صورة…"
        value={value && /^https?:/i.test(value) ? value : ''}
        onChange={(e) => onChange(e.target.value || null)}
        className="min-h-10 w-full rounded-lg border border-zinc-300 px-3 text-xs outline-none focus:border-brand-500"
      />
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  )
}
