import { DatabaseSync } from 'node:sqlite'
import { randomBytes, createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mkdirSync } from 'node:fs'
import { initial, policy } from '../shared.js'
import { loadProjectEnv, isDynamoEnabled } from './dynamodb-sync.js'
loadProjectEnv()
export const useDynamo = isDynamoEnabled()
export const dir = resolve(process.env.DATA_DIR || fileURLToPath(new URL('../../.local', import.meta.url)))
mkdirSync(dir, { recursive: true, mode: 0o700 })
export const dbFile = dir + (useDynamo ? '/eventflow-dynamodb.sqlite' : '/eventflow.sqlite')
export const db = new DatabaseSync(dbFile)
db.exec('PRAGMA busy_timeout=10000;PRAGMA journal_mode=WAL;PRAGMA foreign_keys=ON;PRAGMA synchronous=NORMAL;')
export const get = (q, ...args) => db.prepare(q).get(...args),
  all = (q, ...args) => db.prepare(q).all(...args),
  run = (q, ...args) => db.prepare(q).run(...args),
  json = JSON.stringify
export function tx(f) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = f()
    db.exec('COMMIT')
    return result
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}
export const digest = (s) => createHash('sha256').update(s).digest('hex')
export const salt = () => randomBytes(24).toString('base64url')
export function init() {
  const cols = all('pragma table_info(companies)')
  if (cols.length && !cols.some((c) => c.name === 'password')) {
    db.exec("ALTER TABLE companies ADD COLUMN password TEXT DEFAULT ''")
  }
  tx(() => {
    const id = 'genz-agri-expo-2027'
    if (get('select 1 from events where id=?', id) && !get('select 1 from templates where event=?', id))
      run(
        "insert into templates(event,version,name,category,art,config) values(?,1,'Agri Expo 2027 – Visitor Pass','Visitor','reference',?)",
        id,
        json(initial)
      )
  })
}
export const artPath = (art) =>
  art === 'reference' ? resolve('server/reference.png') : dir + '/' + art + '.png'
export function event(id) {
  const row = get(
    'select e.*,s.config from events e left join tag_settings s on s.event=e.id where e.id=?',
    id
  )
  if (!row) return null
  const { fields: rawFields, privacy, attendanceMode, venue } = JSON.parse(row.settings)
  const fields = (rawFields || [])
    .filter((f) => f.key !== 'whatsapp')
    .map((f) => (f.key === 'email' ? { ...f, required: false } : f))
  const attendanceOnly = /star[- ]?night/i.test(`${row.slug || ''} ${row.name || ''}`)
  return {
    id,
    name: row.name,
    slug: row.slug,
    status: row.status,
    venue,
    fields,
    privacy,
    attendanceMode,
    attendanceOnly,
    date: row.starts_on,
    settings: {
      ...policy,
      prefix: id === 'genz-agri-expo-2027' ? 'AGR27' : row.slug.slice(0, 6).toUpperCase(),
      ...JSON.parse(row.config),
    },
  }
}
export function fail(msg, status = 400) {
  throw Object.assign(new Error(msg), { status })
}
export const check = (ok, msg, status) => {
  if (!ok) fail(msg, status)
}

export function token() {
  return 'TF-' + randomBytes(16).toString('hex').toUpperCase()
}
export function audit(e, user, action, detail = '') {
  run('insert into audit(event,user,action,detail) values(?,?,?,?)', e, user, action, String(detail))
}
export function markAssigned(e, uid, t, v, previous = null, reason = null) {
  check(t?.status === 'AVAILABLE', 'This tag is unavailable.', 409)
  check(!v.revoked && t.category === v.category, 'Check registration eligibility and pass category.', 409)
  check(
    !get("select 1 from tags where visitor=? and status='ASSIGNED'", v.id),
    'Visitor already has a locked tag.',
    409
  )
  check(
    run(
      "UPDATE tags SET status='ASSIGNED',visitor=?,assigned=CURRENT_TIMESTAMP WHERE id=? and event=? and status='AVAILABLE'",
      v.id,
      t.id,
      e
    ).changes,
    'Tag is already locked.',
    409
  )
  run(
    'insert into assignments(event,tag,visitor,operator,previous,reason) values(?,?,?,?,?,?)',
    e,
    t.id,
    v.id,
    uid,
    previous,
    reason
  )
}
