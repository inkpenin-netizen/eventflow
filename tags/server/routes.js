import express from 'express'
import multer from 'multer'
import { z } from 'zod'
import { get, all, run, tx, check, fail, json, markAssigned, audit, dir, artPath, digest, event } from './db.js'
import { label, short, id, tagSchema, paperSchema, validate } from './validation.js'
import { fields, priorities, statuses } from '../shared.js'
import { pdf } from './print.js'
import { upload } from './upload.js'
import { eventFromRow, register, tokenFromInput } from '../../src/api.js'
import { listing, summary } from './reports.js'
import { management, syncCompanyPortalLogin } from './portals.js'
import { sendExhibitorCredentialsEmail } from './mailer.js'
const api = express.Router()
export default api
const allow =
  (...roles) =>
  (req, res, next) => {
    check(req.admin || roles.includes(req.role), 'You do not have access to this operation.', 403)
    next()
  }
const admin = allow(),
  desk = allow('operator'),
  partner = allow('exhibitor', 'staff')
const template = (e, id) => {
  const t = get('select * from templates where event=? and id=?', e, id)
  check(t, 'Template not found.', 404)
  return { ...t, config: JSON.parse(t.config) }
}
const batch = (e, id) => {
  const b = get('select * from batches where event=? and id=?', e, id)
  check(b, 'Batch not found.', 404)
  return b
}
const complete =
  "exists(select 1 from jobs j where j.batch=t.batch and j.kind='GENERATE' and j.status='COMPLETED')"
const byTag = (e, code, manual = true) => {
  const token = label.parse(code)
  const serial = manual ? code.toUpperCase() : ''
  const sql =
    'select t.*,a.category from tags t join batches b on b.id=t.batch join templates a on a.id=b.template where '
  const t =
    get(sql + 't.event=? and (t.token=? or t.serial=?) and ' + complete, e, token, serial) ||
    get(sql + '(t.token=? or t.serial=?) and ' + complete, token, serial)
  check(t, 'This tag is invalid.', 404)
  return t
}
const isAttendanceOnly = (ev) => Boolean(ev?.attendanceOnly) || /star[- ]?night/i.test(`${ev?.slug || ''} ${ev?.name || ''}`)

function visitor(e, code) {
  const input = z.string().trim().min(1).max(1500).parse(code)
  const token = tokenFromInput(input)
  const matchCol = token ? 'v.ticket=?' : 'v.id=?'
  const matchVal = token || input
  const sql =
    "select v.id,v.event,v.name,v.company,v.category,v.consent,v.revoked,t.serial,ev.name as eventName,ev.slug as eventSlug from visitors v left join events ev on ev.id=v.event left join tags t on t.visitor=v.id and t.status='ASSIGNED' where "
  const v = get(sql + 'v.event=? and ' + matchCol, e, matchVal) || get(sql + matchCol, matchVal)
  check(v, 'Ticket not found.', 404)
  check(!v.revoked, 'Registration has been cancelled.', 409)
  return v
}
function scopedStall(req, num) {
  const s = get(
    'select s.*,c.name from stalls s join companies c on c.id=s.company where s.id=? and s.event=? and c.active=1 and s.active=1',
    id.parse(num),
    req.e
  )
  check(
    s && (req.admin || (s.company === req.grant?.company && (!req.grant.stall || s.id === req.grant.stall))),
    'Stall unavailable.',
    403
  )
  return s
}
const write = (route, roleGate, fn) =>
  api.post('/' + route, roleGate, (req, res) => {
    const { uid, e, body, ev } = req
    check(body && typeof body === 'object', 'JSON body required.')
    if (!['ticket', 'validate', 'retry', 'cancel'].includes(route))
      check(!['archived', 'inactive'].includes(ev.status), 'This event is inactive.')
    const key = req.get('Idempotency-Key')
    const rid = key && digest(json([uid, route, e, label.parse(key), body]))
    const result = tx(() => {
      const old = rid && get('select result from tag_requests where id=?', rid)
      if (old) return JSON.parse(old.result)
      const data = fn(req, body, e, uid) || { ok: true }
      if (rid && !['ticket', 'validate'].includes(route))
        run(
          'insert into tag_requests(id,user,event,route,result) values(?,?,?,?,?)',
          rid,
          uid,
          e,
          route,
          json(data)
        )
      return data
    })
    res.json(result)
  })
