import test from 'node:test'
import { eventFlowClient } from '../../examples/connector.mjs'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs'
import { paperDefaults, initial, validateTag, layout } from '../shared.js'
import { unzipSync } from 'fflate'
import { writeFileSync } from 'node:fs'
const wait = (ms) => new Promise((done) => setTimeout(done, ms))
const event = 'genz-agri-expo-2027',
  port = 3926,
  origin = 'http://127.0.0.1:' + port
const secret = randomBytes(32).toString('hex'),
  key = randomBytes(32).toString('hex')
test('Sheet calculations and QR bounds', () => {
  const l = layout(initial, paperDefaults, 30000)
  assert.deepEqual([l.W, l.H, l.count, l.cols, l.rows, l.pages, l.last], [420, 297, 26, 2, 13, 1154, 22])
  assert.equal(validateTag(initial), undefined)
  assert.ok(validateTag({ ...initial, x: 199 }))
  assert.ok(validateTag({ ...initial, size: 10 }))
})
test('EventFlow integration, permissions, exports and retries', async (t) => {
  mkdirSync('../.local', { recursive: true })
  const dir = mkdtempSync('../.local/suite-')
  const proc = spawn(process.execPath, ['server/app.js'], {
    env: {
      PATH: process.env.PATH,
      AUTH_PROXY_SECRET: secret,
      PUBLIC_ORIGIN: 'https://example.test',
      EVENTFLOW_OWNER_EMAIL: 'owner@example.test',
      CONNECTOR_KEY: key,
      CONNECTOR_EVENT: event,
      DATA_DIR: dir,
      PORT: port,
      HOST: '127.0.0.1',
    },
    stdio: 'inherit',
  })
  t.after(() => proc.kill())
  for (let i = 0; i < 100; i++) {
    try {
      await fetch(origin + '/api/session')
      break
    } catch {
      await wait(150)
    }
  }
  const db = new DatabaseSync(dir + '/eventflow.sqlite')
  t.after(() => db.close())
  const direct = (q, ...args) => db.prepare(q).get(...args)
  async function req(path, b, user = 'owner', status = 200, e = event, rid) {
    const headers = { 'x-event-id': e, 'content-type': 'application/json' }
    if (user === 'api') headers.authorization = 'Bearer ' + key
    else if (user)
      Object.assign(headers, {
        'oai-authenticated-user-id': user,
        'oai-authenticated-user-email': user + '@example.test',
        'x-eventflow-proxy': secret,
      })
    if (rid) headers['idempotency-key'] = rid
    const r = await fetch(origin + (path.startsWith('/') ? path : '/api/v1/' + path), {
      method: b ? 'POST' : 'GET',
      headers,
      body: b ? JSON.stringify(b) : undefined,
    })
    const x = r.headers.get('content-type')?.includes('application/json')
      ? await r.json()
      : Buffer.from(await r.arrayBuffer())
    assert.equal(r.status, status, path + ' ' + JSON.stringify(x).slice(0, 180))
    return x
  }
  const body = (i) => ({
    values: {
      name: 'Test visitor ' + i,
      mobile: '987654320' + i,
      whatsapp: '987654320' + i,
      email: 'visitor' + i + '@example.test',
      organization: '=1+1',
      category: 'Business visitor',
      city: 'Erode',
    },
    consent: true,
  })
  const enroll = async (i) => (await req('/api/public/' + event + '/register', body(i), null, 201)).pass
  const service = eventFlowClient({ origin, event, key })
  assert.equal((await service.form()).id, event)
  const pass = await enroll(1),
    url = 'https://example.test/pass/' + pass.token
  assert.equal((await req('/api/pass/' + pass.token, null, null)).pass.id, pass.id)
  assert.equal((await service.ticket(url)).id, pass.id)
  assert.equal((await service.ticket('9876543201')).id, pass.id)
  await req('ticket', { code: 'incorrect' }, 'owner', 404)
  await req('state', null, null, 401)
  await req('state', null, 'unknown', 403)
  await req('list?type=tags', null, 'api', 403)
  await req('validate', { code: 'TF-invalid' }, 'owner', 404)
  for (const [name, role] of [
    ['desk', 'desk'],
    ['manager', 'event_admin'],
  ]) {
    db.prepare('insert into eventflow_staff(id,user_id,name,role,events,created_at) values(?,?,?,?,?,?)').run(
      name,
      name,
      name,
      role,
      JSON.stringify([event]),
      new Date().toISOString()
    )
  }
  await req('list?type=visitors&format=csv', null, 'desk', 403)
  const ticketProfile = await req('ticket', { code: pass.token }, 'desk')
  assert.equal(ticketProfile.email, body(1).values.email)
  assert.equal(ticketProfile.mobile, '+91' + body(1).values.mobile)
  assert.equal(ticketProfile.details.city, 'Erode')
  assert.equal(ticketProfile.details.category, 'Business visitor')
  assert.equal(ticketProfile.category, 'Visitor')
  assert.equal(ticketProfile.fromWristband, false)
  assert.ok(!('token' in ticketProfile))
  await req('list?type=visitors', null, 'manager')
  const walk = await req('walk-in', body(2), 'desk', 200, event, 'walk')
  assert.equal((await req('walk-in', body(2), 'desk', 200, event, 'walk')).id, walk.id)
  await req('walk-in', body(2), 'desk', 409)
  const other = (
    await req(
      '/api/events',
      { slug: 'second-event', name: 'Second event', status: 'published' },
      'owner',
      201
    )
  ).event.id
  await req('state', null, 'desk', 403, other)
  await req('ticket', { code: url }, 'owner', 404, other)
  const create = { name: 'Test', qty: 50, prefix: 'TEST', start: 1, template: 1, paper: paperDefaults }
  const gen = await req('batches', create, 'manager', 200, event, 'generate')
  assert.equal((await req('batches', create, 'manager', 200, event, 'generate')).id, gen.id)
  await req('batches', { ...create, name: 'Duplicate' }, 'owner', 409)
  await req('cancel', { id: gen.job })
  await req('retry', { id: gen.job })
  async function complete(job) {
    for (let i = 0; i < 120; i++) {
      const j = direct('select * from jobs where id=?', job)
      if (j.status === 'COMPLETED') return j
      if (j.status === 'FAILED') throw Error(j.error)
      await wait(150)
    }
    throw Error('Timeout')
  }
  await complete(gen.job)
  const tag = (n) => direct('select * from tags where id=?', n)
  assert.equal(direct('select count(distinct token) n from tags').n, 50)
  const code = tag(1).token
  await req('ticket', { code }, 'desk', 409)
  await req('validate', { code }, 'owner', 404, other)
  const assign = { visitor: pass.id, code, admit: true, sharing: true }
  const outcomes = await Promise.allSettled([
    req('assign', assign, 'desk'),
    req('assign', { ...assign, visitor: walk.id }, 'desk'),
  ])
  assert.equal(outcomes.filter((x) => x.status === 'fulfilled').length, 1)
  const winner = tag(1).visitor,
    loser = winner === pass.id ? walk.id : pass.id
  const linked = await req('ticket', { code }, 'desk')
  const registration = await req('ticket', { code: winner }, 'desk')
  assert.equal(linked.fromWristband, true)
  assert.deepEqual({ ...linked, fromWristband: false }, registration)
  assert.equal(direct('select count(*) n from admissions').n, 1)
  await req('ticket', { code }, 'owner', 404, other)
  await req('ticket', { code: tag(1).serial }, 'desk', 404)
  assert.equal((await req('/api/events/' + event + '/check-in', { visitorId: winner })).status, 'duplicate')
  await req('assign', { ...assign, visitor: loser }, 'owner', 409)
  await req('assign', { ...assign, visitor: winner, code: tag(2).token }, 'owner', 409)
  await req('assign', { visitor: loser, code: tag(2).serial, admit: true, sharing: false }, 'api')
  for (let i = 1; i <= 2; i++) {
    await req('companies', { name: 'Company ' + i })
    await req('stalls', { number: 'A' + i, company: i })
    await req('team', {
      company: i,
      role: 'exhibitor',
      name: 'Exhibitor ' + i,
      email: 'ex' + i + '@example.test',
    })
  }
  await req(
    'team',
    { company: 1, role: 'staff', stall: 1, name: 'Staff', email: 'staff@example.test' },
    'ex1'
  )
  await req('scan', { stall: 1, code: tag(2).token }, 'staff', 403)
  await req('ticket', { code }, 'staff', 403)
  await req('ticket', { code }, 'ex1', 403)
  await req('scan', { stall: 2, code }, 'staff', 403)
  await req('scan', { stall: 1, code: tag(1).serial }, 'staff', 404)
  const scan = () => req('scan', { stall: 1, code }, 'staff', 200, event, 'scan')
  assert.equal((await scan()).visits, 1)
  assert.equal((await scan()).visits, 1)
  assert.equal((await req('scan', { stall: 1, code }, 'staff')).visits, 2)
  assert.equal((await req('list?type=leads', null, 'ex2')).n, 0)
  await req('scan', { stall: 2, code }, 'ex2')
  assert.equal((await req('list?type=leads', null, 'ex1')).n, 1)
  const lead = (await req('list?type=leads', null, 'staff')).rows[0]
  assert.equal(lead.email, linked.email)
  assert.equal(lead.mobile, linked.mobile)
  assert.equal(lead.city, linked.details.city)
  assert.ok(!('details' in lead || 'whatsapp' in lead))
  await req('leads', { id: 1, status: 'NEW', priority: 'HOT', note: 'test' }, 'ex2', 403)
  await req('leads', { id: 1, status: 'NEW', priority: 'HOT', note: 'test' }, 'staff')
  await req('list?type=leads&format=csv', null, 'staff', 403)
  const csv = await req('list?type=leads&format=csv', null, 'ex1')
  assert.ok(csv.toString().includes("'=1+1") && !csv.toString().includes('Company 2'))
  const xlsx = await req('list?type=leads&format=xlsx', null, 'ex1')
  writeFileSync(dir + '/leads.xlsx', xlsx)
  const sheet = Buffer.from(unzipSync(xlsx)['xl/worksheets/sheet1.xml']).toString()
  assert.equal((sheet.match(/<row /g) || []).length, 2)
  assert.ok(sheet.includes('=1+1') && !sheet.includes('<f>'))
  assert.equal((await req('summary', null, 'ex1')).summary.hot, 1)
  await req('retire', { serial: tag(1).serial, code: tag(3).serial, reason: 'Damaged', status: 'REPLACED' })
  await req('scan', { stall: 1, code }, 'ex1', 409)
  await req('ticket', { code }, 'desk', 409)
  assert.equal(tag(3).visitor, winner)
  await req('retire', { serial: tag(3).serial, reason: 'Lost', status: 'LOST' })
  await req('scan', { stall: 1, code: tag(3).token }, 'staff', 409)
  db.prepare("update registrations set status='cancelled' where id=?").run(loser)
  await req('ticket', { code: loser }, 'desk', 409)
  const v3 = await enroll(3)
  await complete(
    (await req('batches', { ...create, name: 'Preassigned', qty: 1, start: 51, selection: [v3.id] })).job
  )
  assert.equal(tag(51).visitor, v3.id)
  const pdf = await complete((await req('print', { id: 1 })).job)
  assert.ok((await req('download/' + pdf.id)).toString('ascii', 0, 4) === '%PDF')
  const zip = await complete((await req('print', { id: 1, part: 25, confirm: true })).job)
  assert.equal((await req('download/' + zip.id)).toString('ascii', 0, 2), 'PK')
  assert.equal(tag(1).token, code)
  await req('download/' + pdf.id, null, 'ex1', 403)
  assert.equal((await req('list?type=tags')).n, 51)
  assert.equal((await req('list?type=history', null, 'desk')).n, 1)
  assert.equal((await service.history()).n, 1)
})
