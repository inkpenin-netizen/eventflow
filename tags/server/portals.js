import express from 'express'
import { rateLimit, ipKeyGenerator } from 'express-rate-limit'
import { scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { z } from 'zod'
import { all, audit, check, digest, event, get, run, salt, tx } from './db.js'
import { label, id } from './validation.js'

const email = z.string().trim().toLowerCase().max(254).pipe(z.email())
const identity = z.object({ name: label, email })
const application = identity.extend({
  companyName: label,
  number: label,
  phone: z
    .string()
    .trim()
    .max(30)
    .regex(/^[+()0-9. -]+$/)
    .refine((v) => /^\d{7,15}$/.test(v.replace(/\D/g, ''))),
})
const derive = promisify(scrypt)
const passwordKey = (password, nonce) =>
  derive(password, nonce, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 })
const setupDuration = 48 * 3600000
const sessionDuration = 12 * 3600000
const kind = z.enum(['entry', 'stalls'])
const live = (e) =>
  check(e && ['published', 'active'].includes(e.status), 'This event portal is closed.', 404)
const details = `select a.id,a.name,a.email,a.phone,a.kind,a.created,a.counter,a.status,
  a.company_name as companyName,a.requested_number as requestedNumber,a.stall,
  a.setup_expires as expires,s.number,c.name as company,c.id as companyId,
  (s.active=1 and c.active=1) as enabled
  from portal_accounts a left join stalls s on s.event=a.event and s.id=a.stall
  left join companies c on c.event=a.event and c.id=s.company`
const account = (e, num) => get(details + ' where a.event=? and a.id=?', e, num)
function enabled(a) {
  return a && (a.kind === 'entry' || a.enabled)
}
function dropSessions(num) {
  run('delete from portal_sessions where account=?', num)
}
function issue(e, u, num, action) {
  const a = account(e, num)
  check(enabled(a), 'Enable the exhibitor and stall before issuing a login.', 409)
  const code = salt(),
    expires = Date.now() + setupDuration
  dropSessions(num)
  run(
    "update portal_accounts set status='invited',password_hash=null,setup_digest=?,setup_expires=? where id=?",
    digest(code),
    expires,
    num
  )
  audit(e, u, action, num)
  return { code, expires, kind: a.kind, email: a.email, scope: a.number || a.counter }
}
function selectStall(e, b, contact) {
  if (b.stall) {
    const s = get(
      'select s.id from stalls s join companies c on c.id=s.company and c.event=s.event where s.event=? and s.id=? and s.active=1 and c.active=1',
      e,
      id.parse(b.stall)
    )
    check(s, 'Choose an active stall in this event.')
    return s.id
  }
  const number = label.parse(b.number)
  check(
    !get('select 1 from stalls where event=? and number=? collate nocase', e, number),
    'This stall number already exists. Choose the existing stall or use a different number.',
    409
  )
  let company
  if (b.company) {
    company = id.parse(b.company)
    check(
      get('select 1 from companies where event=? and id=? and active=1', e, company),
      'Choose an active exhibitor.'
    )
  } else {
    const name = label.parse(b.companyName)
    check(
      !get('select 1 from companies where event=? and name=? collate nocase', e, name),
      'This exhibitor exists. Select it from the list.',
      409
    )
    company = run(
      "insert into companies(event,name,contact,email,phone,description,logo) values(?,?,?,?,?,'','')",
      e,
      name,
      contact.name,
      contact.email,
      contact.phone || ''
    ).lastInsertRowid
  }
  return run("insert into stalls(event,company,number,location) values(?,?,?,'')", e, company, number)
    .lastInsertRowid
}

