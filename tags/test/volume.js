import { DatabaseSync } from 'node:sqlite'
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, statSync } from 'node:fs'
import { paperDefaults } from '../shared.js'
import assert from 'node:assert/strict'
mkdirSync(process.env.TEST_ROOT || '../.local', {recursive:true})
const dir = mkdtempSync((process.env.TEST_ROOT || '../.local') + '/volume-')
const child = spawn(process.execPath, ['server/app.js', '--preview'], {
  env: { ...process.env, DATA_DIR: dir, PORT: '3985', HOST: '127.0.0.1' },
  stdio: 'inherit',
})
const wait = (n) => new Promise((r) => setTimeout(r, n))
async function api(path, b) {
  const res = await fetch('http://127.0.0.1:3985/api/v1/' + path, {
    method: b ? 'POST' : 'GET',
    body: JSON.stringify(b),
    headers: { 'Content-Type': 'application/json', 'X-Event-ID': 'genz-agri-expo-2027' },
  })
  const data = await res.json()
  if (!res.ok) throw Error(data.error)
  return data
}
try {
  for (let tries = 0; tries < 60; tries++) {
    try {
      await api('session')
      break
    } catch {
      await wait(250)
    }
  }
  console.log(dir)
  const db = new DatabaseSync(dir + '/eventflow.sqlite')
  const track = async (job) => {
    let j
    do {
      await wait(250)
      j = db.prepare('select * from jobs where id=?').get(job)
    } while (['QUEUED', 'PROCESSING'].includes(j.status))
    assert.equal(j.status, 'COMPLETED', j.error)
    return j
  }
  let start = Date.now()
  const { id, job } = await api('batches', {
    name: 'Volume test',
    template: 1,
    qty: 30000,
    prefix: 'AGR27-VIS',
    start: 1,
    paper: paperDefaults,
  })
  await track(job)
  const result = db
    .prepare(
      'select count(*) n,count(distinct token) tokens,count(distinct serial) serials,count(distinct event) events from tags'
    )
    .get()
  console.log('Generation ms', Date.now() - start, result)
  assert.deepEqual(Object.values(result), [30000, 30000, 30000, 1])
  start = Date.now()
  const file = await track((await api('print', { id })).job)
  console.log('PDF ms', Date.now() - start, statSync(dir + '/' + file.path).size)
  db.close()
} finally {
  child.kill()
}