api.use('/portals', admin, management)
api.get('/state', (req, res) => {
  const { ev, e, admin, grant, role } = req
  const state = { event: ev, role }
  if (admin) {
    state.templates = all('select * from templates where event=? order by id desc', e).map((t) => ({
      ...t,
      config: JSON.parse(t.config),
    }))
    state.batches = all(
      `select b.id,b.name,b.template,b.created,b.qty,b.prefix,b.start,b.config,a.name as templateName,a.category,
 (select count(*) from tags t where t.batch=b.id and t.status='ASSIGNED') assigned,
 (select count(*) from tags t where t.batch=b.id and t.printed is not null) printed
 from batches b join templates a on a.id=b.template where b.event=? order by b.id desc`,
      e
    ).map((b) => ({ ...b, config: JSON.parse(b.config) }))
    state.jobs = all(
      'select id,batch,kind,status,done,part,error,created,updated from jobs where event=? order by id desc',
      e
    )
    state.recent = all('select * from audit where event=? order by id desc limit 8', e)
  }
  if (role !== 'operator') {
    state.companies = all(
      'select * from companies where event=? and (? or id=?)',
      e,
      +admin,
      grant?.company || 0
    )
    state.stalls = all(
      'select s.*,c.name,c.active as companyActive from stalls s join companies c on c.id=s.company where s.event=? and (? or (s.company=? and (?=0 or s.id=?)))',
      e,
      +admin,
      grant?.company || 0,
      grant?.stall || 0,
      grant?.stall || 0
    )
    if (admin || (role === 'exhibitor' && !grant?.stall))
      state.team = all(
        'select * from roles where event=? and (? or company=?)',
        e,
        +admin,
        grant?.company || 0
      )
  }
  res.json(state)
})
api.get('/summary', partner, (req, res) => res.json(summary(req)))
api.get('/history', desk, (req, res) => listing(req, res, 'history'))
api.get('/list', (req, res) => listing(req, res))
api.post(
  '/art',
  admin,
  multer({ limits: { fileSize: 12 * 1024 * 1024, files: 1 } }).single('file'),
  async (req, res) => {
    check(req.file, 'Choose a file.')
    const a = await upload(req.file.buffer)
    run('insert into tag_art(art,event,iw,ih) values(?,?,?,?)', a.art, req.e, a.iw, a.ih)
    res.json(a)
  }
)
api.get('/art/:key', admin, (req, res) => {
  const key = req.params.key
  check(
    key === 'reference' || get('select 1 from tag_art where art=? and event=?', key, req.e),
    'Artwork not found.',
    404
  )
  res.sendFile(artPath(key), { dotfiles: 'allow' })
})
write('templates', admin, (req, b, e, u) => {
  let config = tagSchema.parse(b.config)
  const art = label.parse(b.art)
  const a =
    art === 'reference'
      ? { iw: 4096, ih: 410 }
      : get('select iw,ih from tag_art where art=? and event=?', art, e)
  check(a, 'Upload the artwork first.')
  Object.assign(config, a)
  validate(config)
  let parent = null,
    version = 1
  if (b.id) {
    const old = template(e, id.parse(b.id))
    parent = old.parent || old.id
    version = get('select max(version) n from templates where parent=? or id=?', parent, parent).n + 1
  }
  const key = run(
    'insert into templates(event,parent,version,name,category,art,config) values(?,?,?,?,?,?,?)',
    e,
    parent,
    version,
    label.parse(b.name),
    label.parse(b.category),
    art,
    json(config)
  ).lastInsertRowid
  audit(e, u, 'Template saved', b.name + ' · v' + version)
  return { id: key }
})
write('clone', admin, (req, b, e, u) => {
  const t = template(e, id.parse(b.id))
  const target = req.list.find((a) => a.id === b.target)
  check(target?.role === 'admin' && target.status !== 'archived', 'Select an accessible event.', 403)
  if (t.art !== 'reference')
    run(
      'insert or ignore into tag_art(art,event,iw,ih) values(?,?,?,?)',
      t.art,
      target.id,
      t.config.iw,
      t.config.ih
    )
  const result = run(
    'insert into templates(event,version,name,category,art,config) values(?,1,?,?,?,?)',
    target.id,
    t.name + ' (copy)',
    t.category,
    t.art,
    json(t.config)
  )
  audit(target.id, u, 'Template copied', t.name)
  return { id: result.lastInsertRowid }
})
api.post('/sample', admin, async (req, res) => {
  const t = template(req.e, id.parse(req.body.template)),
    p = paperSchema.parse(req.body.paper),
    single = req.body.single === true
  validate(t.config, single ? null : p)
  const { layout } = await import('../shared.js')
  const qty = single ? 1 : layout(t.config, p, 1).count
  res.type('application/pdf').attachment(single ? 'sample-tag.pdf' : 'sample-sheet.pdf')
  await pdf(
    res,
    t.config,
    t.art,
    p,
    qty,
    (k, n) =>
      Array.from({ length: n }, (_, i) => ({
        category: t.category,
        name: 'Sample',
        company: 'Company',
        token: 'SAMPLE-UNASSIGNABLE-' + String(k + i + 1).padStart(12, '0'),
      })),
    undefined,
    single
  )
})
write('batches', admin, (req, b, e, u) => {
  const {
    name,
    template: tid,
    qty,
    prefix,
    start,
    paper,
    selection,
  } = z
    .object({
      name: label,
      template: id,
      qty: id.max(200000),
      prefix: z.string().regex(/^[A-Z0-9-]{1,24}$/),
      start: id.max(999999999),
      paper: paperSchema,
      selection: z.array(label).max(100000).default([]),
    })
    .parse(b)
  const t = template(e, tid)
  validate(t.config, paper)
  check(
    !get(
      'select id from batches where event=? and prefix=? and start<? and start+qty>?',
      e,
      prefix,
      start + qty,
      start
    ),
    'This serial range is reserved. Change the starting number or prefix.',
    409
  )
  if (selection.length) {
    check(
      selection.length === qty && new Set(selection).size === qty,
      'Choose one unique registration per tag.'
    )
    const n = get(
      "select count(*) n from visitors where event=? and revoked=0 and category=? and id in (select value from json_each(?)) and not exists(select 1 from tags where visitor=visitors.id and status='ASSIGNED')",
      e,
      t.category,
      json(selection)
    ).n
    check(n === qty, 'Check category and active assignments for these registrations.', 409)
  } else check(!t.config.showCompany && !t.config.showName, 'Personalized templates require pre-assignment.')
  const batch = run(
    'insert into batches(event,template,name,qty,prefix,start,config,selection,creator) values(?,?,?,?,?,?,?,?,?)',
    e,
    tid,
    name,
    qty,
    prefix,
    start,
    json(paper),
    json(selection),
    u
  ).lastInsertRowid
  const job = run("insert into jobs(event,batch,kind) values(?,?,'GENERATE')", e, batch).lastInsertRowid
  audit(e, u, 'Generation queued', name + ' · ' + qty)
  return { id: batch, job }
})
write('print', admin, (req, b, e, u) => {
  const a = batch(e, id.parse(b.id)),
    part = z
      .number()
      .int()
      .min(0)
      .max(a.qty)
      .parse(b.part || 0)
  check(!part || Math.ceil(a.qty / part) <= 500, 'Use a larger split size. Maximum 500 files.')
  check(
    get("select 1 from jobs where batch=? and kind='GENERATE' and status='COMPLETED'", a.id),
    'Generation is incomplete.'
  )
  check(
    !get("select 1 from jobs where batch=? and status in ('PROCESSING','QUEUED')", a.id),
    'A job is already running.'
  )
  check(
    !get("select 1 from jobs where batch=? and kind='PRINT' and status='COMPLETED'", a.id) ||
      b.confirm === true,
    'Confirm the duplicate print risk first.'
  )
  const job = run(
    "insert into jobs(event,batch,kind,part) values(?,?,'PRINT',?)",
    e,
    a.id,
    part
  ).lastInsertRowid
  audit(e, u, 'Print job queued', a.name)
  return { job }
})
for (const action of ['retry', 'cancel'])
  write(action, admin, (req, b, e, u) => {
    const j = get('select * from jobs where id=? and event=?', id.parse(b.id), e)
    check(
      j && (action === 'retry' ? ['FAILED', 'CANCELLED'] : ['PROCESSING', 'QUEUED']).includes(j.status),
      'This job has changed. Refresh and try again.'
    )
    run(
      'update jobs set status=?,error=null,updated=CURRENT_TIMESTAMP where id=?',
      action === 'retry' ? 'QUEUED' : 'CANCELLED',
      j.id
    )
    audit(e, u, action === 'retry' ? 'Job resumed' : 'Job cancelled', j.id)
  })
