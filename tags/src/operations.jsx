import React, { useEffect, useState, useRef } from 'react'
import QrScanner from 'qr-scanner'
import {
  Camera,
  SwitchCamera,
  ScanLine,
  UserRoundPlus,
  Flashlight,
  History,
  ImagePlus,
  LockKeyhole,
  ChevronRight,
  CheckCircle2,
  Download,
  ArrowRight,
  RefreshCw,
  Plus,
  Users,
  ChartColumn,
  Ticket,
  Contact,
  Mail,
  Phone,
} from 'lucide-react'
import {
  Btn,
  Head,
  Card,
  Field,
  Select,
  Modal,
  Check,
  Badge,
  Empty,
  Metrics,
  date,
  cap,
  cx,
  List,
  useData,
  useApp,
} from './ui'
import { categories, priorities, statuses, fmt } from '../shared'
function Reader({ title, hint, onCode }) {
  const [camera, set] = useState(false),
    [flash, light] = useState(false),
    [value, type] = useState(''),
    [err, error] = useState(''),
    [busy, wait] = useState(false),
    [facing, face] = useState('environment')
  const ref = useRef(),
    file = useRef(),
    scanner = useRef(),
    lock = useRef(false)
  async function read(text) {
    if (lock.current) return
    lock.current = true
    error('')
    wait(true)
    set(false)
    try {
      await onCode(text.trim())
      type('')
    } catch (e) {
      error(e.message)
    } finally {
      wait(false)
      lock.current = false
    }
  }
  useEffect(() => {
    if (!camera) return
    let live = true
    const q = new QrScanner(
      ref.current,
      (r) => {
        if (live) read(r.data)
      },
      { preferredCamera: facing, returnDetailedScanResult: true, maxScansPerSecond: 8 }
    )
    scanner.current = q
    q.start()
      .then(async () => {
        if (live) light(await q.hasFlash())
      })
      .catch(() => {
        if (live) {
          set(false)
          error('Camera unavailable. Allow camera access over HTTPS or enter the code below.')
        }
      })
    return () => {
      live = false
      q.stop()
      q.destroy()
      light(false)
    }
  }, [camera, facing])
  async function load(e) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    try {
      const r = await QrScanner.scanImage(f, { returnDetailedScanResult: true })
      await read(r.data)
    } catch {
      error('No QR detected. Choose a clearer image or enter the code.')
    }
  }
  return (
    <div className="stack">
      {camera ? (
        <div className="stack">
          <div className="video">
            <video ref={ref} muted playsInline />
            <ScanLine />
          </div>
          <div className="row wrap">
            <Btn icon={SwitchCamera} onClick={() => face(facing === 'environment' ? 'user' : 'environment')}>
              Switch
            </Btn>
            {flash && (
              <Btn icon={Flashlight} onClick={() => scanner.current?.toggleFlash()}>
                Flash
              </Btn>
            )}
            <Btn onClick={() => set(false)}>Stop camera</Btn>
          </div>
        </div>
      ) : (
        <button
          className="scanBox"
          onClick={() => {
            set(true)
            error('')
          }}
          disabled={busy}
        >
          <ScanLine />
          <b>{title}</b>
          <span>Tap to open camera</span>
        </button>
      )}
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          read(value)
        }}
      >
        <Field
          label={hint}
          value={value}
          onChange={(e) => type(e.target.value)}
          required
          autoComplete="off"
          placeholder="Scan or enter code"
        />
        <div className="row spread wrap">
          <input type="file" ref={file} style={{ display: 'none' }} accept="image/*" onChange={load} />
          <Btn icon={ImagePlus} onClick={() => file.current.click()}>
            QR image
          </Btn>
          <Btn type="submit" kind="primary" icon={ChevronRight} busy={busy} disabled={!value.trim()}>
            Verify
          </Btn>
        </div>
      </form>
      {err && (
        <div className="warn" role="alert">
          {err}
        </div>
      )}
    </div>
  )
}
function WalkIn({ done }) {
  const { event, call } = useApp()
  const [values, update] = useState({}),
    [consent, agree] = useState(false),
    [sharing, opt] = useState(false),
    [category, pass] = useState('Visitor'),
    [err, error] = useState(''),
    [busy, wait] = useState(false)
  async function save(e) {
    e.preventDefault()
    wait(true)
    try {
      const r = await call('walk-in', { values, consent, sharing, category })
      await done(r.id)
    } catch (e) {
      error(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <Card title="Walk-in registration" icon={UserRoundPlus}>
      <form className="formPad stack" onSubmit={save}>
        <div className="two formGrid">
          {event.fields.map((f) => {
            const set = (v) => update({ ...values, [f.key]: v })
            const label = f.label + (f.required ? ' *' : '')
            if (f.type === 'checkbox')
              return (
                <Check key={f.key} value={values[f.key]} required={f.required} onChange={set}>
                  {label}
                </Check>
              )
            return f.options?.length ? (
              <Select
                label={label}
                key={f.key}
                required={f.required}
                options={[['', 'Select'], ...f.options]}
                value={values[f.key] || ''}
                onChange={set}
              />
            ) : (
              <Field
                key={f.key}
                label={label}
                type={f.type === 'phone' ? 'tel' : f.type}
                required={f.required}
                value={values[f.key] || ''}
                onChange={(e) => set(e.target.value)}
              />
            )
          })}
          <Field
            label="Pass category"
            value={category}
            required
            onChange={(e) => pass(e.target.value)}
            list="passes"
          />
          <datalist id="passes">
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </datalist>
        </div>
        <Check value={consent} onChange={agree} required>
          Visitor agrees to the registration policy. {event.privacy}
        </Check>
        {event.settings.allow && (
          <Check value={sharing} onChange={opt}>
            Visitor opts in to sharing their name and {event.settings.share.join(', ') || 'no other details'}{' '}
            with exhibitors they visit.
          </Check>
        )}
        {err && <div className="warn">{err}</div>}
        <Btn kind="primary" icon={ArrowRight} type="submit" busy={busy}>
          Register and continue
        </Btn>
      </form>
    </Card>
  )
}
function VisitorDetails({ person, fields = [], desk = false }) {
  const values = person.details || person
  const entries = fields
    .filter(({ key }) => !['name', 'email', 'mobile'].includes(key))
    .filter(({ key }) => Object.hasOwn(values, key) && values[key] != null && values[key] !== '')
  return (
    <section className="visitorDetails" aria-label="Visitor details">
      <div className="visitorHeading">
        <h3>{person.name}</h3>
        {desk && (
          <Badge>
            <CheckCircle2 /> {person.fromWristband ? 'Linked' : 'Verified'}
          </Badge>
        )}
      </div>
      {desk && (
        <small>
          {person.id} · {person.category} pass
        </small>
      )}
      {(person.email || person.mobile || desk) && (
        <div className="visitorContacts">
          {(person.email || desk) && (
            <div>
              <Mail />
              <div>
                <small>Email</small>
                <b>{person.email || 'Not provided'}</b>
              </div>
            </div>
          )}
          {(person.mobile || desk) && (
            <div>
              <Phone />
              <div>
                <small>Mobile</small>
                <b>{person.mobile || 'Not provided'}</b>
              </div>
            </div>
          )}
        </div>
      )}
      {entries.length > 0 && (
        <dl>
          {entries.map(({ key, label }) => (
            <div key={key}>
              <dt>{label}</dt>
              <dd>{typeof values[key] === 'boolean' ? (values[key] ? 'Yes' : 'No') : String(values[key])}</dd>
            </div>
          ))}
        </dl>
      )}
      {desk && person.serial && (
        <div className="visitorBand">
          <LockKeyhole />
          Wristband {person.serial}
          {!person.fromWristband && ' · Scan this band to continue.'}
        </div>
      )}
    </section>
  )
}
export function Entry() {
  const { admin, current, call, go, event, session } = useApp()
  const assignedCounter = session.portal ? session.scope : null
  const [visitor, select] = useState(),
    [code, save] = useState(''),
    [tag, check] = useState(),
    [sharing, share] = useState(false),
    [admit, toggle] = useState(true),
    [counter, locate] = useState(assignedCounter || localStorage.getItem('counter') || 'Main entry'),
    [result, show] = useState(),
    [error, fail] = useState(''),
    [pending, wait] = useState(false)
  const attendanceOnly = visitor ? !!visitor.attendanceOnly : !!event.attendanceOnly
  const verify = async (code) => {
    const v = await call('ticket', { code })
    select(v)
    share(!!v.consent)
    if (v.fromWristband) {
      check({ serial: v.serial, category: v.category })
      save(code)
    }
  }
  const validate = async (raw) => {
    const t = await call('validate', { code: raw, visitor: visitor.id })
    if (t.category !== visitor.category)
      throw Error('Scan a ' + visitor.category + ' tag for this registration.')
    check(t)
    save(raw)
  }
  function reset() {
    select(null)
    check(null)
    save('')
    show(null)
    fail('')
    if (current !== 'entry') go('entry')
  }
  useEffect(() => {
    if (result) {
      const timer = setTimeout(reset, 7000)
      return () => clearTimeout(timer)
    }
  }, [result])
  async function assign() {
    wait(true)
    fail('')
    try {
      const payload = attendanceOnly
        ? { visitor: visitor.id, admit: true, counter }
        : { visitor: visitor.id, code, sharing, admit, counter }
      const r = await call('assign', payload)
      if (!assignedCounter) localStorage.setItem('counter', counter)
      show(r)
      navigator.vibrate?.(80)
    } catch (e) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  const walk = current === 'walkin' && !visitor
  return (
    <>
      <Head
        title={current === 'history' ? 'Counter history' : walk ? 'Walk-in counter' : 'Entry counter'}
        desc={event.name}
      >
        {admin && <Btn onClick={() => go('access')}>Portal access</Btn>}
        {(admin || current !== 'entry') && (
          <Btn icon={ScanLine} onClick={reset}>
            Scan ticket
          </Btn>
        )}
        {current !== 'walkin' && (
          <Btn icon={UserRoundPlus} kind="primary" onClick={() => go('walkin')}>
            Walk-in
          </Btn>
        )}
        {admin && current !== 'history' && (
          <Btn icon={History} onClick={() => go('history')}>
            History
          </Btn>
        )}
      </Head>
      {current === 'history' ? (
        <List
          type="history"
          cols={{
            Visitor: 'name',
            Tag: 'serial',
            Counter: 'counter',
            'Admission (IST)': (v) => date(v.created),
          }}
          exportable={false}
        />
      ) : (
        <div className="counter">
          {walk ? (
            <WalkIn done={verify} />
          ) : result ? (
            <Card>
              <div className="success">
                <CheckCircle2 />
                <h2>{result.admission === 'Not recorded' ? 'Tag locked' : result.admission}</h2>
                <p>
                  {visitor.name}
                  {result.serial ? ` · ${result.serial}` : ` · ${visitor.eventName || event.name}`}
                </p>
                <Btn kind="primary" onClick={reset}>
                  Scan next visitor
                </Btn>
              </div>
            </Card>
          ) : (
            <Card
              title={
                visitor
                  ? attendanceOnly
                    ? 'Confirm attendance'
                    : tag
                      ? visitor.serial
                        ? 'Linked visitor'
                        : 'Confirm assignment'
                      : 'Verify wristband'
                  : 'Verify visitor ticket'
              }
              icon={Ticket}
              action={
                <Badge>
                  Step {visitor ? (attendanceOnly || tag ? (attendanceOnly ? 2 : 3) : 2) : 1} /{' '}
                  {attendanceOnly ? 2 : 3}
                </Badge>
              }
            >
              <div className="formPad stack">
                {visitor && <VisitorDetails person={visitor} fields={event.fields} desk />}
                {!visitor ? (
                  <Reader
                    key="ticket"
                    title="Scan visitor ticket"
                    hint={
                      attendanceOnly
                        ? 'Ticket QR, mobile number or registration ID'
                        : 'Ticket, mobile, registration ID or linked wristband QR'
                    }
                    onCode={verify}
                  />
                ) : attendanceOnly ? (
                  <>
                    <Badge>{visitor.eventName || event.name}</Badge>
                    <Field
                      label="Counter"
                      readOnly={!!assignedCounter}
                      value={counter}
                      onChange={(e) => locate(e.target.value)}
                    />
                    <p>Attendance-only check-in for {visitor.eventName || event.name}. No wristband tag is required.</p>
                    <Btn kind="primary" icon={CheckCircle2} busy={pending} onClick={assign}>
                      Mark present
                    </Btn>
                    {error && (
                      <div role="alert" className="warn">
                        {error}
                      </div>
                    )}
                  </>
                ) : !tag ? (
                  <Reader
                    key="tag"
                    title="Scan physical tag"
                    hint="QR token or printed serial number"
                    onCode={validate}
                  />
                ) : (
                  <>
                    {!visitor.serial && (
                      <b>
                        Link to {tag.serial} · {tag.category}
                      </b>
                    )}
                    <Field
                      label="Counter"
                      readOnly={!!assignedCounter}
                      value={counter}
                      onChange={(e) => locate(e.target.value)}
                    />
                    <Check value={admit} onChange={toggle}>
                      Record admission
                    </Check>
                    {event.settings.allow && (
                      <Check value={sharing} onChange={share}>
                        Visitor consents to sharing their name
                        {event.settings.share.length ? ', ' + event.settings.share.join(', ') : ''} with
                        exhibitors who scan this tag.
                      </Check>
                    )}
                    <p>
                      {visitor.serial
                        ? 'This wristband is already locked. Choose Start over to finish without recording another entry.'
                        : 'This wristband will link to the full registration. Only an administrator can replace it.'}
                    </p>
                    <Btn kind="primary" icon={LockKeyhole} busy={pending} onClick={assign}>
                      {visitor.serial
                        ? admit
                          ? 'Confirm entry'
                          : 'Update consent'
                        : admit
                          ? 'Assign, lock & admit'
                          : 'Assign & lock'}
                    </Btn>
                    {error && (
                      <div role="alert" className="warn">
                        {error}
                      </div>
                    )}
                  </>
                )}
                {visitor && <Btn onClick={reset}>Start over</Btn>}
              </div>
            </Card>
          )}
        </div>
      )}
    </>
  )
}
function Detail({ id, close, repeat }) {
  const { act, call } = useApp()
  const data = useData('list?type=leads&id=' + id)
  const [draft, edit] = useState({})
  const lead = data?.rows?.[0]
  const v = { ...lead, ...draft }
  const save = async () => {
    if (
      await act(
        () =>
          call('leads', {
            id,
            priority: v.priority,
            status: v.status,
            products: v.products || '',
            note: v.note,
            followup: v.followup || '',
          }),
        'Lead saved'
      )
    )
      close()
  }
  const set = (k) => (value) => edit({ ...draft, [k]: value })
  return (
    <Modal
      title={repeat === undefined ? 'Lead details' : repeat ? 'Existing lead' : 'Lead captured'}
      close={close}
      footer={
        lead && (
          <Btn kind="primary" onClick={save}>
            Save lead
          </Btn>
        )
      }
    >
      {lead ? (
        <>
          <VisitorDetails
            person={v}
            fields={['company', 'city', 'designation', 'industry', 'interest', 'state'].map((key) => ({
              key,
              label: cap(key),
            }))}
          />
          <div className="notice">
            Stall {v.stall} · {v.visits} visit{v.visits > 1 ? 's' : ''} · Last visit {date(v.updated)} IST
          </div>
          <div className="two">
            <Select label="Priority" options={priorities} value={v.priority} onChange={set('priority')} />
            <Select label="Status" value={v.status} options={statuses} onChange={set('status')} />
          </div>
          <Field
            label="Interested products"
            value={v.products || ''}
            onChange={(e) => set('products')(e.target.value)}
          />
          <Field
            label="Follow-up date"
            type="date"
            value={v.followup || ''}
            onChange={(e) => set('followup')(e.target.value)}
          />
          {v.notes && <p style={{ whiteSpace: 'pre-line' }}>{v.notes}</p>}
          <Field label="Add a note">
            <textarea value={v.note || ''} onChange={(e) => set('note')(e.target.value)} />
          </Field>
        </>
      ) : data ? (
        <p>Lead unavailable.</p>
      ) : (
        <div className="loading" />
      )}
    </Modal>
  )
}
export function Scanner() {
  const { call, go, stalls, admin } = useApp()
  const available = stalls.filter((s) => s.active && s.companyActive)
  const [stall, pick] = useState(available[0]?.id),
    [lead, set] = useState()
  const handle = async (code) => {
    set(await call('scan', { code, stall }))
    navigator.vibrate?.(60)
  }
  return (
    <>
      <Head title="Lead scanner">
        <Btn icon={Contact} onClick={() => go('contacts')}>
          View leads
        </Btn>
      </Head>
      {available.length ? (
        <div className="counter">
          <Card>
            <div className="formPad stack">
              <Select
                value={stall}
                label="Exhibitor & stall"
                options={available.map((s) => [s.id, s.name + ' · ' + s.number])}
                onChange={pick}
              />
              <Reader
                title="Scan visitor"
                hint={admin ? 'Wristband QR token or serial' : 'Wristband QR token'}
                onCode={handle}
              />
            </div>
          </Card>
        </div>
      ) : (
        <Card>
          <Empty title="No active stall assigned">
            {admin && <Btn onClick={() => go('stalls')}>Manage stalls</Btn>}
          </Empty>
        </Card>
      )}
      {lead && <Detail id={lead.id} repeat={lead.visits > 1} close={() => set(null)} />}
    </>
  )
}
export function Bars({ title, rows = [] }) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <Card title={title} icon={ChartColumn}>
      <div className="formPad stack">
        {!rows.length ? (
          <p>No activity yet.</p>
        ) : (
          rows.map((r) => (
            <div key={r.label} className="bar">
              <span>{r.label}</span>
              <div>
                <i style={{ width: (100 * r.value) / max + '%' }} />
              </div>
              <b>{fmt(r.value)}</b>
            </div>
          ))
        )}
      </div>
    </Card>
  )
}
export function Leads() {
  const { go, current, stalls, role, admin, url, event } = useApp()
  const data = useData('summary'),
    [lead, view] = useState(),
    [exportPath, file] = useState('')
  const [cols, choose] = useState([
    'name',
    ...event.settings.share,
    'priority',
    'status',
    'products',
    'followup',
    'notes',
    'visits',
    'exhibitor',
    'stall',
    'staff',
    'created',
    'updated',
  ])
  const contact = current === 'contacts'
  return (
    <>
      <Head
        title={contact ? 'My leads' : admin ? 'Lead analytics' : 'Stall dashboard'}
        desc="Track unique visitors, repeat visits and follow-ups."
      >
        {admin && (
          <Btn onClick={() => go(contact ? 'leads' : 'contacts')}>{contact ? 'Analytics' : 'All leads'}</Btn>
        )}
        <Btn kind="primary" icon={ScanLine} onClick={() => go('scan')}>
          Scan visitor
        </Btn>
      </Head>
      {!contact && data?.summary && (
        <Metrics
          items={admin ? Object.fromEntries(Object.entries(data.summary).slice(0, 7)) : data.summary}
        />
      )}
      <List
        type="leads"
        filters={{
          stall: stalls.map((s) => [s.id, s.number]),
          staff: data?.staff?.map((r) => r.label) || [],
          priority: priorities,
          status: statuses,
          day: [],
          sort: [
            ['oldest', 'Oldest first'],
            ['name', 'Name'],
          ],
        }}
        cols={{
          Name: 'name',
          Stall: 'stall',
          Priority: (r) => <Badge tone={r.priority === 'HOT' ? 'amber' : ''}>{cap(r.priority)}</Badge>,
          Status: (r) => cap(r.status),
          Visits: 'visits',
          'Last visit': (r) => date(r.updated),
          Action: (r) => <Btn onClick={() => view(r.id)}>Details</Btn>,
        }}
        exportable={role !== 'staff'}
        customExport={(path) => (
          <Btn icon={Download} onClick={() => file(path)}>
            Export
          </Btn>
        )}
      />
      {!contact && data?.summary && (
        <div className="two charts">
          <Bars title="Daily leads" rows={data.daily} />
          <Bars title="Hourly leads · IST" rows={data.hours} />
          <Bars title="Leads by stall" rows={data.stalls} />
          <Bars title="Leads by staff" rows={data.staff} />
        </div>
      )}
      {lead && <Detail id={lead} close={() => view(null)} />}
      {exportPath && (
        <Modal
          title="Export filtered leads"
          close={() => file('')}
          footer={
            cols.length > 0 &&
            ['csv', 'xlsx'].map((f) => (
              <a
                className="btn primary"
                key={f}
                href={url(exportPath + '&columns=' + cols.join(',') + '&format=' + f)}
              >
                {f.toUpperCase()}
              </a>
            ))
          }
        >
          <div className="two">
            {[
              'name',
              ...event.settings.share,
              'priority',
              'status',
              'products',
              'followup',
              'notes',
              'visits',
              'exhibitor',
              'stall',
              'staff',
              'created',
              'updated',
            ].map((c) => (
              <Check
                key={c}
                value={cols.includes(c)}
                onChange={(yes) => choose(yes ? [...cols, c] : cols.filter((x) => x !== c))}
              >
                {cap(c)}
              </Check>
            ))}
          </div>
        </Modal>
      )}
    </>
  )
}
