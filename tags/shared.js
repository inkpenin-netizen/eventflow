export const initial = {
  w: 200,
  h: 20,
  x: 177,
  y: 1.95,
  size: 16.1,
  iw: 4096,
  ih: 410,
  ax: 50,
  ay: 50,
  safe: 1,
  serial: false,
  showName: false,
  showCompany: false,
  showCategory: false,
  tx: 1,
  ty: 6,
  font: 2,
}
export const paperDefaults = {
  paper: 'A3',
  landscape: true,
  top: 5,
  bottom: 5,
  left: 5,
  right: 5,
  gapX: 2,
  gapY: 2,
  bleed: 0,
  crop: true,
  guides: false,
  auto: true,
  cw: 297,
  ch: 420,
}
export const policy = {
  required: ['mobile'],
  visible: ['mobile', 'email', 'company', 'city'],
  share: ['mobile', 'email', 'company', 'city'],
  allow: true,
  notice: 'I agree to registration and admission processing for this event.',
  reentry: 'Allow',
  days: 365,
}
export const fields = ['mobile', 'email', 'company', 'designation', 'city', 'state', 'industry', 'interest']
export const categories = ['Visitor', 'VIP', 'Staff', 'Exhibitor', 'Media']
export const priorities = ['HOT', 'WARM', 'COLD'],
  statuses = ['NEW', 'CONTACTED', 'FOLLOW_UP', 'CONVERTED', 'CLOSED']
export const fmt = (n) => Number(n).toLocaleString('en-US')
export function layout(t, p, qty) {
  let [W, H] = { A3: [297, 420], A4: [210, 297], A5: [148, 210], Custom: [p.cw, p.ch] }[p.paper] || [0, 0]
  if (p.landscape) [W, H] = [H, W]
  const aw = W - p.left - p.right,
    ah = H - p.top - p.bottom
  function fit(rot) {
    const w = (rot ? t.h : t.w) + 2 * p.bleed,
      h = (rot ? t.w : t.h) + 2 * p.bleed
    const cols = Math.max(0, Math.floor((aw + p.gapX + 1e-7) / (w + p.gapX))),
      rows = Math.max(0, Math.floor((ah + p.gapY + 1e-7) / (h + p.gapY)))
    const count = cols * rows,
      pages = count ? Math.ceil(qty / count) : 0
    return {
      W,
      H,
      w,
      h,
      rot,
      cols,
      rows,
      count,
      pages,
      last: qty - (pages - 1) * count,
      util: Math.round(((count * t.w * t.h) / W / H) * 1000) / 10,
      ox: p.left + (aw - cols * w - (cols - 1) * p.gapX) / 2 + p.bleed,
      oy: p.top + (ah - rows * h - (rows - 1) * p.gapY) / 2 + p.bleed,
      dx: w + p.gapX,
      dy: h + p.gapY,
    }
  }
  const f = fit(false),
    r = fit(true)
  return p.auto && r.count > f.count ? r : f
}
export function artwork(t) {
  const k = Math.min(t.w / t.iw, t.h / t.ih),
    w = t.iw * k,
    h = t.ih * k
  return { w, h, x: ((t.w - w) * t.ax) / 100, y: ((t.h - h) * t.ay) / 100, dpi: Math.round(25.4 / k) }
}
export function caption(t, v = {}) {
  return [
    t.serial && (v.serial || 'TAG-000001'),
    t.showName && v.name,
    t.showCompany && v.company,
    t.showCategory && v.category,
  ]
    .filter(Boolean)
    .join(' · ')
}
export function validateTag(t) {
  if (t.ax > 100 || t.ay > 100 || t.ax < 0 || t.ay < 0)
    return 'Background position must be between 0 and 100%.'
  if (t.w < 12 || t.h < 12 || t.w > 1000 || t.h > 1000)
    return 'Tag dimensions must be between 12 and 1,000 mm.'
  if (t.size < 11) return 'Use a QR of at least 11 mm including the quiet zone.'
  if (Math.min(t.x, t.y, t.w - t.size - t.x, t.h - t.size - t.y) < t.safe - 0.00001)
    return 'Move the QR inside the safe area or reduce the safe margin.'
  if (
    (t.serial || t.showCompany || t.showName || t.showCategory) &&
    (t.ty + t.font * 1.2 > t.h ||
      t.tx >= t.w ||
      (t.ty < t.y + t.size && t.ty + t.font * 1.2 > t.y && t.tx < t.x + t.size && t.tx + 4 > t.x))
  )
    return 'Move the text away from the QR and tag edges.'
}
