import yazl from 'yazl'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
const ns = 'http://schemas.openxmlformats.org'
const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
const esc = (v) =>
  String(v ?? '')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
export async function workbook(res, cols, records) {
  const zip = new yazl.ZipFile()
  const add = (path, s) => zip.addBuffer(Buffer.from(head + s), path)
  const rel = (type, target) =>
    `<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/${type}" Target="${target}"/></Relationships>`
  add(
    '[Content_Types].xml',
    `<Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`
  )
  add('_rels/.rels', rel('officeDocument', 'xl/workbook.xml'))
  add(
    'xl/workbook.xml',
    `<workbook xmlns="${ns}/spreadsheetml/2006/main" xmlns:r="${ns}/officeDocument/2006/relationships"><sheets><sheet name="EventFlow" sheetId="1" r:id="rId1"/></sheets></workbook>`
  )
  add('xl/_rels/workbook.xml.rels', rel('worksheet', 'worksheets/sheet1.xml'))
  const cell = (x) =>
    typeof x === 'number'
      ? '<c><v>' + x + '</v></c>'
      : '<c t="inlineStr"><is><t xml:space="preserve">' +
        esc(String(x ?? '').slice(0, 32767)) +
        '</t></is></c>'
  const row = (v, n) => '<row r="' + n + '">' + v.map(cell).join('') + '</row>'
  function* xml() {
    yield (
      head +
      `<worksheet xmlns="${ns}/spreadsheetml/2006/main"><cols><col min="1" max="${cols.length}" width="23" customWidth="1"/></cols><sheetData>` +
      row(cols, 1)
    )
    let n = 1,
      block = ''
    for (const r of records) {
      block += row(
        cols.map((c) => r[c]),
        ++n
      )
      if (block.length > 64000) {
        yield block
        block = ''
      }
    }
    yield block + '</sheetData></worksheet>'
  }
  const stream = Readable.from(xml())
  stream.on('error', (e) => zip.outputStream.destroy(e))
  zip.on('error', (e) => zip.outputStream.destroy(e))
  zip.addReadStream(stream, 'xl/worksheets/sheet1.xml')
  zip.end()
  await pipeline(zip.outputStream, res)
}
