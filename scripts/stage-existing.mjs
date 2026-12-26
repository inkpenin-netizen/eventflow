// Convert a consistent SQLite snapshot of the original EventFlow tables into a
// separate, newly created staging directory. Never run SQL from the source file.
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, renameSync, statSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createDatabase } from './sqlite.mjs'

const tables = [
  'app_flags',
  'events',
  'registrations',
  'attendance',
  'scan_logs',
  'audit_logs',
  'request_quota',
  'eventflow_staff',
  'notification_logs',
]
const metadata = ['_local_migrations', '__drizzle_migrations', 'd1_migrations', '_cf_KV', '_cf_METADATA']
const migrations = fileURLToPath(new URL('../drizzle/', import.meta.url))
const check = (ok, reason) => {
  if (!ok) throw new Error(reason)
}
const columns = (db, name) =>
  db
    .prepare('PRAGMA table_xinfo(' + name + ')')
    .all()
    .map((r) => r.name)
function verify(db) {
  check(db.prepare('pragma quick_check').get().quick_check === 'ok', 'SQLite consistency check failed.')
  check(!db.prepare('pragma foreign_key_check').get(), 'Broken foreign keys. Check the snapshot.')
}
async function stage() {
  const [snapshot, dir, ...rest] = process.argv.slice(2)
  check(
    snapshot && dir && rest.length === 0,
    'Run node scripts/stage-existing.mjs INPUT.sqlite NEW_DIRECTORY'
  )
  check(statSync(snapshot).isFile(), 'Expected a local SQLite snapshot.')
  const source = new DatabaseSync(resolve(snapshot), { readOnly: true })
  let dest
  try {
    source.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; BEGIN')
    const list = source
      .prepare("select name from sqlite_schema where type='table' and name not like 'sqlite_%'")
      .all()
      .map((t) => t.name)
    const missing = tables.filter((name) => !list.includes(name))
    const extra = list.filter((name) => !tables.includes(name) && !metadata.includes(name))
    check(
      !extra.length,
      'Additional tables detected. Stop and review this schema. This importer is for the original portal only.'
    )
    check(!missing.length, 'Original tables missing: ' + missing.join(', '))
    check(
      !source.prepare("select 1 from sqlite_schema where type in ('trigger','view')").get(),
      'Custom views or triggers need review.'
    )
    verify(source)
    check(source.prepare('select 1 from events').get(), 'No event records found. Check the export.')
    check(
      source.prepare("select 1 from app_flags where key='seed_first_expo'").get(),
      'The original EventFlow seed marker is missing. Review the export.'
    )
    check(
      !source
        .prepare(
          "select 1 from registrations where length(token)!=43 or token glob '*[^a-zA-Z0-9_-]*' or not json_valid(form_values)"
        )
        .get(),
      'Check original pass token format and form JSON.'
    )
    const folder = resolve(dir)
    // Exclusive directory creation prevents accidentally targeting an existing system.
    mkdirSync(folder, { mode: 0o700 })
    const out = join(folder, 'IMPORT-INCOMPLETE.sqlite')
    const schema = await createDatabase(out, migrations)
    schema.close()
    dest = new DatabaseSync(out)
    dest.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=DELETE; BEGIN IMMEDIATE')
    const report = []
    for (const name of tables) {
      const names = columns(dest, name)
      const src = columns(source, name)
      check(names.length === src.length && names.every((c) => src.includes(c)), 'Column mismatch in ' + name)
      const fields = names.map((c) => '"' + c + '"').join(',')
      const put = dest.prepare(
        'insert into ' + name + '(' + fields + ') values (' + names.map(() => '?').join(',') + ')'
      )
      const rows = source.prepare('select ' + fields + ' from ' + name)
      rows.setReturnArrays(true)
      rows.setReadBigInts(true)
      let count = 0
      for (const row of rows.iterate()) {
        put.run(...row)
        count++
      }
      check(count === dest.prepare('select count(*) n from ' + name).get().n, 'Count mismatch in ' + name)
      report.push([name, count])
    }
    const match = dest.prepare(
      'select 1 from registrations where id=? and token=? and event_id=? and status=?'
    )
    for (const row of source.prepare('select id,token,event_id,status from registrations').iterate()) {
      check(match.get(row.id, row.token, row.event_id, row.status), 'The ticket mapping changed. Stop.')
    }
    verify(dest)
    dest.exec('COMMIT')
    dest.close()
    dest = null
    renameSync(out, join(folder, 'eventflow.sqlite'))
    console.log('Staging copy ready. Original records and pass mappings verified.')
    for (const [name, n] of report) console.log(name, n)
    console.log(
      'Review staff identities before use. Set DATA_DIR to the new absolute directory. Never use preview mode on real data.'
    )
  } finally {
    dest?.close()
    source.close()
  }
}
try {
  await stage()
} catch (err) {
  if (err.code === 'EEXIST') console.error('Destination already exists. Select a new directory.')
  else if (err.code === 'ERR_SQLITE_ERROR')
    console.error('SQLite import failed. Check the snapshot format, constraints and permissions.')
  else console.error(err.message)
  console.error('Do not start a server against an incomplete destination.')
  process.exitCode = 1
}
