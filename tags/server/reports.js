import { get, all, db, audit, check } from './db.js'
import { workbook } from './workbook.js'
import { once } from 'node:events'
const safe = (x) => (typeof x === 'string' && /^[\x00-\x20]*[=+@-]/.test(x) ? "'" + x : (x ?? ''))
async function download(req, res, q, args, format) {
  const stmt = db.prepare(q)
  const headers = stmt.columns().map((x) => x.name)
  const cols = req.query.columns
    ? headers.filter((h) => String(req.query.columns).split(',').includes(h))
    : headers
  check(cols.length, 'Select export columns.')
  audit(req.e, req.uid, req.query.type + ' export', format + ' · ' + cols.join(', '))
  if (format === 'xlsx') {
    res.attachment('eventflow-' + req.query.type + '.xlsx')
    return workbook(res, cols, stmt.iterate(...args))
  }
  check(format === 'csv', 'Choose CSV or Excel.')
  res.attachment('eventflow-' + req.query.type + '.csv')
  const line = (a) => a.map((x) => '"' + String(safe(x)).replaceAll('"', '""') + '"').join(',') + '\r\n'
  res.write('\ufeff' + line(cols))
  for (const row of stmt.iterate(...args))
    if (!res.write(line(cols.map((h) => row[h])))) await once(res, 'drain')
  res.end()
}
function scope(req) {
  const { e, admin, grant } = req
  return {
    where:
      'l.event=? and v.consent=1 and v.revoked=0 and (? or (c.active=1 and s.active=1 and l.company=? and (?=0 or l.stall=?))) and ?',
    args: [e, +admin, grant?.company || 0, grant?.stall || 0, grant?.stall || 0, +req.ev.settings.allow],
  }
}
const from =
  ' from leads l join visitors v on v.id=l.visitor join stalls s on l.stall=s.id join companies c on c.id=l.company '
