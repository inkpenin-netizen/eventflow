// Isolated local preview. Each run uses a new database and fresh QR tokens.
import { mkdirSync, mkdtempSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as wait } from 'node:timers/promises'
import { spawn } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import QRCode from 'qrcode'
import { paperDefaults } from '../shared.js'
const cwd = fileURLToPath(new URL('../', import.meta.url))
const root = resolve(cwd, '../.local')
mkdirSync(root, { recursive: true, mode: 0o700 })
const dir = mkdtempSync(join(root, 'demo-'))
const origin = 'http://127.0.0.1:3100',
  slug = 'genz-agri-expo-2027'
const env = { HOST: '127.0.0.1', PORT: '3100', DATA_DIR: dir }
for (const key of ['PATH', 'SystemRoot', 'TEMP', 'TMP', 'HOME', 'USERPROFILE', 'LANG'])
  if (process.env[key]) env[key] = process.env[key]
const child = spawn(process.execPath, ['server/app.js', '--preview'], {
  cwd,
  env,
  stdio: ['ignore', 'pipe', 'inherit'],
})
const stop = () => {
  if (child.exitCode === null && !child.killed) child.kill()
}
process.on('SIGTERM', stop)
process.on('SIGINT', stop)
process.on('exit', stop)
async function post(path, body) {
  const r = await fetch(origin + '/api/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: origin, 'X-Event-ID': slug },
    body: JSON.stringify(body),
    redirect: 'error',
  })
  if (!r.ok) throw Error('Local demo setup failed at ' + path + ' (HTTP ' + r.status + ').')
  return r.json()
}
try {
  await new Promise((accept, reject) => {
    child.once('error', reject)
    child.once('exit', () => reject(Error('Demo could not start. Check port 3100.')))
    child.stdout.on('data', (chunk) => {
      if (chunk.toString().includes('EventFlow ready (private preview)')) accept()
    })
  })
  const { pass } = await post('public/' + slug + '/register', {
    values: {
      name: 'Ananya Kumar',
      mobile: '+910000000042',
      whatsapp: '+910000000042',
      email: 'ananya.kumar@example.com',
      organization: 'Kaveri Demo Farms',
      category: 'Business visitor',
      city: 'Erode',
    },
    consent: true,
  })
  const batch = await post('v1/batches', {
    name: 'Local demo',
    qty: 1,
    prefix: 'DEMO',
    start: 1,
    template: 1,
    paper: paperDefaults,
  })
  const db = new DatabaseSync(join(dir, 'eventflow.sqlite'), { readOnly: true })
  try {
    const find = db.prepare(
      "select token from tags where batch=? and exists(select 1 from jobs where id=? and status='COMPLETED')"
    )
    let band
    for (let i = 0; i < 120 && !band; i++) {
      await wait(150)
      band = find.get(batch.id, batch.job)
    }
    if (!band) throw Error('Demo tag generation timed out.')
    await QRCode.toFile(join(dir, '01-visitor.png'), pass.token, { width: 480, margin: 4 })
    await QRCode.toFile(join(dir, '02-wristband.png'), band.token, { width: 480, margin: 4 })
  } finally {
    db.close()
  }
  console.log('Local demo only. Use synthetic details. Press Ctrl+C to stop.')
  console.log('Open', origin + '/#access')
  console.log('QR images saved to', dir)
  console.log('At Entry counters, use QR image for 01-visitor.png, then 02-wristband.png.')
  console.log(
    'For a stall test, create a stall login, opt in to sharing on assignment and scan 02-wristband.png at that stall.'
  )
} catch (e) {
  console.error(e.message)
  stop()
  process.exitCode = 1
}
