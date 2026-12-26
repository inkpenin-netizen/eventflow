import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { paperDefaults } from '../shared.js'
mkdirSync('../.local', { recursive: true })
const dir = mkdtempSync('../.local/bench-'),
  url = 'http://127.0.0.1:3953/api/v1/'
const host = spawn(process.execPath, ['server/app.js', '--preview'], {
  env: { PATH: process.env.PATH, PORT: 3953, DATA_DIR: dir, HOST: '127.0.0.1' },
  stdio: 'inherit',
})
async function call(p, b) {
  const res = await fetch(url + p, {
    method: b ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', 'X-Event-Id': 'genz-agri-expo-2027' },
    body: JSON.stringify(b),
  })
  const data = await res.json()
  if (!res.ok) throw Error(JSON.stringify(data))
  return data
}
const pause = (ms) => new Promise((r) => setTimeout(r, ms))
try {
  for (let n = 0; n < 120; n++) {
    try {
      await call('session')
      break
    } catch {
      await pause(120)
    }
  }
  await call('batches', {
    qty: 100,
    prefix: 'CAP',
    template: 1,
    start: 1,
    name: 'Queue',
    paper: paperDefaults,
  })
  const users = []
  for (let i = 0; i < 100; i++) {
    const mobile = String(9876543100 + i)
    users.push(
      (
        await call('walk-in', {
          values: { name: 'Temporary ' + i, mobile, whatsapp: mobile, email: i + '@example.test' },
          consent: true,
          sharing: true,
        })
      ).id
    )
  }
  while ((await call('state')).jobs[0].status !== 'COMPLETED') await pause(100)
  const begin = performance.now()
  const latencies = await Promise.all(
    users.map(async (visitor, i) => {
      const code = 'CAP-' + String(i + 1).padStart(6, '0')
      const start = performance.now()
      await call('assign', { visitor, code, counter: 'Test ' + i, admit: true })
      return performance.now() - start
    })
  )
  latencies.sort((a, b) => a - b)
  console.log({
    totalMs: Math.round(performance.now() - begin),
    medianMs: Math.round(latencies[49]),
    p95Ms: Math.round(latencies[94]),
  })
  const { summary } = await call('summary')
  assert.equal(summary.admitted, 100)
  assert.equal(summary.assigned, 100)
  console.log(summary)
} finally {
  host.kill()
}
