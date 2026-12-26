import { workerData } from 'node:worker_threads'
import { createWriteStream, renameSync, rmSync } from 'node:fs'
import { finished } from 'node:stream/promises'
import yazl from 'yazl'
import { get, all, run, tx, db, token, markAssigned, dir, audit } from './db.js'
import { pdf } from './print.js'
const id = workerData,
  j = get('select * from jobs where id=?', id)
const b = get(
  'select b.*,t.art,t.category,t.config as tag from batches b join templates t on t.id=b.template where b.id=?',
  j.batch
)
const qty = b.qty,
  tag = JSON.parse(b.tag),
  paper = JSON.parse(b.config),
  selection = JSON.parse(b.selection)
function progress(done) {
  if (
    !run("update jobs set done=?,updated=CURRENT_TIMESTAMP where id=? and status='PROCESSING'", done, id)
      .changes
  )
    throw Error('Cancelled')
}
function generate() {
  const stmt = db.prepare('insert into tags(event,batch,serial,token) values(?,?,?,?)')
  let i = get('select count(*) n from tags where batch=?', b.id).n
  while (i < qty)
    tx(() => {
      const stop = Math.min(i + 500, qty)
      for (; i < stop; i++)
        stmt.run(b.event, b.id, b.prefix + '-' + String(b.start + i).padStart(6, '0'), token())
      progress(i)
    })
  tx(() => {
    if (selection.length) {
      const rows = all('select id,status from tags where batch=? order by id', b.id)
      for (let i = 0; i < rows.length; i++) {
        const v = get('select * from visitors where event=? and id=?', b.event, selection[i])
        markAssigned(b.event, b.creator, { ...rows[i], category: b.category }, v)
      }
    }
    progress(qty)
    run("update jobs set status='COMPLETED' where id=?", id)
    audit(b.event, b.creator, 'Tags generated', b.name + ' · ' + qty)
  })
}
async function print() {
  const base = dir + '/' + id
  const part = j.part || qty,
    n = Math.ceil(qty / part)
  let zip, done
  if (j.part) {
    const out = createWriteStream(base + '.tmp')
    done = finished(out)
    done.catch(() => {})
    zip = new yazl.ZipFile()
    zip.on('error', (err) => out.destroy(err))
    zip.outputStream.pipe(out)
  }
  let cursor = 0
  const stmt = db.prepare(
    'select t.id,t.token,t.serial,v.name,v.company from tags t left join visitors v on t.visitor=v.id where t.batch=? and t.id>? order by t.id limit ?'
  )
  for (let i = 0; i < n; i++) {
    const dest = base + '-' + i + '.tmp'
    await pdf(
      dest,
      tag,
      b.art,
      paper,
      Math.min(part, qty - i * part),
      (_, limit) => {
        const rows = stmt.all(b.id, cursor, limit)
        cursor = rows.at(-1).id
        return rows.map((v) => ({ ...v, category: b.category }))
      },
      (d) => progress(i * part + d)
    )
    if (zip)
      zip.addFile(dest, 'batch-' + b.id + '-part-' + String(i + 1).padStart(3, '0') + '.pdf', {
        compress: false,
      })
  }
  if (zip) {
    zip.end()
    await done
  }
  let path = id + (zip ? '.zip' : '.pdf')
  renameSync(zip ? base + '.tmp' : base + '-0.tmp', dir + '/' + path)
  tx(() => {
    progress(qty)
    run("update jobs set status='COMPLETED',path=? where id=?", path, id)
  })
}
try {
  if (j.kind === 'GENERATE') generate()
  else await print()
} catch (err) {
  console.error('Job', id, err.message)
  run(
    "update jobs set status='FAILED',error=?,updated=CURRENT_TIMESTAMP where id=? and status='PROCESSING'",
    err.message.slice(0, 200),
    id
  )
} finally {
  if (j.kind === 'PRINT') {
    for (let i = 0; i < Math.ceil(qty / (j.part || qty)); i++)
      rmSync(dir + '/' + id + '-' + i + '.tmp', { force: true })
    rmSync(dir + '/' + id + '.tmp', { force: true })
  }
  db.close()
}
