import React, { useEffect, useState } from 'react'
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  Inbox,
  KeyRound,
  Plus,
  RefreshCw,
  ScanLine,
  Store,
  UserRoundPlus,
  Users,
} from 'lucide-react'
import { useApp, Btn, Head, Table, Card, Field, Badge, Select, Modal, cap, date } from './ui'
function link(kind, slug) {
  return location.origin + '/' + kind + '/' + encodeURIComponent(slug)
}
function CopyLink({ href }) {
  const [copied, set] = useState(false),
    [manual, show] = useState(false)
  return (
    <>
      <Btn
        icon={copied ? Check : Copy}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(href)
            set(true)
            setTimeout(() => set(false), 2000)
          } catch {
            show(true)
          }
        }}
      >
        {copied ? 'Copied' : 'Copy link'}
      </Btn>
      {manual && (
        <input
          readOnly
          aria-label="Select and copy link"
          autoFocus
          onFocus={(e) => e.target.select()}
          value={href}
        />
      )}
    </>
  )
}
function PortalLinks() {
  const { event, session } = useApp()
  const stall = link('stalls', event.slug)
  return (
    <>
      <div className="portalLinks">
        {[
          [
            UserRoundPlus,
            'Stall registration',
            'Exhibitors can request a login for their stall.',
            stall + '/register',
          ],
          [Store, 'Stall sign-in', 'Scan visitor wristbands and follow up with leads.', stall],
          [
            ScanLine,
            'Entry counter',
            'Verify tickets, register walk-ins and assign wristbands.',
            link('entry', event.slug),
          ],
        ].map(([Icon, title, text, href]) => (
          <div className="card stack" key={title}>
            <div className="portalGlyph">
              <Icon />
            </div>
            <div>
              <h2>{title}</h2>
              <p>{text}</p>
            </div>
            <div className="row wrap spread">
              <CopyLink href={href} />
              <a className="link row" href={href} target="_blank" rel="noopener noreferrer">
                Open
                <ArrowUpRight />
              </a>
            </div>
          </div>
        ))}
      </div>
      {session.preview && (
        <div className="notice">
          Private preview · Open these links in separate tabs to test with dummy data. Only you can open this
          preview.
        </div>
      )}
      {!['published', 'active'].includes(event.status) && (
        <div className="warn">The portals open when the event is published or active.</div>
      )}
    </>
  )
}
function AccessForm({ task, close, send, busy }) {
  const { stalls, companies } = useApp()
  const { action, a, kind } = task,
    request = action === 'approve',
    operator = kind === 'entry'
  const available = stalls.filter((s) => s.companyActive && s.active)
  const matched = available.find((s) => s.number.toLowerCase() === a?.requestedNumber?.toLowerCase())
  const companyMatch = companies.find(
    (c) => c.active && c.name.toLowerCase() === a?.companyName?.toLowerCase()
  )
  const [stall, pick] = useState(matched?.id || (request || !available.length ? 'new' : '')),
    [company, choose] = useState(companyMatch?.id || 'new')
  const titles = {
    invite: operator ? 'Add counter login' : 'Add stall login',
    approve: 'Review stall request',
    decline: 'Decline request?',
    reset: 'Replace setup link?',
    revoke: 'Revoke login?',
  }
  const buttons = {
    invite: 'Create setup link',
    approve: 'Approve & create link',
    decline: 'Decline request',
    reset: 'Create new link',
    revoke: 'Revoke login',
  }
  const danger = ['decline', 'revoke'].includes(action)
  const form = request || action === 'invite'
  return (
    <Modal
      title={titles[action]}
      close={close}
      footer={
        <>
          <Btn onClick={close} disabled={busy}>
            Cancel
          </Btn>
          <Btn type="submit" kind={danger ? 'danger' : 'primary'} form="accessForm" busy={busy}>
            {buttons[action]}
          </Btn>
        </>
      }
    >
      <form
        id="accessForm"
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          send({
            action,
            kind,
            id: a?.id,
            ...Object.fromEntries(new FormData(e.currentTarget)),
            stall: stall === 'new' ? undefined : stall,
            company: company === 'new' ? undefined : company,
          })
        }}
      >
        {a && (
          <div className="accessSummary">
            <b>{a.name}</b>
            <p>
              {a.email} {a.phone && ' · ' + a.phone}
            </p>
            <p>{a.counter || (a.company || a.companyName) + ' · Stall ' + (a.number || a.requestedNumber)}</p>
          </div>
        )}
        {action === 'invite' && (
          <>
            <Field label="Full name" name="name" required maxLength={110} />
            <Field label="Login email" name="email" type="email" required maxLength={254} />
          </>
        )}
        {form &&
          (operator ? (
            <Field
              label="Counter name"
              name="counter"
              required
              maxLength={110}
              placeholder="Main entry"
              hint="Admissions will be recorded against this counter."
            />
          ) : (
            <>
              <Select
                value={stall}
                onChange={pick}
                label="Assign stall"
                required
                options={[
                  ['', 'Choose a stall'],
                  ['new', 'Create a new stall'],
                  ...available.map((s) => [s.id, s.number + ' · ' + s.name]),
                ]}
              />
              {stall === 'new' && (
                <>
                  <Select
                    value={company}
                    onChange={choose}
                    label="Exhibitor"
                    options={[
                      ['new', 'Create a new exhibitor'],
                      ...companies.filter((c) => c.active).map((c) => [c.id, c.name]),
                    ]}
                  />
                  {company === 'new' && (
                    <Field
                      label="Company name"
                      name="companyName"
                      defaultValue={a?.companyName}
                      required
                      maxLength={110}
                    />
                  )}
                  <Field
                    label="Stall number"
                    name="number"
                    defaultValue={a?.requestedNumber}
                    maxLength={110}
                    required
                    placeholder="A-024"
                  />
                </>
              )}
              <div className={request ? 'warn' : 'notice'}>
                Verify the booking and contact before granting access. This login can view and export leads
                for the selected stall.
              </div>
            </>
          ))}
        {action === 'reset' && (
          <p>
            The old setup link, password and current sessions will stop working. Give this person the new link
            to sign in again.
          </p>
        )}
        {action === 'revoke' && (
          <p>
            This will sign the user out and remove their access. Their existing records will remain in
            EventFlow.
          </p>
        )}
        {action === 'decline' && (
          <p>This request will be closed. The exhibitor can submit a new request later.</p>
        )}
      </form>
    </Modal>
  )
}
export function Access() {
  const { event, call, refresh, toast } = useApp()
  const [accounts, set] = useState(),
    [error, fail] = useState(''),
    [task, show] = useState(null),
    [invite, issue] = useState(null),
    [busy, wait] = useState(false)
  async function load() {
    try {
      const r = await call('portals')
      set(r.accounts)
      fail('')
    } catch (e) {
      fail(e.message)
    }
  }
  useEffect(() => {
    load()
    window.addEventListener('focus', load)
    const id = setInterval(() => {
      if (!document.hidden) load()
    }, 30000)
    return () => {
      window.removeEventListener('focus', load)
      clearInterval(id)
    }
  }, [])
  async function send(data) {
    if (busy) return
    wait(true)
    try {
      const result = await call('portals', data)
      show(null)
      if (result.code) issue({ ...result, href: link(result.kind, event.slug) + '#setup=' + result.code })
      else toast(data.action === 'decline' ? 'Request declined' : 'Access revoked')
      load()
      refresh(true).catch((e) => toast(e.message, true))
    } catch (e) {
      toast(e.message, true)
    } finally {
      wait(false)
    }
  }
  const open = (action, a, kind = a?.kind) => {
    toast('')
    show({ action, a, kind })
  }
  const pending = accounts?.filter((a) => a.status === 'pending')
  return (
    <>
      <Head title="Portal access" desc={event.name}>
        <Btn icon={Plus} onClick={() => open('invite', null, 'entry')}>
          Add counter login
        </Btn>
        <Btn kind="primary" icon={Plus} onClick={() => open('invite', null, 'stalls')}>
          Add stall login
        </Btn>
      </Head>
      <PortalLinks />
      {error && (
        <p role="alert" className="warn">
          {error}
        </p>
      )}
      <Card
        icon={Inbox}
        title={'Stall requests' + (pending?.length ? ' (' + pending.length + ')' : '')}
        action={
          <Btn kind="link" icon={RefreshCw} onClick={load}>
            Refresh
          </Btn>
        }
      >
        {pending?.length === 0 ? (
          <p className="formPad">
            No pending requests. New submissions from the stall registration link will appear here.
          </p>
        ) : (
          <Table
            rows={pending}
            cols={{
              Exhibitor: (a) => (
                <>
                  <b>{a.companyName}</b>
                  <p>{a.name}</p>
                </>
              ),
              Stall: 'requestedNumber',
              Contact: (a) => (
                <>
                  {a.email}
                  <p>{a.phone}</p>
                </>
              ),
              Received: (a) => date(a.created),
              Action: (a) => (
                <div className="row">
                  <Btn onClick={() => open('approve', a)}>Review</Btn>
                  <Btn kind="link" onClick={() => open('decline', a)}>
                    Decline
                  </Btn>
                </div>
              ),
            }}
          />
        )}
      </Card>
      <Card icon={Users} title="Portal logins">
        <Table
          rows={accounts?.filter((a) => a.status !== 'pending')}
          empty="Add a stall or counter login to create a private setup link."
          cols={{
            User: (a) => (
              <>
                <b>{a.name}</b>
                <p>{a.email}</p>
              </>
            ),
            Portal: (a) => (a.kind === 'entry' ? 'Entry counter' : 'Stall'),
            Assignment: (a) =>
              a.counter || (
                <>
                  {a.company}
                  <p>Stall {a.number}</p>
                </>
              ),
            Status: (a) => {
              const expired = a.status === 'invited' && a.expires < Date.now(),
                inactive = a.kind === 'stalls' && !a.enabled
              return (
                <Badge tone={inactive || expired ? 'grey' : a.status === 'invited' ? 'amber' : ''}>
                  {inactive ? 'Inactive' : expired ? 'Expired' : cap(a.status)}
                </Badge>
              )
            },
            Action: (a) => (
              <div className="row">
                <Btn icon={KeyRound} onClick={() => open('reset', a)}>
                  {a.status === 'active' ? 'Reset' : 'New link'}
                </Btn>
                <Btn kind="link" onClick={() => open('revoke', a)}>
                  Revoke
                </Btn>
              </div>
            ),
          }}
        />
      </Card>
      {task && (
        <AccessForm
          task={task}
          busy={busy}
          close={() => {
            if (!busy) {
              show(null)
              toast('')
            }
          }}
          send={send}
        />
      )}
      {invite && (
        <Modal
          title="Private setup link"
          close={() => issue(null)}
          footer={
            <Btn kind="primary" onClick={() => issue(null)}>
              Done
            </Btn>
          }
        >
          <h3 className="row">
            <CheckCircle2 />
            {invite.kind === 'entry' ? 'Entry counter · ' : 'Stall '}
            {invite.scope}
          </h3>
          <p>
            Give this link only to <b>{invite.email}</b>. They’ll set their password when they open it. No
            email has been sent.
          </p>
          <Field label="One-time link" readOnly value={invite.href} onFocus={(e) => e.target.select()} />
          <div className="row wrap spread">
            <CopyLink href={invite.href} />
            <a className="link row" href={invite.href} target="_blank" rel="noopener noreferrer">
              Open setup
              <ArrowUpRight />
            </a>
          </div>
          <p className="notice">
            Copy the link before closing. It works once and expires in 48 hours. Use New link to replace it.
          </p>
        </Modal>
      )}
    </>
  )
}
