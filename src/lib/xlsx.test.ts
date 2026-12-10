// The .xlsx reader used by the import page, checked against a workbook built
// here byte by byte (stored and deflated zip entries, shared and inline
// strings, gaps, Arabic text, a date serial).
import { describe, expect, it } from 'vitest'
import { colIndex, excelSerialToDate, readXlsx, sheetRows } from './xlsx'

async function zip(
  files: Record<string, string>,
  deflate: boolean,
): Promise<ArrayBuffer> {
  const enc = new TextEncoder()
  const chunks: Uint8Array[] = []
  const central: Uint8Array[] = []
  let offset = 0
  for (const [name, text] of Object.entries(files)) {
    const raw = enc.encode(text)
    const data = deflate ? await deflateRaw(raw) : raw
    const n = enc.encode(name)
    const local = new DataView(new ArrayBuffer(30))
    local.setUint32(0, 0x04034b50, true)
    local.setUint16(8, deflate ? 8 : 0, true)
    local.setUint32(18, data.length, true)
    local.setUint32(22, raw.length, true)
    local.setUint16(26, n.length, true)
    chunks.push(new Uint8Array(local.buffer), n, data)
    const c = new DataView(new ArrayBuffer(46))
    c.setUint32(0, 0x02014b50, true)
    c.setUint16(10, deflate ? 8 : 0, true)
    c.setUint32(20, data.length, true)
    c.setUint32(24, raw.length, true)
    c.setUint16(28, n.length, true)
    c.setUint32(42, offset, true)
    central.push(new Uint8Array(c.buffer), n)
    offset += 30 + n.length + data.length
  }
  const cdSize = central.reduce((s, x) => s + x.length, 0)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, Object.keys(files).length, true)
  end.setUint16(10, Object.keys(files).length, true)
  end.setUint32(12, cdSize, true)
  end.setUint32(16, offset, true)
  const all = [...chunks, ...central, new Uint8Array(end.buffer)]
  const out = new Uint8Array(all.reduce((s, x) => s + x.length, 0))
  let p = 0
  for (const x of all) {
    out.set(x, p)
    p += x.length
  }
  return out.buffer
}

async function deflateRaw(raw: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([raw as BlobPart])
    .stream()
    .pipeThrough(new CompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

const workbook = {
  'xl/workbook.xml':
    '<workbook><sheets><sheet name="لاعبون" sheetId="1" r:id="rId1"/></sheets></workbook>',
  'xl/_rels/workbook.xml.rels':
    '<Relationships><Relationship Id="rId1" Type="x" Target="worksheets/sheet1.xml"/></Relationships>',
  'xl/sharedStrings.xml':
    '<sst><si><t>name_ar</t></si><si><t>date_of_birth</t></si><si><r><t>عادل </t></r><r><t>محمد</t></r></si><si><t xml:space="preserve">علي &amp; أحمد</t></si></sst>',
  'xl/worksheets/sheet1.xml':
    '<worksheet><sheetData>' +
    '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>' +
    '<row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>25569</v></c></row>' +
    '<row r="3"><c r="A3" t="s"><v>3</v></c><c r="C3" t="inlineStr"><is><t>ملاحظة</t></is></c></row>' +
    '<row r="5"><c r="A5" t="b"><v>1</v></c></row>' +
    '</sheetData></worksheet>',
}

describe('reading .xlsx files', () => {
  for (const deflate of [false, true])
    it(`reads the first sheet (${deflate ? 'compressed' : 'stored'})`, async () => {
      const rows = await readXlsx(await zip(workbook, deflate))
      expect(rows).toEqual([
        ['name_ar', 'date_of_birth'],
        ['عادل محمد', '25569'],
        ['علي & أحمد', '', 'ملاحظة'],
        ['TRUE'],
      ])
    })
  it('rejects a file that is not a zip', async () => {
    await expect(
      readXlsx(new TextEncoder().encode('name,x\n').buffer),
    ).rejects.toThrow()
  })
  it('places cells by their column reference', () => {
    expect(colIndex('A1')).toBe(0)
    expect(colIndex('Z9')).toBe(25)
    expect(colIndex('AB12')).toBe(27)
    expect(sheetRows('<row r="1"><c r="C1"><v>3</v></c></row>', [])).toEqual([
      ['', '', '3'],
    ])
  })
  it('converts Excel date numbers', () => {
    expect(excelSerialToDate('25569')).toBe('1970-01-01')
    expect(excelSerialToDate('32874')).toBe('1990-01-01')
    expect(excelSerialToDate('1990-01-01')).toBeNull()
  })
})