api.get('/download/:id', admin, (req, res) => {
  const j = get(
    "select * from jobs where id=? and event=? and kind='PRINT' and status='COMPLETED'",
    id.parse(req.params.id),
    req.e
  )
  check(j, 'Print file is unavailable.', 404)
  audit(req.e, req.uid, 'Print file downloaded', 'Batch ' + j.batch + ' · job ' + j.id)
  res.download(dir + '/' + j.path, 'EventFlow-' + j.batch + (j.part ? '.zip' : '.pdf'), { dotfiles: 'allow' })
})
write('printed', admin, (req, b, e, u) => {
  const a = batch(e, id.parse(b.id))
  check(
    get("select 1 from jobs where batch=? and kind='PRINT' and status='COMPLETED'", a.id),
    'Generate a PDF first.'
  )
  run('update tags set printed=coalesce(printed,CURRENT_TIMESTAMP) where batch=?', a.id)
  audit(e, u, 'Printing confirmed', a.name)
})
api.post('/walk-in', desk, async (req, res) => {
  const {
    e,
    uid,
    ef: { env, ctx, origin },
    actor,
  } = req
  const row = get('select * from events where id=?', e)
  check(['published', 'active'].includes(row.status), 'Registration is closed.', 409)
  const b = req.body
  const category = label.parse(b.category || 'Visitor'),
    sharing = +(b.sharing === true)
  const key = req.get('Idempotency-Key'),
    rid = key && digest(json([uid, 'walk-in', e, label.parse(key), b]))
  const prev = rid && get('select result from tag_requests where id=?', rid)
  if (prev) return res.json(JSON.parse(prev.result))
  const response = await register(
    new Request(origin + '/api/v1/walk-in'),
    env.DB,
    { values: b.values, consent: b.consent },
    eventFromRow(row),
    {
      row,
      actor,
      env,
      ctx,
      extraInserts: (v) => [
        env.DB.prepare(
          "insert into tag_consent(visitor,category,source,sharing,notice) select id,?,'Walk-in',?,? from registrations where id=?"
        ).bind(category, sharing, req.ev.privacy, v.id),
        ...(rid
          ? [
              env.DB.prepare(
                "insert into tag_requests(id,user,event,route,result) select ?,?,?,'walk-in',? from registrations where id=?"
              ).bind(rid, uid, e, json({ id: v.id }), v.id),
            ]
          : []),
      ],
    }
  )
  const result = await response.json()
  if (!response.ok) return res.status(response.status).json(result)
  audit(e, uid, 'Walk-in registered', result.pass.id)
  res.json({ id: result.pass.id, email: result.pass.emailStatus })
})
write('ticket', desk, (req, b, e) => {
  const input = String(b.code ?? '').trim()
  let lookup = input
  const fromWristband = /^TF-[A-F0-9]{32}$/.test(input)
  if (fromWristband) {
    const tag = byTag(e, input, false)
    check(
      tag.status === 'ASSIGNED' && tag.visitor,
      tag.status === 'AVAILABLE'
        ? 'Scan the visitor ticket first to link this wristband.'
        : 'This wristband is inactive.',
      409
    )
    lookup = tag.visitor
  } else if (/^[+() 0-9.-]{8,19}$/.test(input)) {
    let mobile = input.replace(/[^0-9]/g, '')
    if (mobile.length === 10) mobile = '91' + mobile
    let matches = all(
      "select id from registrations where event_id=? and mobile=? and status='active' limit 2",
      e,
      '+' + mobile
    )
    if (!matches.length) {
      matches = all("select id from registrations where mobile=? and status='active' limit 2", '+' + mobile)
    }
    check(matches.length === 1, 'No single active match. Use the ticket or registration ID.', 404)
    lookup = matches[0].id
  }
  const v = visitor(e, lookup)
  // Resolve the current registration only at the authorized desk. Stall lookups
  // use a separate consent-filtered projection and never receive this object.
  const record = get('select event_id,mobile,email,form_values from registrations where id=?', v.id)
  const saved = JSON.parse(record.form_values)
  const visitorEv = event(record.event_id) || req.ev
  const attendanceOnly = isAttendanceOnly(visitorEv)
  const details = Object.fromEntries(
    visitorEv.fields.filter((f) => Object.hasOwn(saved, f.key)).map((f) => [f.key, saved[f.key]])
  )
  return { ...v, mobile: record.mobile, email: record.email, details, fromWristband, attendanceOnly }
})
write('validate', desk, (req, b, e) => {
  const t = byTag(e, b.code)
  check(
    t.status === 'AVAILABLE' || (t.status === 'ASSIGNED' && t.visitor === b.visitor),
    'This tag is ' + t.status.toLowerCase() + '.',
    409
  )
  return { serial: t.serial, category: t.category, status: t.status }
})
write('assign', desk, (req, b, e, u) => {
  const v = visitor(e, b.visitor)
  const visitorEvent = v.event || e
  const visitorEv = event(visitorEvent) || req.ev
  const attendanceOnly = isAttendanceOnly(visitorEv)

  if (attendanceOnly) {
    const n = new Date(),
      now = n.toISOString(),
      day = new Date(+n + 19800000).toISOString().slice(0, 10),
      k = visitorEv.attendanceMode === 'daily' ? day : '*'
    const key = crypto.randomUUID(),
      counter = label.parse(req.grant?.counter || b.counter || 'Main entry')
    const added = run(
      'insert into attendance(event_id,visitor_id,attendance_day,event_day,attempt_id,checked_at,actor_id,desk) values(?,?,?,?,?,?,?,?) on conflict(event_id,visitor_id,attendance_day) do nothing',
      visitorEvent,
      v.id,
      k,
      day,
      key,
      now,
      u,
      counter
    ).changes
    if (!added) {
      check(req.ev.settings.reentry === 'Allow', 'Already admitted. Re-entry is disabled.', 409)
      check(
        !get("select 1 from admissions where visitor=? and created>datetime('now','-15 seconds')", v.id),
        'Duplicate entry scan. Already admitted.',
        409
      )
    }
    const admission = added ? 'Admitted' : 'Re-entry'
    run(
      'insert into scan_logs(id,event_id,visitor_id,event_day,outcome,scanned_at,actor_id,desk) values(?,?,?,?,?,?,?,?)',
      key,
      visitorEvent,
      v.id,
      day,
      added ? 'verified' : 'duplicate',
      now,
      u,
      counter
    )
    run(
      'insert into admissions(event,visitor,tag,operator,counter) values(?,?,null,?,?)',
      visitorEvent,
      v.id,
      u,
      counter
    )
    audit(e, u, 'Attendance recorded', v.id + ' · ' + admission)
    return { serial: null, admission }
  }

  const t = byTag(e, b.code)
  const tagEvent = t.event || e
  const existing = t.status === 'ASSIGNED' && t.visitor === v.id
  if (!existing) markAssigned(tagEvent, u, t, v)
  if (typeof b.sharing === 'boolean' && +b.sharing !== v.consent)
    audit(e, u, b.sharing ? 'Sharing approved' : 'Sharing withdrawn', v.id)
  if (typeof b.sharing === 'boolean')
    run(
      'insert into tag_consent(visitor,sharing,notice) values(?,?,?) on conflict(visitor) do update set sharing=excluded.sharing,notice=excluded.notice,updated=CURRENT_TIMESTAMP',
      v.id,
      +b.sharing,
      visitorEv.privacy || req.ev.privacy
    )
  let admission = 'Not recorded'
  if (b.admit === true) {
    const n = new Date(),
      now = n.toISOString(),
      day = new Date(+n + 19800000).toISOString().slice(0, 10),
      k = visitorEv.attendanceMode === 'daily' ? day : '*'
    const key = crypto.randomUUID(),
      counter = label.parse(req.grant?.counter || b.counter || 'Main entry')
    const added = run(
      'insert into attendance(event_id,visitor_id,attendance_day,event_day,attempt_id,checked_at,actor_id,desk) values(?,?,?,?,?,?,?,?) on conflict(event_id,visitor_id,attendance_day) do nothing',
      visitorEvent,
      v.id,
      k,
      day,
      key,
      now,
      u,
      counter
    ).changes
    if (!added) {
      check(req.ev.settings.reentry === 'Allow', 'Already admitted. Re-entry is disabled.', 409)
      check(
        !get("select 1 from admissions where visitor=? and created>datetime('now','-15 seconds')", v.id),
        'Duplicate entry scan. Already admitted.',
        409
      )
    }
    admission = added ? 'Admitted' : 'Re-entry'
    run(
      'insert into scan_logs(id,event_id,visitor_id,event_day,outcome,scanned_at,actor_id,desk) values(?,?,?,?,?,?,?,?)',
      key,
      visitorEvent,
      v.id,
      day,
      added ? 'verified' : 'duplicate',
      now,
      u,
      counter
    )
    run(
      'insert into admissions(event,visitor,tag,operator,counter) values(?,?,?,?,?)',
      tagEvent,
      v.id,
      t.id,
      u,
      counter
    )
  }
  audit(e, u, existing ? 'Tag verified' : 'Tag locked', t.serial + ' · ' + admission)
  return { serial: t.serial, admission }
})
write('retire', admin, (req, b, e, u) => {
  const t = byTag(e, b.serial),
    reason = label.parse(b.reason),
    status = z.enum(['LOST', 'VOID', 'REPLACED']).parse(b.status)
  check(
    ['AVAILABLE', 'ASSIGNED'].includes(t.status) || (t.status === 'LOST' && status === 'REPLACED'),
    'This tag is already inactive.'
  )
  run('update tags set status=?,retired=CURRENT_TIMESTAMP where id=?', status, t.id)
  if (status === 'REPLACED') {
    check(t.visitor, 'Only visitor tags can be replaced.')
    const v = visitor(e, t.visitor),
      next = byTag(e, b.code)
    markAssigned(e, u, next, v, t.id, reason)
  }
  audit(e, u, 'Tag ' + status.toLowerCase(), t.serial + ' · ' + reason)
})
write('consent', admin, (req, b, e, u) => {
  const v = visitor(e, b.visitor)
  const category = label.parse(b.category)
  check(!v.serial || category === v.category, 'A locked pass category cannot be changed.')
  run(
    'insert into tag_consent(visitor,category,sharing,notice) values(?,?,?,?) on conflict(visitor) do update set sharing=excluded.sharing,category=excluded.category,notice=excluded.notice,updated=CURRENT_TIMESTAMP',
    v.id,
    category,
    +(b.sharing === true),
    req.ev.privacy
  )
  audit(e, u, 'Registration permissions updated', v.id)
})
api.post('/companies', admin, async (req, res, next) => {
  try {
    const { uid: u, e, body: b, ev } = req
    check(b && typeof b === 'object', 'JSON body required.')
    check(!['archived', 'inactive'].includes(ev.status), 'This event is inactive.')
    const companyName = label.parse(b.name)
    const [contact, email, phone, description, logo, password] = [
      'contact',
      'email',
      'phone',
      'description',
      'logo',
      'password',
    ].map((k) => short.parse(b[k]))
    const values = [companyName, contact, email, phone, description, logo, password]
    const { shouldEmail, companyId, active } = tx(() => {
      let send = Boolean(email)
      let companyId
      let active = true
      if (b.id) {
        const cid = id.parse(b.id)
        active = !!b.active
        check(
          run(
            'update companies set name=?,contact=?,email=?,phone=?,description=?,logo=?,password=?,active=? where id=? and event=?',
            ...values,
            +active,
            cid,
            e
          ).changes,
          'Company not found.'
        )
        companyId = cid
        send = Boolean(email)
      } else {
        const inserted = run(
          'insert into companies(name,contact,email,phone,description,logo,password,event) values(?,?,?,?,?,?,?,?)',
          ...values,
          e
        )
        companyId = Number(inserted.lastInsertRowid)
      }
      audit(e, u, 'Exhibitor saved', companyName)
      return { shouldEmail: send, companyId, active }
    })

    if (email && password) {
      await syncCompanyPortalLogin(e, companyId, {
        name: companyName,
        contact,
        email,
        phone,
        password,
        active,
      })
    }

    let emailSent = false
    let emailError = null
    if (shouldEmail) {
      try {
        const info = await sendExhibitorCredentialsEmail(
          {
            to: email,
            companyName,
            contactName: contact,
            password,
            eventName: ev?.name,
          },
          req.ef?.env || process.env
        )
        emailSent = true
        console.log(`Exhibitor credentials email sent to ${email} (${info.provider})`)
      } catch (err) {
        emailError = err?.message || 'Email delivery failed.'
        console.error(`Exhibitor credentials email failed for ${email}:`, emailError)
      }
    }
    res.json({ ok: true, emailSent, emailError })
  } catch (err) {
    next(err)
  }
})
write('stalls', admin, (req, b, e, u) => {
  const company = id.parse(b.company)
  check(get('select 1 from companies where id=? and event=?', company, e), 'Invalid company.')
  if (b.id)
    check(
      run(
        'update stalls set number=?,location=?,active=? where id=? and event=? and company=?',
        label.parse(b.number),
        short.parse(b.location),
        +!!b.active,
        id.parse(b.id),
        e,
        company
      ).changes,
      'Stall not found.'
    )
  else
    run(
      'insert into stalls(event,company,number,location) values(?,?,?,?)',
      e,
      company,
      label.parse(b.number),
      short.parse(b.location)
    )
  audit(e, u, 'Stall saved', b.number)
})
write('team', allow('exhibitor'), (req, b, e, u) => {
  check(req.admin || !req.grant?.stall, 'Only company administrators can manage staff.', 403)
  if (b.remove) {
    const row = get('select * from roles where event=? and id=?', e, id.parse(b.remove))
    check(
      row && (req.admin || (row.company === req.grant.company && row.role === 'staff')),
      'Access denied.',
      403
    )
    run('delete from roles where id=?', row.id)
    audit(e, u, 'Staff access revoked', row.id)
    return
  }
  const role = z.enum(['exhibitor', 'staff']).parse(b.role)
  check(role === 'staff' || req.admin, 'Only administrators can grant company-wide access.', 403)
  const company = id.parse(b.company)
  check(get('select 1 from companies where id=? and event=?', company, e), 'Company not found.')
  const stall = role === 'staff' ? scopedStall(req, b.stall) : null
  check(!stall || stall.company === company, 'Choose a stall from this company.')
  run(
    'insert into roles(event,company,role,user,name,stall) values(?,?,?,?,?,?)',
    e,
    company,
    role,
    z.email().parse(b.email.toLowerCase()),
    label.parse(b.name),
    stall?.id || null
  )
  audit(e, u, 'Access granted', role + ' · ' + company)
})
write('scan', partner, (req, b, e, u) => {
  const stall = scopedStall(req, b.stall)
  const t = byTag(e, b.code, req.admin)
  check(t.status === 'ASSIGNED', 'The wristband is not active.', 409)
  const v = visitor(e, t.visitor)
  check(
    req.ev.settings.allow && v.consent,
    'Visitor sharing is disabled. Ask the visitor to update consent at an entry desk.',
    403
  )
  const lead = get(
    `insert into leads(event,visitor,company,stall,staff) values(?,?,?,?,?) on conflict(event,visitor,stall) do update set visits=visits+1,updated=CURRENT_TIMESTAMP returning id,visits`,
    e,
    v.id,
    stall.company,
    stall.id,
    u
  )
  run('insert into visits(event,lead,staff) values(?,?,?)', e, lead.id, u)
  audit(e, u, lead.visits > 1 ? 'Repeat stall visit' : 'Lead captured', stall.number)
  return lead
})
write('leads', partner, (req, b, e, u) => {
  const lead = get(
    'select l.* from leads l join visitors v on v.id=l.visitor where l.id=? and l.event=? and v.consent=1 and v.revoked=0',
    id.parse(b.id),
    e
  )
  check(lead && req.ev.settings.allow, 'Lead unavailable.', 404)
  scopedStall(req, lead.stall)
  run(
    'update leads set priority=?,status=?,products=?,followup=? where id=?',
    z.enum(priorities).parse(b.priority),
    z.enum(statuses).parse(b.status),
    short.parse(b.products),
    b.followup ? z.iso.date().parse(b.followup) : null,
    lead.id
  )
  if (b.note)
    run(
      'insert into notes(lead,staff,body) values(?,?,?)',
      lead.id,
      u,
      z.string().trim().min(1).max(2000).parse(b.note)
    )
  audit(e, u, 'Lead updated', lead.id)
})
write('settings', admin, (req, b, e, u) => {
  const settings = z
    .object({
      allow: z.boolean(),
      share: z.array(z.enum(fields)),
      prefix: z.string().regex(/^[A-Z0-9-]{1,16}$/),
      reentry: z.enum(['Allow', 'Block']),
      days: id.max(3650),
    })
    .parse(b)
  run(
    'insert into tag_settings(event,config) values(?,?) on conflict(event) do update set config=excluded.config',
    e,
    json(settings)
  )
  audit(e, u, 'Tag settings changed')
})
api.get('/retention', admin, (req, res) => {
  const { n } = get(
    "select count(*) n from leads where event=? and updated<datetime('now',?)",
    req.e,
    '-' + req.ev.settings.days + ' days'
  )
  res.json({ n })
})
write('purge', admin, (req, b, e, u) => {
  check(b.confirm === req.ev.name, 'Enter the event name to confirm.')
  const cut = '-' + req.ev.settings.days + ' days'
  const ids = "select id from leads where event=? and updated<datetime('now',?)"
  run('delete from notes where lead in (' + ids + ')', e, cut)
  run('delete from visits where lead in (' + ids + ')', e, cut)
  const n = run('delete from leads where id in (' + ids + ')', e, cut).changes
  audit(e, u, 'Expired leads removed', n)
  return { n }
})
api.use((req, res) => res.status(404).json({ error: 'Endpoint not found.' }))
