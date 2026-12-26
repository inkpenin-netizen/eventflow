import React, { useEffect, useRef, useState, useContext, createContext } from 'react'
import { ChevronDown, X, LoaderCircle, Search, ChevronLeft, ChevronRight, Inbox } from 'lucide-react'
import { apiRoot, portal, returnToPortal } from './portalAuth'
import { fmt } from '../shared'
export const Context = createContext(null),
  useApp = () => useContext(Context)
export const cx = (...a) => a.filter(Boolean).join(' ')
export const date = (s) =>
  s
    ? new Date(s.includes('T') ? s : s.replace(' ', 'T') + 'Z').toLocaleString('en-GB', {
        timeZone: 'Asia/Kolkata',
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—'
export const cap = (s) =>
  String(s || '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replaceAll('_', ' ')
    .toLowerCase()
    .replace(/^./, (a) => a.toUpperCase())
export async function api(path, body, event, blob = false) {
  let form = body instanceof FormData
  const key = crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-')
  const send = () =>
    fetch(apiRoot + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        ...(event ? { 'X-Event-ID': event } : {}),
        ...(body ? { 'Idempotency-Key': key, ...(!form ? { 'Content-Type': 'application/json' } : {}) } : {}),
      },
      body: form ? body : JSON.stringify(body),
    })
  let r
  try {
    r = await send()
  } catch {
    if (form || blob || (path === 'portals' && body) || navigator.onLine === false)
      throw Error('Connection interrupted. Check your connection and verify the record before retrying.')
    await new Promise((resolve) => setTimeout(resolve, 500))
    try {
      r = await send()
    } catch {
      throw Error('No confirmation received. Check the record before retrying.')
    }
  }
  if (portal && r.status === 401) returnToPortal()
  if (!r.ok) throw Error((await r.json().catch(() => null))?.error || 'Connection failed. Retry when online.')
  return blob ? r.blob() : r.json()
}
export function Btn({ icon: Icon, children, kind = '', className = '', busy = false, ...p }) {
  return (
    <button
      type="button"
      {...p}
      className={cx('btn', kind, !children && 'icon', className)}
      disabled={busy || p.disabled}
    >
      {busy ? <LoaderCircle className="spin" /> : Icon && <Icon />}
      {children}
    </button>
  )
}
export function Head({ title, desc, children }) {
  return (
    <header className="heading">
      <div>
        <h1>{title}</h1>
        {desc && <p>{desc}</p>}
      </div>
      {children && <div className="actions">{children}</div>}
    </header>
  )
}
export function Card({ title, icon: Icon, action, children, className = '' }) {
  return (
    <section className={'card ' + className}>
      {title && (
        <div className="cardHead">
          <h2>
            {Icon && <Icon />}
            {title}
          </h2>
          {action}
        </div>
      )}
      {children}
    </section>
  )
}
export function Badge({ children, tone = '' }) {
  return <span className={cx('badge', tone)}>{children}</span>
}
export function Field({ label, hint, children, className = '', ...p }) {
  return (
    <label className={cx('field', className)}>
      {label && <span>{label}</span>}
      {children || <input {...p} />}
      {hint && <small>{hint}</small>}
    </label>
  )
}
export function Num({ label, value, onChange, min = 0, step = 'any', ...p }) {
  return (
    <Field
      label={label}
      type="number"
      step={step}
      min={min}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))}
      {...p}
    />
  )
}
export function Select({ options, label, icon: Icon, value, onChange, children, ...p }) {
  const input = (
    <div className={cx('select', Icon && 'hasIcon')}>
      {Icon && <Icon />}
      <select {...p} value={value} onChange={(e) => onChange(e.target.value)}>
        {options?.map((o) =>
          Array.isArray(o) ? (
            <option key={o[0]} value={o[0]}>
              {o[1]}
            </option>
          ) : (
            <option key={o}>{o}</option>
          )
        )}
        {children}
      </select>
      <ChevronDown />
    </div>
  )
  return label ? <Field label={label}>{input}</Field> : input
}
export function Check({ children, value, onChange, ...p }) {
  return (
    <label className="check">
      <input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} {...p} />
      {children}
    </label>
  )
}
export function Modal({ title, close, children, footer, wide = false }) {
  const ref = useRef()
  useEffect(() => {
    const d = ref.current
    d.showModal()
    return () => d.close()
  }, [])
  const app = useApp()
  return (
    <dialog
      className={wide ? 'wide' : ''}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="inside">
        <div className="dialogHead">
          <h2>{title}</h2>
          <Btn kind="flat" icon={X} aria-label="Close" onClick={close} />
        </div>
        <div className="dialogBody">{children}</div>
        {app?.error && (
          <div role="alert" className="warn">
            {app.error}
          </div>
        )}
        {footer && <div className="dialogFoot">{footer}</div>}
      </div>
    </dialog>
  )
}
export function Empty({ title, children }) {
  return (
    <div className="empty">
      <Inbox />
      <h3>{title}</h3>
      {children}
    </div>
  )
}
export function Metrics({ items }) {
  return (
    <div className="metrics">
      {Object.entries(items).map(([key, n]) => (
        <div key={key}>
          <span>{cap(key)}</span>
          <b>{fmt(n || 0)}</b>
        </div>
      ))}
    </div>
  )
}
export function useData(path, key = '') {
  const { call, version } = useApp(),
    [data, set] = useState()
  useEffect(() => {
    let live = true
    if (path)
      call(path)
        .then((v) => live && set(v))
        .catch((e) => live && set({ error: e.message }))
    return () => {
      live = false
    }
  }, [path, key, version])
  return data
}
export function Table({ cols, rows, empty = 'No records yet' }) {
  if (!rows) return <div className="loading" />
  if (!rows.length) return <Empty title={empty} />
  return (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            {Object.keys(cols).map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={row.id ?? i}>
              {Object.entries(cols).map(([h, render]) => (
                <td key={h} data-label={h}>
                  {typeof render === 'function' ? render(row) : row[render] || '—'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
export function List({
  type,
  cols,
  filters = {},
  tools,
  params = {},
  empty,
  exportable = true,
  customExport,
  detail,
}) {
  const { url } = useApp()
  const [query, set] = useState({}),
    [page, go] = useState(0)
  const update = (key, value) => {
    set({ ...query, [key]: value })
    go(0)
  }
  const path = 'list?' + new URLSearchParams({ type, page, ...query, ...params })
  const data = useData(path)
  return (
    <Card>
      <div className="tools">
        <label className="search">
          <Search />
          <input
            aria-label="Search"
            placeholder={'Search ' + (type === 'visitors' ? 'registrations' : type) + '…'}
            value={query.q || ''}
            onChange={(e) => update('q', e.target.value)}
          />
        </label>
        {Object.entries(filters).map(([k, a]) =>
          k === 'day' ? (
            <input
              aria-label="Filter date"
              key={k}
              type="date"
              value={query[k] || ''}
              onChange={(e) => update(k, e.target.value)}
            />
          ) : (
            <Select
              aria-label={k}
              key={k}
              value={query[k] || ''}
              options={[['', cap(k)], ...a]}
              onChange={(v) => update(k, v)}
            />
          )
        )}
        {tools}
        {exportable &&
          (customExport ? (
            customExport(path)
          ) : (
            <div className="row">
              {['csv', 'xlsx'].map((f) => (
                <a className="btn" key={f} href={url(path + '&format=' + f)}>
                  {f.toUpperCase()}
                </a>
              ))}
            </div>
          ))}
      </div>
      {data?.error ? (
        <p className="warn">{data.error}</p>
      ) : (
        <Table cols={cols} rows={data?.rows} empty={empty} />
      )}
      {data?.n > 0 && (
        <div className="pager">
          <span>{fmt(data.n)} records</span>
          <div className="row">
            <Btn icon={ChevronLeft} aria-label="Previous" disabled={!page} onClick={() => go(page - 1)} />
            {page + 1} / {Math.ceil(data.n / 12)}
            <Btn
              icon={ChevronRight}
              aria-label="Next"
              disabled={(page + 1) * 12 >= data.n}
              onClick={() => go(page + 1)}
            />
          </div>
        </div>
      )}
      {detail}
    </Card>
  )
}
