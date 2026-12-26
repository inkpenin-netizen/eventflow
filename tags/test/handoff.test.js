import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, copyFileSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { spawn, spawnSync, execFile } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'
import { promisify } from 'node:util'
import { randomBytes } from 'node:crypto'
import { resolve } from 'node:path'
import { createDatabase } from '../../scripts/sqlite.mjs'
import { seedDatabase } from '../../src/schema.js'
import { eventFromRow, register } from '../../src/api.js'
import { eventFlowClient } from '../../examples/connector.mjs'

test('Upgrade original EventFlow snapshot, retain pass and check server connector', async (t) => {
  mkdirSync('../.local', { recursive: true })
  const dir = resolve(mkdtempSync('../.local/handoff-'))
  for (const file of ['0001_initial.sql', '0002_staff.sql', '0003_notifications.sql'])
    copyFileSync('../drizzle/' + file, dir + '/' + file)
  const source = dir + '/snapshot.sqlite',
    stage = dir + '/new-instance'
  const DB = await createDatabase(source, dir)
  await seedDatabase(DB)
  const row = DB.prepare('select * from events').first()
  const response = await register(
    new Request('https://example.test'),
    DB,
    {
      values: {
        name: 'Demo Visitor',
        email: 'demo@example.test',
        mobile: '9876543210',
        whatsapp: '9876543210',
      },
      consent: true,
    },
    eventFromRow(row),
    { row, env: { DB }, ctx: { waitUntil() {} } }
  )
  const { pass } = await response.json()
  DB.prepare(
    "insert into attendance(event_id,visitor_id,attendance_day,event_day,attempt_id,checked_at,actor_id,desk) values(?,?,'2026-12-31','2026-12-31','test1','2026-12-31','op','Gate 1')"
  )
    .bind(row.id, pass.id)
    .run()
  DB.close()
  const original = readFileSync(source)
  const copy = (from, to) =>
    spawnSync(process.execPath, ['../scripts/stage-existing.mjs', from, to], { encoding: 'utf8' })
  const result = copy(source, stage)
  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(readFileSync(source), original)
  assert.notEqual(copy(source, stage).status, 0)
  const migrated = new DatabaseSync(stage + '/eventflow.sqlite', { readOnly: true })
  assert.equal(migrated.prepare('select count(*) n from attendance').get().n, 1)
  assert.equal(migrated.prepare('select count(*) n from portal_accounts').get().n, 0)
  assert.equal(migrated.prepare('select ticket from visitors where id=?').get(pass.id).ticket, pass.token)
  migrated.close()
  assert.notEqual(copy(stage + '/eventflow.sqlite', dir + '/unsupported').status, 0)
  const origin = 'http://127.0.0.1:3937',
    key = randomBytes(32).toString('hex'),
    event = row.id
  const proc = spawn(process.execPath, ['server/app.js'], {
    env: {
      PATH: process.env.PATH,
      DATA_DIR: stage,
      HOST: '127.0.0.1',
      PORT: '3937',
      EVENTFLOW_OWNER_EMAIL: 'owner@example.test',
      PUBLIC_ORIGIN: 'https://example.test',
      AUTH_PROXY_SECRET: randomBytes(32).toString('hex'),
      CONNECTOR_KEY: key,
      CONNECTOR_EVENT: event,
    },
    stdio: 'inherit',
  })
  t.after(() => proc.kill())
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(origin + '/health')).ok) break
    } catch {}
    await wait(120)
  }
  const { stdout } = await promisify(execFile)(process.execPath, ['../examples/check-connection.mjs'], {
    env: { PUBLIC_ORIGIN: origin, CONNECTOR_KEY: key, CONNECTOR_EVENT: event },
  })
  assert.match(stdout, /Connector verified/)
  assert.ok(!stdout.includes(key) && !stdout.includes(pass.token))
  const api = eventFlowClient({ origin, event, key })
  const v = await api.ticket('https://old.example.test/pass/' + pass.token)
  assert.equal(v.id, pass.id)
  assert.equal(v.name, 'Demo Visitor')
  assert.equal(v.consent, 0)
})
