import express from 'express'
import helmet from 'helmet'
import { rateLimit } from 'express-rate-limit'
import { Readable } from 'node:stream'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { Worker } from 'node:worker_threads'
import { timingSafeEqual } from 'node:crypto'
import { createDatabase } from '../../scripts/sqlite.mjs'
import { createWorker } from '../../src/worker.js'
import { getActor } from '../../src/auth.js'
import { seedDatabase } from '../../src/schema.js'
import { init, dir, db, dbFile, useDynamo, digest, check, run, all, get, event, tx } from './db.js'
import { hydrateFromDynamoDB, startDynamoSyncLoop } from './dynamodb-sync.js'
import api from './routes.js'
import { portalRoutes } from './portals.js'
const preview = process.argv.includes('--preview')
// The Cloud preview terminates HTTPS before forwarding to the internal listener.
// Trust only the one external hostname supplied at launch, never a forwarded header.
const previewHost = preview && process.env.CODEX_PREVIEW_HOST
const previewOrigin = previewHost ? new URL('https://' + previewHost).origin : null
if (
  !preview &&
  (!process.env.EVENTFLOW_OWNER_EMAIL ||
    !(process.env.AUTH_PROXY_SECRET?.length >= 32) ||
    !process.env.PUBLIC_ORIGIN?.startsWith('https://'))
)
  throw Error('Configure EVENTFLOW_OWNER_EMAIL, PUBLIC_ORIGIN and AUTH_PROXY_SECRET. See deployment guide.')
const app = express()
const DB = await createDatabase(dbFile, '../drizzle')
let ddbSync = null
if (useDynamo) {
  const synced = await hydrateFromDynamoDB(db)
  console.log(
    `EventFlow DynamoDB synced (${synced.events} events, ${synced.registrations} registrations, ${synced.totalRows} rows)`
  )
  ddbSync = startDynamoSyncLoop(db)
}
const env = {
  ...process.env,
  DB,
  EVENTFLOW_OWNER_EMAIL: preview
    ? process.env.EVENTFLOW_OWNER_EMAIL || 'organizer@eventflow.test'
    : process.env.EVENTFLOW_OWNER_EMAIL,
}
await seedDatabase(DB)
init()
if (ddbSync) await ddbSync.flush()
const ctx = { waitUntil: (p) => p.catch(() => console.warn('Background delivery failed')) }
const valid = (a, b) =>
  b?.length >= 32 && typeof a === 'string' && timingSafeEqual(Buffer.from(digest(a)), Buffer.from(digest(b)))
