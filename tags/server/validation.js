import { z } from 'zod'
import { validateTag, layout } from '../shared.js'
import { check } from './db.js'
export const label = z.string().trim().min(1).max(110),
  short = z.string().trim().max(300).default(''),
  id = z.coerce.number().int().positive()
const dim = z.number().finite().min(0).max(2000),
  bool = z.boolean()
export const tagSchema = z.object({
  w: dim,
  h: dim,
  size: dim,
  x: dim,
  y: dim,
  ax: dim.max(100),
  ay: dim.max(100),
  safe: dim,
  iw: id,
  ih: id,
  tx: dim,
  ty: dim,
  font: dim.min(1).max(20),
  serial: bool,
  showCategory: bool,
  showName: bool,
  showCompany: bool,
})
export const paperSchema = z.object({
  paper: z.enum(['A3', 'A4', 'A5', 'Custom']),
  landscape: bool,
  top: dim,
  bottom: dim,
  left: dim,
  right: dim,
  gapX: dim,
  gapY: dim,
  bleed: dim.max(20),
  crop: bool,
  guides: bool,
  auto: bool,
  cw: dim,
  ch: dim,
})
export function validate(t, p) {
  const msg = validateTag(t)
  check(!msg, msg)
  if (p) {
    const l = layout(t, p, 1)
    check(l.count && l.count <= 1500, 'Select a sheet that fits between 1 and 1,500 tags.')
  }
}