export function listing(req, res, forceType) {
  const { e, admin, uid, role } = req
  const f = forceType ? { type: forceType, page: req.query.page } : req.query
  let args = [e],
    q,
    search,
    order = 'id desc',
    filters = {}
  if (f.type === 'leads') {
    check(role !== 'operator', 'Access denied.', 403)
    const cond = scope(req)
    args = cond.args
    const permitted = req.ev.settings.share.map((field) =>
      ['email', 'mobile', 'company'].includes(field)
        ? 'v.' + field
        : "json_extract(v.details,'$." + field + "') as " + field
    )
    q =
      `select l.id,v.name,${permitted.length ? permitted.join(',') + ',' : ''}l.priority,l.status,l.products,l.followup,l.visits,s.number as stall,c.name as exhibitor,l.staff,l.created,l.updated,(select group_concat(body,char(10)) from notes where lead=l.id) as notes` +
      from +
      ' where ' +
      cond.where
    filters = {
      priority: 'l.priority',
      status: 'l.status',
      stall: 'l.stall',
      staff: 'l.staff',
      id: 'l.id',
      day: "date(l.updated,'+330 minutes')",
    }
    order = f.sort === 'name' ? 'v.name' : f.sort === 'oldest' ? 'l.created' : 'l.updated desc,l.id desc'
    search = "v.name||' '||s.number"
  } else if (f.type === 'history') {
    check(admin || role === 'operator', 'Access denied.', 403)
    q =
      "select a.id,v.name,coalesce(t.serial,'—') as serial,a.counter,a.created from admissions a join visitors v on v.id=a.visitor left join tags t on t.id=a.tag where a.event=? and (? or a.operator=?)"
    args.push(+admin, uid)
    order = 'a.id desc'
    search = 'v.name||t.serial'
  } else {
    check(admin, 'Administrator access required.', 403)
    if (f.type === 'tags') {
      q =
        "select t.id,t.serial,t.status,b.name as batch,a.category,t.visitor,t.printed,t.created,t.assigned,t.retired from tags t join batches b on b.id=t.batch join templates a on a.id=b.template where t.event=? and exists(select 1 from jobs j where j.batch=t.batch and j.kind='GENERATE' and j.status='COMPLETED')"
      filters = { batch: 't.batch', status: 't.status' }
      search = 't.serial'
      order = 't.id asc'
    } else if (f.type === 'visitors') {
      q =
        "select v.id,v.name,v.category,v.mobile,v.email,v.company,v.source,v.consent,v.revoked,v.created,t.serial from visitors v left join tags t on t.visitor=v.id and t.status='ASSIGNED' where v.event=?"
      filters = { category: 'v.category' }
      search = "v.name||' '||v.mobile||' '||v.id||' '||v.email"
      order = 'v.created desc'
      if (f.available) q += ' and t.id is null and v.revoked=0'
    } else {
      check(f.type === 'audit', 'Invalid report.')
      q = 'select id,action,detail,user,created from audit where event=?'
      search = 'action||detail'
    }
  }
  if (f.q) {
    q += ' and (' + search + ') like ?'
    args.push('%' + String(f.q).slice(0, 150) + '%')
  }
  for (const [key, col] of Object.entries(filters))
    if (f[key]) {
      q += ' and ' + col + '=?'
      args.push(String(f[key]))
    }
  const sorted = q + ' order by ' + order
  if (f.format) {
    check(admin || (role === 'exhibitor' && f.type === 'leads'), 'Export permission required.', 403)
    return download(req, res, sorted, args, f.format)
  }
  const n = get('select count(*) n from (' + q + ')', ...args).n
  const limit = Math.max(1, Math.min(200, parseInt(f.limit) || 12))
  res.json({
    n,
    rows: all(sorted + ' limit ? offset ?', ...args, limit, Math.max(0, parseInt(f.page) || 0) * limit),
  })
}
export function summary(req) {
  const { admin, e } = req
  const cond = scope(req)
  if (req.query.day) {
    cond.where += " and date(l.updated,'+330 minutes')=?"
    cond.args.push(String(req.query.day))
  }
  const select = (s) => s + from + ' where ' + cond.where
  const summary = get(
    select(
      `select count(*) leads,coalesce(sum(l.visits-1),0) repeats,count(*) filter(where l.priority='HOT') hot,count(*) filter(where l.priority='WARM') warm,count(*) filter(where l.priority='COLD') cold,count(*) filter(where date(l.created,'+330 minutes')=date('now','+330 minutes')) today,count(*) filter(where l.followup<=date('now','+330 minutes') and l.status not in ('CLOSED','CONVERTED')) due`
    ),
    ...cond.args
  )
  const breakdown = (expr) =>
    all(
      select('select ' + expr + ' label,count(*) value') + ' group by 1 order by 1 desc limit 25',
      ...cond.args
    )
  const data = {
    summary,
    stalls: breakdown('s.number'),
    staff: breakdown('l.staff'),
    daily: breakdown("date(l.created,'+330 minutes')"),
    hours: breakdown("strftime('%H:00',l.created,'+330 minutes')"),
  }
  if (admin) {
    const count = (table, where = '1', col = '*', field = 'event') =>
      get('select count(' + col + ') n from ' + table + ' where ' + field + '=? and ' + where, e).n
    const tags = (w) =>
      count(
        'tags',
        "exists(select 1 from jobs where batch=tags.batch and kind='GENERATE' and status='COMPLETED') and " +
          w
      )
    const day = req.query.day ? String(req.query.day) : ''
    const visits = get(
      "select count(*) scans,count(distinct visitor) uniqueCount from admissions where event=? and (?='' or date(created,'+330 minutes')=?)",
      e,
      day,
      day
    )
    const unique = get(
      "select count(distinct visitor_id) n from attendance where event_id=? and (?='' or event_day=?)",
      e,
      day,
      day
    ).n
    Object.assign(summary, {
      registered: count('visitors'),
      walkIns: count('visitors', "source='Walk-in'"),
      generated: tags('1'),
      assigned: tags("status='ASSIGNED'"),
      available: tags("status='AVAILABLE'"),
      voidLost: tags("status in ('LOST','VOID','REPLACED')"),
      printed: tags('printed is not null'),
      admitted: unique,
      tagAdmissions: visits.scans,
      reentry: visits.scans - visits.uniqueCount,
      exhibitors: count('companies', 'active'),
      activeStalls: count('stalls', 'active'),
    })
    data.footfall = all(
      "select strftime('%H:00',checked_at,'+330 minutes') label,count(*) value from attendance where event_id=? and (?='' or event_day=?) group by 1",
      e,
      day,
      day
    )
    data.counters = all(
      "select counter label,count(*) value from admissions where event=? and (?='' or date(created,'+330 minutes')=?) group by 1",
      e,
      day,
      day
    )
    data.days = all(
      'select event_day label,count(*) value from attendance where event_id=? group by 1 order by 1 desc limit 20',
      e
    )
  }
  return data
}