app.disable('x-powered-by')
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        'worker-src': ["'self'", 'blob:'],
        'img-src': ["'self'", 'blob:', 'data:', 'https:'],
        'upgrade-insecure-requests': null,
      },
    },
    crossOriginOpenerPolicy: false,
    strictTransportSecurity: !preview,
  })
)
app.use((req, res, next) => {
  if (ddbSync && !['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    res.on('finish', () => {
      ddbSync.flush().catch((err) => console.error('DynamoDB write-through flush failed:', err?.message || err))
    })
  }
  res.set('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()')
  if (
    req.path.startsWith('/api/') &&
    !req.path.startsWith('/api/v1/') &&
    !['HEAD', 'GET'].includes(req.method) &&
    !req.is('application/json') &&
    req.headers['content-length'] !== '0'
  )
    return res.status(415).json({ error: 'JSON required.' })
  let origin = env.PUBLIC_ORIGIN
  if (preview) {
    const localOrigin = 'http://' + req.headers.host
    const loopback = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(req.headers.host)
    origin =
      previewOrigin ||
      (req.headers.origin?.startsWith('https:') ? 'https://' + req.headers.host : localOrigin)
    if (loopback && req.headers.origin === localOrigin) origin = localOrigin
  }
  if (
    !['GET', 'HEAD'].includes(req.method) &&
    ((req.headers.origin && req.headers.origin !== origin) || req.headers['sec-fetch-site'] === 'cross-site')
  )
    return res.status(403).json({ error: 'Use the EventFlow origin.' })
  const headers = new Headers(req.headers)
  for (const k of [...headers.keys()])
    if (k.startsWith('oai-authenticated-user-') || k === 'authorization' || k === 'x-eventflow-proxy')
      headers.delete(k)
  if (preview) {
    headers.set('oai-authenticated-user-id', 'eventflow-local-owner')
    headers.set('oai-authenticated-user-email', env.EVENTFLOW_OWNER_EMAIL)
    headers.set('oai-authenticated-user-full-name', 'Expo Organizer')
  } else if (valid(req.headers['x-eventflow-proxy'], env.AUTH_PROXY_SECRET)) {
    for (const k of ['id', 'email', 'full-name', 'full-name-encoding']) {
      const key = 'oai-authenticated-user-' + k
      if (req.headers[key]) headers.set(key, req.headers[key])
    }
  }
  if (!valid(req.headers['x-eventflow-proxy'], env.AUTH_PROXY_SECRET) || !headers.has('cf-connecting-ip'))
    headers.set('cf-connecting-ip', req.ip)
  req.ef = { origin, headers, env, ctx, preview }
  next()
})
app.get('/health', (req, res) => res.json({ ok: !!get('select 1 as ready').ready }))
app.use('/access/:kind/:slug', portalRoutes(api))
app.use(
  '/api/v1',
  rateLimit({ windowMs: 60000, limit: 12000, validate: false, standardHeaders: true, legacyHeaders: false }),
  async (req, res, next) => {
    res.set('Cache-Control', 'private, no-store')
    const { headers, origin } = req.ef
    const auth = preview && !env.CONNECTOR_KEY ? null : req.headers.authorization
    let actor
    if (auth) {
      check(
        valid(auth, env.CONNECTOR_KEY?.length >= 32 ? 'Bearer ' + env.CONNECTOR_KEY : null) &&
          env.CONNECTOR_EVENT,
        'Invalid connector credentials.',
        401
      )
      actor = { id: 'connector', name: 'EventFlow connector', role: 'desk', events: [env.CONNECTOR_EVENT] }
    } else actor = await getActor(new Request(origin, { headers }), env)
    const email = headers.get('oai-authenticated-user-email')
    if (!actor && headers.get('oai-authenticated-user-id') && email)
      actor = {
        id: headers.get('oai-authenticated-user-id'),
        name: email,
        email,
        role: 'partner',
        events: [],
      }
    check(actor, 'Sign in through EventFlow.', 401)
    const owner = actor.role === 'owner'
    const grants = actor.email ? all('select * from roles where user=?', actor.email) : []
    const events = all('select id,name,slug,status,starts_on,ends_on from events order by created_at')
      .map((e) => {
        const grant = grants.find((g) => g.event === e.id)
        const role = owner
          ? 'admin'
          : actor.events.includes(e.id)
            ? actor.role === 'event_admin'
              ? 'admin'
              : 'operator'
            : grant?.role
        return { ...e, role, grant }
      })
      .filter((e) => e.role)
    req.actor = actor
    req.uid = actor.id
    req.list = events
    if (req.path === '/session') return res.json({ events, actor, preview, owner })
    const requested = req.headers['x-event-id'] || req.query.event
    const access = events.find((e) => e.id === requested)
    check(access, 'Select an authorized event.', 403)
    if (auth)
      check(
        ['/ticket', '/validate', '/assign', '/walk-in', '/history', '/state'].includes(req.path),
        'Connector permission denied.',
        403
      )
    req.e = access.id
    req.ev = event(req.e)
    req.grant = access.grant
    req.role = access.role
    req.admin = access.role === 'admin'
    next()
  },
  express.json({ limit: '4mb' }),
  api
)
app.use('/api', async (req, res) => {
  const { origin, headers } = req.ef
  const options = { headers, method: req.method }
  if (!['GET', 'HEAD'].includes(req.method))
    Object.assign(options, { body: Readable.toWeb(req), duplex: 'half' })
  const response = await portal.fetch(new Request(origin + req.originalUrl, options), env, ctx)
  res.writeHead(response.status, Object.fromEntries(response.headers))
  if (response.body) Readable.fromWeb(response.body).pipe(res)
  else res.end()
})
const portal = createWorker(() => null)
app.use('/assets', express.static('../public/assets', { index: false }))
app.get('/assets/app.js', async (req, res) =>
  res.type('js').send('window.eventFlowTags=true;\n' + (await readFile('../src/app.js', 'utf8')))
)
app.get(/^\/assets\/(app|visitor|admin|desk)\.(css|js)$/, (req, res) =>
  res.sendFile(resolve('../src/' + req.params[0] + '.' + req.params[1]))
)
app.get(/^\/(portal|register|pass|join|desk)(\/.*)?$/, (req, res) => res.sendFile(resolve('../src/app.html')))
app.use('/smart', express.static('dist'))
app.get(['/', '/tags', '/stalls/:slug', '/stalls/:slug/register', '/entry/:slug'], (req, res) =>
  res.sendFile(resolve('dist/index.html'))
)
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err)
  const duplicate = err.message?.includes('UNIQUE constraint')
  const validation = err.name === 'ZodError'
  const status = duplicate ? 409 : validation || err.name === 'MulterError' ? 400 : err.status || 500
  if (status >= 500) console.error(err)
  res.status(status).json({
    error: duplicate
      ? 'That record already exists. Check the name, serial range or assignment.'
      : validation
        ? 'Please check ' + err.issues[0].path.join(' ') + ' and try again.'
        : status < 500
          ? err.message
          : 'Unable to complete the operation.',
  })
})
run("update jobs set status='QUEUED' where status='PROCESSING'")
function cleanupKeys() {
  run('delete from portal_sessions where expires<=?', Date.now())
  run("delete from tag_requests where created<datetime('now','-24 hours')")
}
cleanupKeys()
setInterval(cleanupKeys, 3600000).unref()
let busy = false
function pump() {
  if (busy) return
  const job = get("select id from jobs where status='QUEUED' order by id limit 1")
  if (!job || !run("update jobs set status='PROCESSING' where id=? and status='QUEUED'", job.id).changes)
    return
  busy = true
  const worker = new Worker(new URL('./worker.js', import.meta.url), { workerData: job.id })
  worker.on('error', console.error).on('exit', () => {
    run(
      "update jobs set status='FAILED',error='Worker interrupted' where id=? and status='PROCESSING'",
      job.id
    )
    busy = false
    pump()
  })
}
setInterval(pump, 400).unref()
const port = Number(process.env.PORT || 3000)
const host = process.env.HOST || '0.0.0.0'
app.listen(port, host, () =>
  console.log(
    `EventFlow ready on http://${host === '0.0.0.0' ? 'localhost' : host}:${port}`,
    preview ? '(private preview)' : '',
    useDynamo ? '(DynamoDB)' : '(SQLite)'
  )
)
