import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'

test('Separate portal sessions, approval, entry, lead isolation and revocation', async (t) => {
  mkdirSync('../.local', { recursive: true })
  const dir = mkdtempSync('../.local/portals-')
  const server = spawn(process.execPath, ['server/app.js', '--preview'], {
    env: { PATH: process.env.PATH, PORT: '3969', HOST: '127.0.0.1', DATA_DIR: dir },
    stdio: 'inherit',
  })
  t.after(() => server.kill())
  const url = 'http://127.0.0.1:3969'
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(url + '/health')).ok) break
    } catch {}
    await wait(150)
  }
  const db = new DatabaseSync(dir + '/eventflow.sqlite')
  t.after(() => db.close())
  const event = 'genz-agri-expo-2027',
    entry = '/access/entry/' + event,
    stalls = '/access/stalls/' + event,
    manage = '/api/v1/portals'
  async function req(path, body, cookie = '', status = 200, scope = event) {
    const res = await fetch(url + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', cookie, 'X-Event-ID': scope, origin: url },
      body: body ? JSON.stringify(body) : undefined,
    })
    const result = res.headers.get('content-type')?.includes('application/json')
      ? await res.json()
      : await res.text()
    assert.equal(res.status, status, path + ' ' + (result.error || ''))
    const sc = res.headers.get('set-cookie')
    if (sc) {
      assert.match(sc, /HttpOnly/)
      assert.match(sc, /SameSite=Strict/)
      assert.ok(sc.includes('Path=' + path.split('/').slice(0, 4).join('/')))
      result.cookie = sc.split(';')[0]
    }
    return result
  }
  const contact = {
    name: 'Stall Test',
    email: 'example@company.test',
    number: 'A-01',
    companyName: 'Exhibitor',
    phone: '0000000001',
  }
  const password = 'A sample passphrase'
  const rows = async () => (await req(manage)).accounts
  await req(stalls + '/v1/session', null, '', 401)
  await req(entry + '/request', contact, '', 403)
  await req(stalls + '/request', contact)
  await req(stalls + '/request', contact)
  assert.equal((await rows()).length, 1)
  const pending = (await rows())[0]
  assert.equal(pending.status, 'pending')
  await req(stalls + '/login', { email: contact.email, password }, '', 401)
  const pass = await req(manage, {
    action: 'approve',
    id: pending.id,
    companyName: contact.companyName,
    number: contact.number,
  })
  await req(manage, { action: 'approve', id: pending.id }, '', 409)
  const invite = await req(manage, {
    action: 'invite',
    kind: 'entry',
    name: 'Counter',
    email: contact.email,
    counter: 'North gate',
  })
  await req(entry + '/activate', { code: pass.code, password }, '', 400)
  await req(stalls + '/activate', { code: pass.code, password: 'short' }, '', 400)
  const one = (await req(stalls + '/activate', { code: pass.code, password })).cookie
  const operator = (await req(entry + '/activate', { code: invite.code, password })).cookie
  await req(entry + '/activate', { code: invite.code, password }, '', 400)
  await req(entry + '/v1/session', null, one, 401)
  await req(stalls + '/v1/session', null, operator, 401)
  await req(stalls + '/v1/state', null, one, 403, 'another-event')
  const stallState = await req(stalls + '/v1/state', null, one)
  assert.equal(stallState.stalls.length, 1)
  assert.ok(!stallState.team && !stallState.templates)
  const stall = stallState.stalls[0]
  const secondary = await req(manage, {
    ...contact,
    email: 'two@example.test',
    number: 'A-02',
    company: stall.company,
    kind: 'stalls',
    action: 'invite',
  })
  const two = (await req(stalls + '/activate', { code: secondary.code, password })).cookie
  const second = (await req(stalls + '/v1/state', null, two)).stalls
  assert.equal(second.length, 1)
  assert.equal(second[0].number, 'A-02')
  await req(stalls + '/v1/portals', null, one, 403)
  await req(stalls + '/v1/team', { role: 'staff' }, one, 403)
  await req(stalls + '/v1/ticket', { code: 'x' }, one, 403)
  await req(stalls + '/v1/scan', { stall: second[0].id, code: 'x' }, one, 403)
  await req(entry + '/v1/portals', { action: 'revoke', id: pending.id }, operator, 403)
  await req(entry + '/v1/scan', {}, operator, 403)
  await req(entry + '/v1/list?type=leads', null, operator, 403)
  await req(entry + '/v1/list?type=visitors', null, operator, 403)
  const registration = await req(
    entry + '/v1/walk-in',
    {
      category: 'Visitor',
      consent: true,
      sharing: true,
      values: {
        name: 'Test Person',
        email: 'visitor@test.test',
        mobile: '9876543210',
        whatsapp: '9876543210',
      },
    },
    operator
  )
  const visitor = await req(entry + '/v1/ticket', { code: registration.id }, operator)
  assert.equal(visitor.email, 'visitor@test.test')
  const batch = db
    .prepare(
      "insert into batches(event,template,name,qty) select event,id,'Portal Test',1 from templates where event=? limit 1"
    )
    .run(event).lastInsertRowid
  db.prepare("insert into jobs(event,batch,kind,status) values(?,?,'GENERATE','COMPLETED')").run(event, batch)
  const code = 'TF-' + '1'.repeat(32)
  db.prepare("insert into tags(event,batch,serial,token) values(?,?,'P-0001',?)").run(event, batch, code)
  await req(
    entry + '/v1/assign',
    { visitor: visitor.id, code, admit: true, sharing: true, counter: 'Forged' },
    operator
  )
  assert.equal((await req(entry + '/v1/history', null, operator)).rows[0].counter, 'North gate')
  await req(stalls + '/v1/scan', { stall: stall.id, code }, one)
  assert.equal((await req(stalls + '/v1/list?type=leads', null, one)).rows[0].email, visitor.email)
  assert.equal((await req(stalls + '/v1/list?type=leads', null, two)).n, 0)
  assert.equal((await req(stalls + '/v1/summary', null, two)).summary.leads, 0)
  assert.ok(!(await req(stalls + '/v1/list?type=leads&format=csv', null, two)).includes('Test Person'))
  assert.equal((await req('/api/v1/summary')).summary.leads, 1)
  await req(stalls + '/logout', {}, one)
  await req(stalls + '/v1/session', null, one, 401)
  const again = (await req(stalls + '/login', { email: contact.email, password })).cookie
  db.prepare('update stalls set active=0 where id=?').run(stall.id)
  await req(stalls + '/v1/summary', null, again, 401)
  db.prepare('update stalls set active=1 where id=?').run(stall.id)
  await req(manage, { action: 'reset', id: pending.id })
  await req(stalls + '/v1/summary', null, again, 401)
  await req(stalls + '/login', { email: contact.email, password }, '', 401)
  const reset = await req(manage, { action: 'reset', id: pending.id })
  db.prepare('update portal_accounts set setup_expires=0 where id=?').run(pending.id)
  await req(stalls + '/activate', { code: reset.code, password }, '', 400)
  const op = (await rows()).find((a) => a.kind === 'entry')
  await req(manage, { action: 'revoke', id: op.id })
  await req(entry + '/v1/session', null, operator, 401)
  const existing = await req(manage, {
    action: 'invite',
    kind: 'stalls',
    name: 'Existing',
    email: 'another@example.test',
    stall: stall.id,
  })
  assert.equal(existing.scope, 'A-01')
  await req(stalls + '/request', { ...contact, email: 'decline@example.test' })
  await req(manage, { action: 'decline', id: (await rows())[0].id })
  assert.ok(!(await rows()).some((a) => a.status === 'pending'))
})
