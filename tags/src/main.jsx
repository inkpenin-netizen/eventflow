import React, { useEffect, useState, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Bell,
  ChevronDown,
  ChevronRight,
  LayoutDashboard,
  CalendarDays,
  Users,
  PanelsTopLeft,
  QrCode,
  Printer,
  Tags,
  ScanLine,
  Building2,
  Store,
  ChartColumn,
  FileText,
  ScrollText,
  Settings,
  PanelLeft,
  Menu,
  X,
  CheckCircle2,
  AlertCircle,
  UserRoundPlus,
  History,
  Contact,
  UserCircle2,
  ArrowUpRight,
  HelpCircle,
  LogOut,
  KeyRound,
} from 'lucide-react'
import { Context, api, Btn, cx, Empty, date } from './ui'
import { Generation, Templates, Batches } from './studio'
import { Workspace } from './workspace'
import { Entry, Leads, Scanner } from './operations'
import { apiRoot, portal, signOut } from './portalAuth'
import { PortalGate } from './portal'
import { Access } from './access'
import './style.css'
import './portals.css'
const nav = [
  [
    'Workspace',
    [
      ['overview', 'Overview', LayoutDashboard],
      ['events', 'Events', CalendarDays],
      ['registrations', 'Registrations', Users],
    ],
  ],
  [
    'Smart tags',
    [
      ['templates', 'Tag templates', PanelsTopLeft],
      ['generate', 'QR generation', QrCode],
      ['batches', 'Print batches', Printer],
      ['inventory', 'Tag inventory', Tags],
    ],
  ],
  [
    'Operations',
    [
      ['entry', 'Entry counters', ScanLine],
      ['exhibitors', 'Exhibitors', Building2],
      ['stalls', 'Stall management', Store],
      ['access', 'Portal access', KeyRound],
      ['leads', 'Lead analytics', ChartColumn],
    ],
  ],
  [
    'Insights',
    [
      ['reports', 'Reports', FileText],
      ['audit', 'Audit logs', ScrollText],
    ],
  ],
]
const operator = [
  ['entry', 'Scan', ScanLine],
  ['walkin', 'Walk-in', UserRoundPlus],
  ['history', 'History', History],
  ['profile', 'Profile', UserCircle2],
]
const exhibitor = [
  ['leads', 'Home', LayoutDashboard],
  ['scan', 'Scan', ScanLine],
  ['contacts', 'Leads', Contact],
  ['profile', 'Profile', UserCircle2],
]
const screens = {
  access: Access,
  generate: Generation,
  templates: Templates,
  batches: Batches,
  entry: Entry,
  walkin: Entry,
  history: Entry,
  leads: Leads,
  contacts: Leads,
  scan: Scanner,
}
const roles = {
  admin: 'Administrator',
  operator: 'Entry operator',
  staff: 'Stall staff',
  exhibitor: 'Exhibitor admin',
}
function App() {
  const [session, sessionSet] = useState(),
    [data, set] = useState(),
    [page, route] = useState(location.hash.slice(1)),
    [eid, sel] = useState(''),
    [fatal, fail] = useState(''),
    [message, msg] = useState(null),
    [menu, open] = useState(''),
    [collapsed, collapse] = useState(false),
    [version, inc] = useState(0)
  const timer = useRef(null),
    active = useRef(null),
    busy = useRef(false)
  const toast = (text, error = false) => {
    clearTimeout(timer.current)
    if (!text) return msg(null)
    msg({ text, error })
    timer.current = setTimeout(() => msg(null), error ? 7500 : 3200)
  }
  const select = (e, reset = true) => {
    if (e.id !== active.current) {
      set(null)
      active.current = e.id
      sel(e.id)
      if (!portal) localStorage.setItem('eventflow-event', e.slug)
      if (reset) location.hash = ''
    }
    open('')
  }
  useEffect(() => {
    const hash = () => {
      route(location.hash.slice(1))
      open('')
      msg(null)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', hash)
    api('session')
      .then((s) => {
        sessionSet(s)
        if (!s.events.length) fail('Ask your organizer to grant access to an event.')
        else
          select(
            s.events.find((e) => e.slug === localStorage.getItem('eventflow-event')) || s.events[0],
            false
          )
      })
      .catch((e) => fail(e.message))
    return () => window.removeEventListener('hashchange', hash)
  }, [])
  const call = (p, b, blob) => api(p, b, eid, blob)
  const refresh = async (silent = false) => {
    const d = await call('state')
    if (active.current === eid) {
      set(d)
      if (!silent) inc((v) => v + 1)
    }
  }
  const act = async (fn, feedback) => {
    if (busy.current) return
    busy.current = true
    msg(null)
    try {
      const result = await fn()
      await refresh()
      const text = typeof feedback === 'function' ? feedback(result) : feedback
      if (text) toast(text)
      return result
    } catch (e) {
      toast(e.message, true)
    } finally {
      busy.current = false
    }
  }
  useEffect(() => {
    if (eid) refresh().catch((e) => fail(e.message))
  }, [eid])
  const running = data?.jobs?.some((j) => ['QUEUED', 'PROCESSING'].includes(j.status))
  useEffect(() => {
    if (running) {
      const i = setInterval(() => refresh(true).catch(() => {}), 1300)
      return () => clearInterval(i)
    }
  }, [running, eid])
  if (fatal)
    return (
      <main className="gate">
        <Empty title={fatal}>
          <Btn onClick={() => location.reload()}>Retry</Btn>
          {!portal && (
            <a className="link" href="/portal">
              Open EventFlow
            </a>
          )}
        </Empty>
      </main>
    )
  if (!data || !session)
    return (
      <div className="gate">
        <div className="loading" />
      </div>
    )
  const { role, event } = data,
    admin = role === 'admin',
    actor = session.actor
  const ops = role === 'operator' ? operator : exhibitor
  const list = admin ? nav : [['Portal', ops]]
  const bottom = admin
    ? [
        ['settings', 'Settings', Settings],
        ['help', 'Help & support', HelpCircle],
      ]
    : []
  const found = [
    ...list.flatMap((g) => g[1]),
    ...bottom,
    ['walkin', 'Walk-in', UserRoundPlus],
    ['history', 'History', History],
    ['scan', 'Scan', ScanLine],
    ['contacts', 'Leads', Contact],
  ].find((x) => x[0] === page)
  const chosen = found && (admin || ops.some((x) => x[0] === page)) ? found : admin ? nav[1][1][1] : ops[0]
  const current = chosen[0],
    Page = screens[current] || Workspace
  const go = (key) => {
    location.hash = key
    open('')
  }
  const group = list.find((g) => g[1].includes(chosen))?.[0] || 'EventFlow'
  const toggle = (k) => open(menu === k ? '' : k)
  const url = (p) => apiRoot + p + (p.includes('?') ? '&' : '?') + 'event=' + encodeURIComponent(eid)
  const navItem = ([id, label, I]) => (
    <a
      key={id}
      title={label}
      href={'#' + id}
      className={cx('navItem', current === id && 'active')}
      onClick={() => open('')}
    >
      <I />
      <span>{label}</span>
      {id === 'batches' && running && <i className="dot" />}
    </a>
  )
  return (
    <Context.Provider
      value={{
        ...data,
        session,
        admin,
        current,
        go,
        call,
        url,
        toast,
        act,
        refresh,
        version,
        select,
        error: message?.error ? message.text : null,
      }}
    >
      <div className={cx('layout', menu === 'side' && 'show', collapsed && 'compact', !admin && 'kiosk')}>
        {menu && <div className="backdrop" onClick={() => open('')} />}
        <aside>
          <a className="brand" href={admin ? '#generate' : '#'}>
            <img src="/assets/eventflow.svg" alt="" />
            <strong>EventFlow</strong>
          </a>
          <nav>
            {list.map(([group, items]) => (
              <section key={group}>
                <h4>{group}</h4>
                {items.map(navItem)}
              </section>
            ))}
          </nav>
          <div className="sideBottom">{bottom.map(navItem)}</div>
          <button className="user" onClick={() => go(admin ? 'settings' : 'profile')} title={actor.name}>
            <span className="avatar">
              {actor.name
                .split(' ')
                .map((n) => n[0])
                .join('')
                .slice(0, 2)
                .toUpperCase()}
            </span>
            <span>
              <b>{actor.name}</b>
              <small>{session.owner ? 'Super Admin' : roles[role]}</small>
            </span>
            <ChevronRight />
          </button>
        </aside>
        <div className="body">
          <div className="top">
            <div className="crumb">
              <Btn
                icon={PanelLeft}
                className="desktop"
                kind="flat"
                aria-label="Toggle sidebar"
                onClick={() => collapse(!collapsed)}
              />
              <Btn
                icon={Menu}
                className="mobile"
                kind="flat"
                aria-label="Menu"
                onClick={() => open('side')}
              />
              <span className="rule" />
              <span>{group}</span>
              <ChevronRight />
              <b>{chosen[1]}</b>
            </div>
            <div className="row controls">
              {session.portal ? (
                <>
                  <strong className="portalScope">{session.scope}</strong>
                  <Btn
                    kind="flat"
                    icon={LogOut}
                    aria-label="Sign out"
                    title="Sign out"
                    onClick={() => signOut().catch((e) => toast(e.message, true))}
                  />
                </>
              ) : (
                <>
                  <div className="anchor">
                    <button className="eventPicker" onClick={() => toggle('events')}>
                      <CalendarDays />
                      <span>{event.name}</span>
                      <ChevronDown />
                    </button>
                    {menu === 'events' && (
                      <div className="pop">
                        <h3>Select event</h3>
                        {session.events.map((e) => (
                          <button key={e.id} onClick={() => select(e)}>
                            {e.name}
                            {e.id === eid && <CheckCircle2 />}
                          </button>
                        ))}
                        {admin && (
                          <a href="#events" onClick={() => open('')}>
                            Manage events
                            <ArrowUpRight />
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                  {admin && (
                    <>
                      <span className="rule" />
                      <div className="anchor">
                        <Btn
                          icon={Bell}
                          kind="flat"
                          aria-label="Recent activity"
                          onClick={() => toggle('updates')}
                        />
                        {running && <i className="dot" />}
                        {menu === 'updates' && (
                          <div className="pop updates">
                            <h3>Recent activity</h3>
                            {!data.recent.length && <p>No activity yet</p>}
                            {data.recent.map((a) => (
                              <div key={a.id}>
                                {a.action}
                                <small>
                                  {a.detail} · {date(a.created)}
                                </small>
                              </div>
                            ))}
                            <a href="#audit" onClick={() => open('')}>
                              View audit logs <ChevronRight />
                            </a>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </>
              )}
            </div>
          </div>
          <main key={eid + current}>
            <Page />
          </main>
        </div>
        {!admin && <div className="bottomNav">{ops.map(navItem)}</div>}
        {message && (
          <div className={cx('toast', message.error && 'failure')} role="status">
            {message.error ? <AlertCircle /> : <CheckCircle2 />}
            {message.text}
            <button aria-label="Dismiss" onClick={() => msg(null)}>
              <X />
            </button>
          </div>
        )}
      </div>
    </Context.Provider>
  )
}
createRoot(document.getElementById('root')).render(
  portal ? (
    <PortalGate>
      <App />
    </PortalGate>
  ) : (
    <App />
  )
)
