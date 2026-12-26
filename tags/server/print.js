import PDFDocument from 'pdfkit'
import QRCode from 'qrcode'
import { createWriteStream } from 'node:fs'
import { finished } from 'node:stream/promises'
import { layout, artwork, caption } from '../shared.js'
import { artPath } from './db.js'
export const mm = 72 / 25.4
export function qrPath(token) {
  const m = QRCode.create(token, { errorCorrectionLevel: 'M' }).modules
  let path = '0 g\n'
  for (let y = 0; y < m.size; y++)
    for (let x = 0; x < m.size; x++) {
      if (!m.get(y, x)) continue
      const start = x
      while (x + 1 < m.size && m.get(y, x + 1)) x++
      path += start + 4 + ' ' + (y + 4) + ' ' + (x - start + 1) + ' 1 re\n'
    }
  return { path: path + 'f', n: m.size + 8 }
}
export async function pdf(dest, t, art, p, qty, fetch, progress = () => {}, single = false) {
  const l = single ? { W: t.w, H: t.h, count: 1, ox: 0, oy: 0, dx: 0, dy: 0, cols: 1 } : layout(t, p, qty)
  if (!l.count) throw Error('Tag does not fit on this sheet')
  const doc = new PDFDocument({
    autoFirstPage: false,
    margin: 0,
    compress: true,
    info: { Title: 'EventFlow · ' + qty + ' tags' },
  })
  const stream = typeof dest === 'string' ? createWriteStream(dest) : dest
  doc.pipe(stream)
  const end = finished(stream)
  end.catch(() => {})
  try {
    const img = artPath(art),
      a = artwork(t),
      b = single ? 0 : p.bleed
    let chunk = [],
      offset = 0
    for (let i = 0; i < qty; i++) {
      if (!chunk.length) {
        offset = i
        chunk = fetch(i, Math.min(qty - i, 500))
      }
      const v = chunk[i - offset]
      if (!v) throw Error('Missing tag in batch')
      if (i - offset === chunk.length - 1) chunk = []
      let k = i % l.count
      if (!k) doc.addPage({ size: [l.W * mm, l.H * mm], margin: 0 }).scale(mm)
      doc.save().translate(l.ox + (k % l.cols) * l.dx, l.oy + Math.floor(k / l.cols) * l.dy)
      if (l.rot) doc.translate(t.h, 0).rotate(90)
      doc.image(img, a.x, a.y, { width: a.w, height: a.h })
      if (!single) {
        if (p.guides)
          doc.save().lineWidth(0.075).strokeColor('#999999').rect(0, 0, t.w, t.h).stroke().restore()
        if (p.crop) {
          doc.save().lineWidth(0.09).strokeColor('#343434')
          for (const x of [0, t.w])
            for (const y of [0, t.h]) {
              const sx = x ? 1 : -1,
                sy = y ? 1 : -1
              doc
                .moveTo(x + sx * (b + 0.12), y)
                .lineTo(x + sx * (b + Math.min(0.92, (l.rot ? p.gapY : p.gapX) / 2)), y)
              doc
                .moveTo(x, y + sy * (b + 0.12))
                .lineTo(x, y + sy * (b + Math.min(0.92, (l.rot ? p.gapX : p.gapY) / 2)))
            }
          doc.stroke().restore()
        }
      }
      const text = caption(t, v)
      if (text) {
        const width = (t.ty < t.y + t.size && t.ty + t.font * 1.2 > t.y && t.tx < t.x ? t.x : t.w) - t.tx
        doc
          .fontSize(t.font)
          .fillColor('black')
          .text(text, t.tx, t.ty, { lineBreak: false, width, ellipsis: true, height: t.font * 1.2 })
      }
      const { n, path } = qrPath(v.token)
      doc
        .rect(t.x, t.y, t.size, t.size)
        .fill('white')
        .translate(t.x, t.y)
        .scale(t.size / n)
        .addContent(path)
        .restore()
      if ((i + 1) % 100 === 0 || i === qty - 1) {
        progress(i + 1)
        await new Promise((r) => setImmediate(r))
      }
    }
    doc.end()
    await end
  } catch (error) {
    doc.destroy()
    stream.destroy()
    throw error
  }
}