// Mounted behind the organizer guard only. Setup secrets never enter the retry cache or audit log.
export const management = express.Router()
management.get('/', (req, res) =>
  res.json({
    accounts: all(
      details + " where a.event=? and a.status in ('pending','invited','active') order by a.id desc",
      req.e
    ),
  })
)
management.post('/', (req, res) => {
  const { body: b, e, uid: u } = req
  const action = z.enum(['invite', 'approve', 'decline', 'reset', 'revoke']).parse(b?.action)
  res.json(
    tx(() => {
      const a = action === 'invite' ? null : account(e, id.parse(b.id))
      if (action !== 'invite') check(a, 'Account not found.', 404)
      if (action === 'approve' || action === 'decline')
        check(a.status === 'pending', 'This request was already reviewed.', 409)
      if (action === 'reset' || action === 'revoke')
        check(['active', 'invited'].includes(a.status), 'This login is unavailable.', 409)
      if (action === 'decline' || action === 'revoke') {
        dropSessions(a.id)
        run(
          'update portal_accounts set status=?,setup_digest=null,setup_expires=null,password_hash=null where id=?',
          action === 'revoke' ? 'revoked' : 'declined',
          a.id
        )
        audit(e, u, action === 'revoke' ? 'Portal login revoked' : 'Stall request declined', a.id)
        return { ok: true }
      }
      check(!['archived', 'inactive'].includes(req.ev.status), 'This event is inactive.')
      if (action === 'reset') return issue(e, u, a.id, 'Portal setup link replaced')
      const type = a?.kind || kind.parse(b.kind)
      const contact = a || {
        ...identity.parse(b),
        phone: z.string().trim().max(30).optional().parse(b.phone),
      }
      if (!a)
        check(
          !get(
            "select 1 from portal_accounts where event=? and kind=? and email=? and status in ('pending','invited','active')",
            e,
            type,
            contact.email
          ),
          'This email already has a request or login here. Review it or issue a new setup link.',
          409
        )
      const stall = type === 'stalls' ? selectStall(e, b, contact) : null
      const counter = type === 'entry' ? label.parse(b.counter) : null
      if (a) run('update portal_accounts set stall=? where id=?', stall, a.id)
      const num =
        a?.id ||
        run(
          "insert into portal_accounts(event,kind,name,email,phone,stall,counter,status) values(?,?,?,?,?,?,?,'invited')",
          e,
          type,
          contact.name,
          contact.email,
          contact.phone || '',
          stall,
          counter
        ).lastInsertRowid
      return issue(e, u, num, a ? 'Stall request approved' : 'Portal login invited')
    })
  )
})

const cookieName = 'ef_portal'
const readCookie = (req) =>
  digest(
    (req.headers.cookie || '')
      .split(';')
      .map((s) => s.trim())
      .find((s) => s.startsWith(cookieName + '='))
      ?.slice(cookieName.length + 1) || ''
  )
