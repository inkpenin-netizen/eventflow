import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'

test('hosted preview accepts its HTTPS origin behind a rewritten host and blocks other sites', async (t) => {
  mkdirSync('../.local', { recursive: true })
  const dir = mkdtempSync('../.local/origin-')
  const host = 'workspace--3977--preview.example.test'
  const base = 'http://127.0.0.1:3977'
  const server = spawn(process.execPath, ['server/app.js', '--preview'], {
    env: { PATH: process.env.PATH, DATA_DIR: dir, HOST: '127.0.0.1', PORT: 3977, CODEX_PREVIEW_HOST: host },
    stdio: 'inherit',
  })
  t.after(() => server.kill())
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(base + '/health')).ok) break
    } catch {}
    await wait(200)
  }
  const event = 'genz-agri-expo-2027'
  const post = (origin, path, body, site = 'same-origin') =>
    fetch(base + '/api/' + path, {
      method: 'POST',
      headers: {
        Origin: origin,
        'X-Event-ID': event,
        'Content-Type': 'application/json',
        'Sec-Fetch-Site': site,
        'X-Forwarded-Host': 'ignored.example.test',
      },
      body: JSON.stringify(body),
    })
  const external = 'https://' + host
  const registration = await post(external, 'public/' + event + '/register', {
    values: {
      name: 'Preview Test',
      mobile: '+12025550188',
      whatsapp: '+12025550188',
      email: 'preview@example.invalid',
    },
    consent: true,
  })
  assert.equal(registration.status, 201)
  const { pass } = await registration.json()
  const lookup = (origin, site) => post(origin, 'v1/ticket', { code: pass.token }, site)
  assert.equal((await (await lookup(external)).json()).id, pass.id)
  assert.equal((await lookup(base)).status, 200)
  assert.equal((await lookup('https://ignored.example.test')).status, 403)
  assert.equal((await lookup('https://' + host + '.invalid')).status, 403)
  assert.equal((await lookup('null')).status, 403)
  assert.equal((await lookup(external, 'cross-site')).status, 403)
})
