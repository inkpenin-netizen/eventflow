import React, { useState } from 'react'
import {
  ArrowUpRight,
  Plus,
  Building2,
  Store,
  Users,
  Settings,
  CalendarDays,
  Pencil,
  ScrollText,
  ChartColumn,
  Ticket,
  ScanLine,
  Files,
  SlidersHorizontal,
  FileDown,
  ArrowRight,
  Printer,
  QrCode,
  LockKeyhole,
  Eye,
  EyeOff,
} from 'lucide-react'
import {
  Btn,
  Head,
  Card,
  Field,
  Num,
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
  Table,
  useData,
  useApp,
} from './ui'
import { fields, categories, fmt } from '../shared'
import { signOut } from './portalAuth'
import { Bars } from './operations'
function Edit({ type, value, close }) {
  const { act, call, companies, stalls, admin } = useApp()
  const [v, set] = useState({ company: companies?.[0]?.id, role: 'staff', active: true, ...value })
  const [saving, setSaving] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  function change(k, x) {
    set({ ...v, [k]: x, ...(k === 'company' ? { stall: '' } : {}) })
  }
  const save = async (e) => {
    e.preventDefault()
    if (saving) return
    setSaving(true)
    try {
      const r = await act(() => call(type, v), (res) =>
        res?.emailSent
          ? 'Changes saved · Email sent'
          : res?.emailError
            ? `Changes saved · Email failed: ${res.emailError}`
            : 'Changes saved'
      )
      if (r) close()
    } finally {
      setSaving(false)
    }
  }
  const input = (k, label, required = false, kind = 'text') => (
    <Field
      label={label}
      type={kind}
      value={v[k] || ''}
      onChange={(e) => change(k, e.target.value)}
      required={required}
    />
  )
  const relevant = stalls?.filter((s) => s.company == v.company && s.active)
  const title = {
    companies: 'exhibitor',
    team: 'staff access',
    stalls: 'stall',
    retire: 'tag status',
    consent: 'registration',
  }[type]
  return (
    <Modal
      title={(v.id ? 'Edit ' : 'Add ') + title}
      close={close}
      footer={
        <>
          <Btn onClick={close} disabled={saving}>Cancel</Btn>
          <Btn form="editor" type="submit" kind="primary" busy={saving}>
            {saving ? 'Saving…' : 'Save changes'}
          </Btn>
        </>
      }
    >
      <form id="editor" className="stack" onSubmit={save}>
        {type === 'companies' && (
          <>
            {input('name', 'Company name', true)}
            {input('description', 'Description')}
            {input('logo', 'Logo URL', false, 'url')}
            {input('contact', 'Contact person')}
            <div className="two">
              {input('email', 'Email', false, 'email')}
              {input('phone', 'Phone', false, 'tel')}
            </div>
            <div className="passwordBox">
              {input('password', 'Password', false, showPassword ? 'text' : 'password')}
              <Btn
                icon={showPassword ? EyeOff : Eye}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                kind="flat"
                onClick={() => setShowPassword(!showPassword)}
              />
            </div>
          </>
        )}
        {['stalls', 'team'].includes(type) && (
          <Select
            label="Company"
            disabled={!!v.id || !admin}
            value={v.company}
            onChange={(x) => change('company', x)}
            required
            options={companies.map((c) => [c.id, c.name])}
          />
        )}
        {type === 'stalls' && (
          <>
            {input('number', 'Stall number', true)}
            {input('location', 'Location')}
          </>
        )}
        {['companies', 'stalls'].includes(type) && v.id && (
          <Check value={v.active} onChange={(yes) => change('active', yes)}>
            Active
          </Check>
        )}
        {type === 'team' && (
          <>
            {input('name', 'Staff name', true)}
            {input('email', 'Verified sign-in email', true, 'email')}
            {admin && (
              <Select
                label="Access"
                options={[
                  ['staff', 'Stall staff'],
                  ['exhibitor', 'Exhibitor administrator'],
                ]}
                value={v.role}
                onChange={(x) => change('role', x)}
              />
            )}
            {v.role === 'staff' && (
              <Select
                label="Stall"
                required
                options={[['', 'Choose stall'], ...relevant.map((s) => [s.id, s.number])]}
                value={v.stall || ''}
                onChange={(x) => change('stall', x)}
              />
            )}
            <p>
              Access applies to this event after the user signs in through the portal. Share the smart tags
              link with the authorized user.
            </p>
          </>
        )}
        {type === 'retire' && (
          <>
            <h3>{v.serial}</h3>
            <Select
              label="New status"
              value={v.status}
              onChange={(x) => change('status', x)}
              options={v.visitor ? ['REPLACED', 'LOST', 'VOID'] : ['VOID', 'LOST']}
            />
            {v.status === 'REPLACED' && input('code', 'Available replacement serial or QR', true)}
            {input('reason', 'Reason', true)}
            <div className="warn">The old code will stop working. You cannot undo this change.</div>
          </>
        )}
        {type === 'consent' && (
          <>
            <b>{v.name}</b>
            <Field
              label="Pass category"
              disabled={!!v.serial}
              list="passes"
              value={v.category}
              onChange={(e) => change('category', e.target.value)}
            />
            <datalist id="passes">
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </datalist>
            <Check value={v.sharing} onChange={(yes) => change('sharing', yes)}>
              Visitor explicitly consents to sharing details with scanned exhibitors.
            </Check>
            <p>
              Only enable this option after the visitor has agreed. Clearing it hides their details from
              exhibitor reports.
            </p>
          </>
        )}
      </form>
    </Modal>
  )
}
function Management({ type }) {
  const { admin, role, current, companies, stalls, team, act, call, go } = useApp()
  const [value, edit] = useState(),
    [remove, revoke] = useState()
  const company = (id) => companies.find((c) => c.id === id)?.name || '—',
    stall = (id) => stalls.find((s) => s.id === id)?.number || 'All'
  const action = (r) => (
    <Btn icon={Pencil} onClick={() => edit(r)}>
      Edit
    </Btn>
  )
  const status = (r) => <Badge tone={r.active ? '' : 'grey'}>{r.active ? 'Active' : 'Inactive'}</Badge>
  const cols = {
    companies: {
      Company: (r) => (
        <span className="row">
          {/^https:\/\//.test(r.logo) && (
            <img alt="" style={{ width: 25, height: 25, objectFit: 'contain' }} src={r.logo} />
          )}
          {r.name}
        </span>
      ),
      Contact: 'contact',
      Email: 'email',
      Stalls: (r) => stalls.filter((s) => s.company === r.id).length,
      Status: status,
      Action: action,
    },
    stalls: {
      Number: 'number',
      Exhibitor: (r) => company(r.company),
      Location: 'location',
      Status: status,
      Action: action,
    },
    team: {
      Name: 'name',
      Email: 'user',
      Role: (r) => cap(r.role),
      Stall: (r) => stall(r.stall),
      Action: (r) => (admin || r.role === 'staff' ? <Btn onClick={() => revoke(r)}>Revoke</Btn> : '—'),
    },
  }
  const title =
    type === 'companies' ? 'Exhibitors' : type === 'stalls' ? 'Stall management' : 'EventFlow email access'
  const canAdd = type === 'companies' || companies.length
  return (
    <>
      <Card
        title={title}
        icon={type === 'companies' ? Building2 : type === 'stalls' ? Store : Users}
        action={
          canAdd ? (
            <Btn kind="link" icon={Plus} onClick={() => edit({})}>
              Add {type === 'companies' ? 'exhibitor' : type === 'stalls' ? 'stall' : 'staff'}
            </Btn>
          ) : (
            <Btn kind="link" onClick={() => go('exhibitors')}>
              Create exhibitor first
            </Btn>
          )
        }
      >
        <Table
          cols={cols[type]}
          rows={{ companies, stalls, team }[type]}
          empty={'No ' + title.toLowerCase() + ' records yet'}
        />
      </Card>
      {value && <Edit value={value} type={type} close={() => edit(null)} />}
      {remove && (
        <Modal
          title="Revoke access"
          close={() => revoke(null)}
          footer={
            <Btn
              kind="danger"
              onClick={async () => {
                if (await act(() => call('team', { remove: remove.id }), 'Access revoked')) revoke(null)
              }}
            >
              Revoke access
            </Btn>
          }
        >
          <p>Remove {remove.name} from this event?</p>
        </Modal>
      )}
    </>
  )
}
function Preferences() {
  const { event, session, call, act } = useApp()
  const [v, set] = useState(event.settings)
  const retention = useData('retention')
  const [purging, ask] = useState(false),
    [confirm, type] = useState('')
  const change = (k, x) => set({ ...v, [k]: x })
  return (
    <>
      <Head title="Settings" desc={event.name}>
        <Btn kind="primary" onClick={() => act(() => call('settings', v), 'Settings saved')}>
          Save settings
        </Btn>
      </Head>
      <Card title="Tags & admission" icon={Settings}>
        <div className="formPad two formGrid">
          <Field
            label="Default serial prefix"
            value={v.prefix}
            onChange={(e) => change('prefix', e.target.value.toUpperCase())}
          />
          <Select
            label="Same-period re-entry"
            options={['Allow', 'Block']}
            value={v.reentry}
            onChange={(x) => change('reentry', x)}
          />
        </div>
      </Card>
      <Card title="Lead sharing" icon={LockKeyhole}>
        <div className="formPad stack">
          <Check value={v.allow} onChange={(x) => change('allow', x)}>
            Allow lead capture with visitor consent
          </Check>
          <p>Choose details exhibitors may receive along with a consenting visitor’s name.</p>
          <div className="three">
            {fields.map((f) => (
              <Check
                key={f}
                value={v.share.includes(f)}
                onChange={(yes) => change('share', yes ? [...v.share, f] : v.share.filter((x) => x !== f))}
              >
                {cap(f)}
              </Check>
            ))}
          </div>
        </div>
      </Card>
      <Card title="Lead retention" icon={ScrollText}>
        <div className="formPad stack">
          <Num
            label="Keep leads after last visit (days)"
            min={1}
            max={3650}
            step={1}
            value={v.days}
            onChange={(days) => change('days', days)}
          />
          <p>
            Saved policy · {event.settings.days} days. Review and remove expired leads, notes and stall visits
            manually. Registration and attendance records are preserved.
          </p>
          <Btn disabled={!retention?.n} onClick={() => ask(true)}>
            Review expired leads ({retention?.n || 0})
          </Btn>
        </div>
      </Card>
      {purging && (
        <Modal
          title="Permanently remove expired leads"
          close={() => ask(false)}
          footer={
            <Btn
              kind="danger"
              disabled={confirm !== event.name}
              onClick={async () => {
                if (await act(() => call('purge', { confirm }), 'Expired leads removed')) {
                  ask(false)
                  type('')
                }
              }}
            >
              Remove expired leads
            </Btn>
          }
        >
          <p>
            Remove all lead details and visit history older than {event.settings.days} days. This cannot be
            undone.
          </p>
          <Field
            label={'Enter ' + event.name + ' to confirm'}
            value={confirm}
            onChange={(e) => type(e.target.value)}
          />
        </Modal>
      )}
      <Card title="EventFlow portal" icon={SlidersHorizontal}>
        <div className="tools">
          <a className="btn" href="/portal#forms">
            Registration fields <ArrowUpRight />
          </a>
          {session.owner && (
            <a href="/portal#staff" className="btn">
              Managers & operators <ArrowUpRight />
            </a>
          )}
          <a className="btn" href="/portal#settings">
            Delivery settings <ArrowUpRight />
          </a>
        </div>
      </Card>
      <Profile />
    </>
  )
}
function Profile() {
  const { session, role, toast } = useApp()
  return (
    <>
      <Card title={session.actor.name} icon={Users}>
        <div className="formPad stack">
          <p>
            {session.actor.email} · {cap(session.actor.role === 'owner' ? 'Super admin' : role)}
          </p>
          {session.portal ? (
            <>
              <p>
                {session.scope} · {session.events[0].name}
              </p>
              <Btn onClick={() => signOut().catch((e) => toast(e.message, true))}>Sign out</Btn>
            </>
          ) : session.preview ? (
            <p>Private preview with the EventFlow development organizer. Use test details only.</p>
          ) : (
            <a href="/signout-with-chatgpt?return_to=%2F" className="link">
              Sign out
            </a>
          )}
        </div>
      </Card>
      {!session.portal && role === 'exhibitor' && <Management type="team" />}
    </>
  )
}
function Overview() {
  const { go, current, batches, event } = useApp()
  const [day, set] = useState('')
  const data = useData('summary?day=' + day)
  const report = current === 'reports'
  const s = data?.summary
  function exportReport() {
    const link = document.createElement('a')
    const rows = Object.entries(s).map(([k, v]) => cap(k) + ',' + v)
    link.href = URL.createObjectURL(new Blob(['Metric,Count\r\n' + rows.join('\r\n')], { type: 'text/csv' }))
    link.download = 'event-metrics.csv'
    link.click()
    URL.revokeObjectURL(link.href)
  }
  return (
    <>
      <Head title={report ? 'Reports' : 'Overview'} desc={event.name}>
        {report ? (
          <a className="btn" href="/portal#reports">
            Visitor reports <ArrowUpRight />
          </a>
        ) : (
          <Btn icon={ScanLine} onClick={() => go('entry')}>
            Entry counter
          </Btn>
        )}
        {s && (
          <Btn kind="primary" icon={FileDown} onClick={exportReport}>
            Summary CSV
          </Btn>
        )}
      </Head>
      {s ? (
        <>
          <Metrics
            items={{
              Registrations: s.registered,
              WalkIns: s.walkIns,
              Exhibitors: s.exhibitors,
              ActiveStalls: s.activeStalls,
            }}
          />
          <Card
            title="Wristband inventory"
            icon={Ticket}
            action={
              <Btn kind="link" onClick={() => go('inventory')}>
                View inventory <ArrowRight />
              </Btn>
            }
          >
            <div className="formPad">
              <Metrics
                items={{
                  Generated: s.generated,
                  Printed: s.printed,
                  Assigned: s.assigned,
                  Available: s.available,
                  Inactive: s.voidLost,
                }}
              />
            </div>
          </Card>
          <div className="row spread wrap">
            <h2>Attendance & engagement</h2>
            <div className="row">
              <input
                type="date"
                value={day}
                aria-label="Attendance date"
                onChange={(e) => set(e.target.value)}
              />
              {day && <Btn onClick={() => set('')}>Clear</Btn>}
            </div>
          </div>
          <Metrics
            items={{
              Admitted: s.admitted,
              TagAdmissions: s.tagAdmissions,
              ReEntries: s.reentry,
              UniqueLeads: s.leads,
              StallVisits: s.leads + s.repeats,
            }}
          />
          <div className="two charts">
            <Bars title="Hourly admissions · IST" rows={data.footfall} />
            <Bars title="Tag entry by counter" rows={data.counters} />
            <Bars title="Daily attendance" rows={data.days} />
            <Bars title="Leads by stall" rows={data.stalls} />
          </div>
          <Card title="Batch utilization" icon={Printer}>
            <Table
              cols={{
                Batch: 'name',
                Quantity: (b) => fmt(b.qty),
                Assigned: (b) => fmt(b.assigned),
                Usage: (b) => Math.round((b.assigned / b.qty) * 100) + '%',
              }}
              rows={batches}
            />
          </Card>
        </>
      ) : data?.error ? (
        <div className="warn">{data.error}</div>
      ) : (
        <div className="loading" />
      )}
    </>
  )
}
export function Workspace() {
  const { current: c, go, session, event, select, batches } = useApp()
  const [dialog, show] = useState()
  if (c === 'settings') return <Preferences />
  if (c === 'profile') return <Profile />
  if (c === 'events')
    return (
      <>
        <Head title="Events" desc="Select a workspace or manage events in the organizer portal.">
          <a className="btn primary" href="/portal#events">
            Manage events <ArrowUpRight />
          </a>
        </Head>
        {session.events.map((e) => (
          <Card key={e.id} title={e.name} icon={CalendarDays} action={<Badge>{cap(e.status)}</Badge>}>
            <div className="formPad row spread wrap">
              <span>
                {e.starts_on} – {e.ends_on}
              </span>
              <div className="row wrap">
                <a href={'/register/' + e.slug} className="btn">
                  Registration page
                </a>
                <Btn
                  kind="primary"
                  onClick={() => {
                    select(e)
                    go('generate')
                  }}
                >
                  {e.id === event.id ? 'Open workspace' : 'Select event'}
                </Btn>
              </div>
            </div>
          </Card>
        ))}
      </>
    )
  if (c === 'inventory')
    return (
      <>
        <Head title="Tag inventory" desc="Find generated wristbands and manage their lifecycle.">
          <Btn icon={QrCode} kind="primary" onClick={() => go('generate')}>
            Generate tags
          </Btn>
        </Head>
        <List
          type="tags"
          filters={{
            batch: batches.map((b) => [b.id, b.name]),
            status: ['AVAILABLE', 'ASSIGNED', 'VOID', 'LOST', 'REPLACED'],
          }}
          cols={{
            Serial: 'serial',
            Batch: 'batch',
            Category: 'category',
            Status: (r) => (
              <Badge tone={r.status === 'AVAILABLE' ? '' : r.status === 'ASSIGNED' ? 'grey' : 'amber'}>
                {cap(r.status)}
              </Badge>
            ),
            Printed: (r) => (r.printed ? 'Yes' : 'No'),
            Action: (r) =>
              ['AVAILABLE', 'ASSIGNED', 'LOST'].includes(r.status) ? (
                <Btn onClick={() => show({ ...r, status: r.visitor ? 'REPLACED' : 'VOID' })}>Manage</Btn>
              ) : (
                '—'
              ),
          }}
        />
        {dialog && <Edit type="retire" value={dialog} close={() => show(null)} />}
      </>
    )
  if (c === 'registrations')
    return (
      <>
        <Head title="Registrations" desc="Live visitor records from EventFlow.">
          <a className="btn" href="/portal#visitors">
            Manage visitors <ArrowUpRight />
          </a>
          <Btn kind="primary" onClick={() => go('walkin')} icon={Plus}>
            Walk-in
          </Btn>
        </Head>
        <List
          type="visitors"
          cols={{
            Name: 'name',
            Registration: 'id',
            Category: 'category',
            Wristband: (r) => r.serial || 'Unassigned',
            Sharing: (r) => (r.consent ? 'Allowed' : 'Off'),
            Action: (r) =>
              r.revoked ? (
                'Cancelled'
              ) : (
                <Btn onClick={() => show({ ...r, sharing: !!r.consent, visitor: r.id })}>Edit</Btn>
              ),
          }}
        />
        {dialog && <Edit type="consent" value={dialog} close={() => show(null)} />}
      </>
    )
  if (c === 'exhibitors' || c === 'stalls')
    return (
      <>
        <Head title={c === 'stalls' ? 'Stall management' : 'Exhibitors'} desc={event.name}>
          <Btn onClick={() => go('access')} icon={LockKeyhole}>
            Portal access
          </Btn>
          <Btn onClick={() => go('scan')} icon={ScanLine}>
            Lead scanner
          </Btn>
          <Btn kind="primary" onClick={() => go(c === 'stalls' ? 'exhibitors' : 'stalls')}>
            {c === 'stalls' ? 'Exhibitors' : 'Manage stalls'}
          </Btn>
        </Head>
        <Management type={c === 'stalls' ? 'stalls' : 'companies'} />
        <Management type="team" />
      </>
    )
  if (c === 'audit')
    return (
      <>
        <Head title="Audit logs" desc="Smart tag activity, exports and administrator actions." />
        <List
          type="audit"
          cols={{
            Action: 'action',
            Detail: 'detail',
            Operator: 'user',
            'Time (IST)': (r) => date(r.created),
          }}
        />
      </>
    )
  if (c === 'help')
    return (
      <>
        <Head title="Help & support" />
        {[
          [
            'Tag production',
            'Upload approved artwork in Tag templates. Set the physical size and position the QR within its clear space. Configure the sheet and print a sample at actual size. Generate the batch once, then prepare its PDF under Print batches.',
            'templates',
          ],
          [
            'Admission',
            'Scan the emailed ticket first, then the wristband. Confirm consent and assignment. For lost bands, ask an administrator to replace the serial in Tag inventory.',
            'entry',
          ],
          [
            'Exhibitors',
            'Use Portal access to approve stall requests or issue private setup links for stalls and entry staff. Each stall sees its own leads. A repeat scan adds a visit.',
            'exhibitors',
          ],
          [
            'Camera access',
            'Use HTTPS and allow camera access in browser settings. A USB scanner or QR image also works. Only confirmed server responses mean the action succeeded.',
            'scan',
          ],
        ].map(([title, text, k]) => (
          <Card
            title={title}
            key={k}
            action={
              <Btn kind="link" onClick={() => go(k)}>
                Open <ArrowRight />
              </Btn>
            }
          >
            <p className="formPad">{text}</p>
          </Card>
        ))}
      </>
    )
  return <Overview />
}