function cookieOptions(req) {
  return {
    httpOnly: true,
    sameSite: 'strict',
    secure: req.ef.origin.startsWith('https:'),
    path: req.portalPath,
  }
}
function startSession(req, res, num) {
  const secret = salt()
  run('delete from portal_sessions where digest=?', readCookie(req))
  run(
    'insert into portal_sessions(digest,account,expires) values(?,?,?)',
    digest(secret),
    num,
    Date.now() + sessionDuration
  )
  res.cookie(cookieName, secret, { ...cookieOptions(req), maxAge: sessionDuration })
  res.json({ ok: true })
}
function current(req) {
  const row = get(
    'select account from portal_sessions where digest=? and expires>?',
    readCookie(req),
    Date.now()
  )
  const a = row && account(req.e, row.account)
  if (!enabled(a) || a.kind !== req.kind || a.status !== 'active') return null
  return a
}
const clientIP = (req) => ipKeyGenerator(req.ef.headers.get('cf-connecting-ip') || req.ip)
const slowDown = rateLimit({
  keyGenerator: clientIP,
  windowMs: 15 * 60000,
  limit: 30,
  skipSuccessfulRequests: true,
  validate: false,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Try again in 15 minutes.' },
})
const requestLimit = rateLimit({
  keyGenerator: clientIP,
  windowMs: 15 * 60000,
  limit: 20,
  validate: false,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try later.' },
})
export async function syncCompanyPortalLogin(e, companyId, { name, contact, email: rawEmail, phone, password, active = true }) {
  const normalized = String(rawEmail || '').trim().toLowerCase()
  const pass = String(password || '')
  if (!normalized || !pass) return null
  const nonce = salt()
  const key = await passwordKey(pass, nonce)
  const hash = nonce + '.' + key.toString('hex')
  return tx(() => {
    let stallRow = get('select id from stalls where event=? and company=? and active=1 order by id limit 1', e, companyId)
    if (!stallRow) {
      let num = `EXH-${companyId}`
      if (get('select 1 from stalls where event=? and number=? collate nocase', e, num)) {
        num = `EXH-${companyId}-${Date.now().toString(36).slice(-4).toUpperCase()}`
      }
      const inserted = run(
        "insert into stalls(event,company,number,location,active) values(?,?,?,'',1)",
        e,
        companyId,
        num
      )
      stallRow = { id: Number(inserted.lastInsertRowid) }
    }
    const status = active ? 'active' : 'revoked'
    const existing = get(
      "select id from portal_accounts where event=? and kind='stalls' and email=? collate nocase",
      e,
      normalized
    )
    if (existing) {
      run(
        'update portal_accounts set name=?,email=?,phone=?,company_name=?,stall=?,status=?,password_hash=?,setup_digest=null,setup_expires=null where id=?',
        contact || name,
        normalized,
        phone || '',
        name,
        stallRow.id,
        status,
        hash,
        existing.id
      )
      if (!active) dropSessions(existing.id)
      return existing.id
    }
    const inserted = run(
      "insert into portal_accounts(event,kind,name,email,phone,company_name,stall,status,password_hash) values(?,'stalls',?,?,?,?,?,?,?)",
      e,
      contact || name,
      normalized,
      phone || '',
      name,
      stallRow.id,
      status,
      hash
    )
    return Number(inserted.lastInsertRowid)
  })
}

