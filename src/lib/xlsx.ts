// Minimal .xlsx reader for the import page (admin brief §27): first sheet
// only, values as text (shared/inline strings, numbers, booleans). No
// dependency — an .xlsx file is a zip of XML parts, unzipped with the
// platform's DecompressionStream.

interface ZipEntry {
  name: string
  method: number
  compressedSize: number
  localOffset: number
}

function entries(buf: Uint8Array): ZipEntry[] {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  // End of central directory: last occurrence of 0x06054b50.
  let eocd = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--)
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocd = i
      break
    }
  if (eocd < 0) throw new Error('الملف ليس ملف Excel صالحًا (xlsx).')
  const count = dv.getUint16(eocd + 10, true)
  let p = dv.getUint32(eocd + 16, true)
  const out: ZipEntry[] = []
  const dec = new TextDecoder()
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break
    const method = dv.getUint16(p + 10, true)
    const compressedSize = dv.getUint32(p + 20, true)
    const nameLen = dv.getUint16(p + 28, true)
    const extraLen = dv.getUint16(p + 30, true)
    const commentLen = dv.getUint16(p + 32, true)
    const localOffset = dv.getUint32(p + 42, true)
    const name = dec.decode(buf.subarray(p + 46, p + 46 + nameLen))
    out.push({ name, method, compressedSize, localOffset })
    p += 46 + nameLen + extraLen + commentLen
  }
  return out
}

async function readEntry(buf: Uint8Array, e: ZipEntry): Promise<string> {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  const nameLen = dv.getUint16(e.localOffset + 26, true)
  const extraLen = dv.getUint16(e.localOffset + 28, true)
  const start = e.localOffset + 30 + nameLen + extraLen
  const data = buf.slice(start, start + e.compressedSize)
  if (e.method === 0) return new TextDecoder().decode(data)
  if (e.method !== 8) throw new Error('ضغط غير مدعوم في ملف Excel.')
  const stream = new Blob([data])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'))
  return new Response(stream).text()
}

const decodeXml = (s: string) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) =>
      String.fromCodePoint(parseInt(h, 16)),
    )
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')

/** Text of every <t> inside a fragment (rich text runs are joined). */
const texts = (xml: string) =>
  [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t(?:\s[^>]*)?\/>/g)]
    .map((m) => decodeXml(m[1] ?? ''))
    .join('')

/** "AB12" → column index 27. */
export const colIndex = (ref: string) => {
  const letters = ref.replace(/\d+$/, '')
  let n = 0
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64)
  return n - 1
}

/** Parse a worksheet given its XML and the shared strings. */
export function sheetRows(sheetXml: string, shared: string[]): string[][] {
  const rows: string[][] = []
  for (const rm of sheetXml.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g)) {
    const rAttr = /\br="(\d+)"/.exec(rm[1])
    const rowIndex = rAttr ? Number(rAttr[1]) - 1 : rows.length
    const row: string[] = []
    let next = 0
    for (const cm of rm[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cm[1]
      const body = cm[2] ?? ''
      const ref = /\br="([A-Z]+\d+)"/.exec(attrs)
      const col = ref ? colIndex(ref[1]) : next
      const type = /\bt="(\w+)"/.exec(attrs)?.[1]
      const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1]
      let value = ''
      if (type === 's' && v != null) value = shared[Number(v)] ?? ''
      else if (type === 'inlineStr') value = texts(body)
      else if (type === 'b') value = v === '1' ? 'TRUE' : 'FALSE'
      else if (v != null) value = decodeXml(v)
      while (row.length < col) row.push('')
      row[col] = value
      next = col + 1
    }
    while (rows.length < rowIndex) rows.push([])
    rows[rowIndex] = row
  }
  return rows.filter((r) => r.some((x) => x.trim()))
}

/** Rows of the first worksheet of an .xlsx file. */
export async function readXlsx(data: ArrayBuffer): Promise<string[][]> {
  const buf = new Uint8Array(data)
  const list = entries(buf)
  const get = async (name: string) => {
    const e = list.find((x) => x.name === name)
    return e ? readEntry(buf, e) : null
  }
  // First sheet in workbook order, resolved through the relationships file.
  const workbook = (await get('xl/workbook.xml')) ?? ''
  const rels = (await get('xl/_rels/workbook.xml.rels')) ?? ''
  const rid = /<sheet\b[^>]*\br:id="([^"]+)"/.exec(workbook)?.[1]
  let target = rid
    ? (new RegExp(`<Relationship\\b[^>]*Id="${rid}"[^>]*Target="([^"]+)"`).exec(
        rels,
      )?.[1] ??
      new RegExp(`<Relationship\\b[^>]*Target="([^"]+)"[^>]*Id="${rid}"`).exec(
        rels,
      )?.[1])
    : undefined
  if (target) target = target.replace(/^\/?(xl\/)?/, 'xl/')
  const sheetName =
    target && list.some((e) => e.name === target)
      ? target
      : list
          .map((e) => e.name)
          .filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n))
          .sort()[0]
  if (!sheetName) throw new Error('لم يُعثر على ورقة عمل في الملف.')
  const sharedXml = (await get('xl/sharedStrings.xml')) ?? ''
  const shared = [...sharedXml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
    texts(m[1]),
  )
  return sheetRows((await get(sheetName)) ?? '', shared)
}

/** Excel stores dates as day numbers since 1899-12-30. */
export function excelSerialToDate(v: string): string | null {
  if (!/^\d+(\.\d+)?$/.test(v)) return null
  const n = Math.floor(Number(v))
  if (n < 1 || n > 2_958_465) return null
  const d = new Date(Date.UTC(1899, 11, 30) + n * 86_400_000)
  return d.toISOString().slice(0, 10)
}