export function portalRoutes(api) {
  const router = express.Router({ mergeParams: true, caseSensitive: true })
  router.use(
    (req, res, next) => {
      res.set('Cache-Control', 'private, no-store')
      req.kind = kind.parse(req.params.kind)
      req.portalPath = req.baseUrl
      const row = get('select id,slug,name,status from events where slug=?', req.params.slug)
      live(row)
      req.e = row.id
      req.portalEvent = row
      if (req.method === 'POST') check(req.is('application/json'), 'JSON required.', 415)
      next()
    },
    express.json({ limit: '96kb' })
  )
  router.get('/info', (req, res) => {
    const a = current(req)
    res.json({ name: req.portalEvent.name, signedIn: !!a, scope: a?.number || a?.counter })
  })
  router.post('/request', requestLimit, (req, res) => {
    check(req.kind === 'stalls', 'Only organizers can invite entry staff.', 403)
    const b = application.parse(req.body)
    tx(() => {
      const r = run(
        `insert into portal_accounts(event,kind,name,email,phone,company_name,requested_number,status)
        values(?,'stalls',?,?,?,?,?,'pending') on conflict do nothing`,
        req.e,
        b.name,
        b.email,
        b.phone,
        b.companyName,
        b.number
      )
      if (r.changes) audit(req.e, 'registration', 'Stall access requested', r.lastInsertRowid)
    })
    res.json({ ok: true })
  })
  router.post('/activate', slowDown, async (req, res) => {
    const { code, password } = z
      .object({ code: z.string().length(32), password: z.string().min(12).max(128) })
      .parse(req.body)
    const hash = digest(code)
    const lookup = () =>
      get(
        "select id from portal_accounts where event=? and kind=? and status='invited' and setup_digest=? and setup_expires>?",
        req.e,
        req.kind,
        hash,
        Date.now()
      )
    const invalid = 'This setup link has expired or was already used. Ask the organizer for a new one.'
    check(lookup(), invalid, 400)
    const nonce = salt(),
      key = await passwordKey(password, nonce)
    const num = tx(() => {
      const row = lookup()
      check(row, invalid, 400)
      check(enabled(account(req.e, row.id)), 'This stall is inactive.', 403)
      run(
        "update portal_accounts set password_hash=?,setup_digest=null,setup_expires=null,status='active' where id=?",
        nonce + '.' + key.toString('hex'),
        row.id
      )
      audit(req.e, 'portal-' + row.id, 'Portal login activated', req.kind)
      return row.id
    })
    startSession(req, res, num)
  })
  router.post('/login', slowDown, async (req, res) => {
    const b = identity
      .pick({ email: true })
      .extend({ password: z.string().min(1).max(128) })
      .parse(req.body)
    const lookup = () =>
      get(
        "select id,password_hash from portal_accounts where event=? and kind=? and email=? and status='active'",
        req.e,
        req.kind,
        b.email
      )
    const before = lookup()
    const [nonce, hex] = before?.password_hash?.split('.') || [salt(), '00'.repeat(64)]
    const key = await passwordKey(b.password, nonce)
    const after = lookup()
    const portalMatch =
      timingSafeEqual(key, Buffer.from(hex, 'hex')) &&
      before &&
      before.id === after?.id &&
      before.password_hash === after.password_hash &&
      enabled(account(req.e, before.id))
    if (portalMatch) return startSession(req, res, before.id)

    if (req.kind === 'stalls') {
      const comp = get(
        "select id,name,contact,email,phone,password,active from companies where event=? and email=? collate nocase and active=1 and password!=''",
        req.e,
        b.email
      )
      if (
        comp &&
        timingSafeEqual(Buffer.from(digest(comp.password)), Buffer.from(digest(b.password)))
      ) {
        const accountId = await syncCompanyPortalLogin(req.e, comp.id, {
          name: comp.name,
          contact: comp.contact,
          email: comp.email,
          phone: comp.phone,
          password: comp.password,
          active: true,
        })
        if (accountId && enabled(account(req.e, accountId))) {
          return startSession(req, res, accountId)
        }
      }
    }

    check(false, 'Check your email and password, or ask the organizer for a setup link.', 401)
  })
  router.post('/logout', (req, res) => {
    run('delete from portal_sessions where digest=?', readCookie(req))
    res.clearCookie(cookieName, cookieOptions(req))
    res.json({ ok: true })
  })
  // Never use the preview organizer, proxy identity or connector on these paths.
  router.use(
    '/v1',
    rateLimit({
      keyGenerator: clientIP,
      windowMs: 60000,
      limit: 12000,
      validate: false,
      standardHeaders: true,
      legacyHeaders: false,
    }),
    (req, res, next) => {
      const a = current(req)
      check(a, 'Please sign in again.', 401)
      const requested = req.get('x-event-id') || req.query.event
      check(!requested || requested === req.e, 'Event access denied.', 403)
      req.uid = 'portal-' + a.id
      req.role = req.kind === 'entry' ? 'operator' : 'exhibitor'
      req.grant = { company: a.companyId, stall: a.stall, counter: a.counter }
      req.admin = false
      req.actor = { id: req.uid, name: a.name, email: a.email, role: req.role, events: [req.e] }
      req.list = [{ ...req.portalEvent, role: req.role, grant: req.grant }]
      if (req.path === '/session')
        return res.json({
          events: req.list,
          actor: req.actor,
          owner: false,
          preview: req.ef.preview,
          portal: true,
          scope: a.counter || 'Stall ' + a.number + ' · ' + a.company,
        })
      req.ev = event(req.e)
      next()
    },
    api
  )
  router.use((req, res) => res.status(404).json({ error: 'Portal endpoint not found.' }))
  return router
}
