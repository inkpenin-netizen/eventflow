import React, { useMemo, useRef, useState, useEffect } from 'react'
import QRCode from 'qrcode'
import {
  Layers,
  Settings2,
  ScanLine,
  Printer,
  QrCode,
  History,
  Pencil,
  Maximize2,
  Minus,
  Plus,
  ChevronDown,
  ChevronRight,
  Image as Picture,
  Download,
  Grid2X2,
  ZoomIn,
  ZoomOut,
  Upload,
  Undo2,
  Redo2,
  Copy,
  FileText,
  ArrowRight,
  Check,
  LockKeyhole,
  LayoutTemplate,
  SlidersHorizontal,
  RefreshCw,
  Eye,
  Info,
  Ticket,
  FileDown,
  Expand,
  SquareDashed,
  Scaling,
} from 'lucide-react'
import {
  Btn,
  Head,
  Card,
  Field,
  Select,
  Num,
  Modal,
  Check as Tick,
  Badge,
  Empty,
  Table,
  useApp,
  date,
  cap,
  cx,
  List,
} from './ui'
import { fmt, paperDefaults, initial, layout, artwork, validateTag, caption, categories } from '../shared'
const modules = QRCode.create('SAMPLE-UNASSIGNABLE-000000000001', { errorCorrectionLevel: 'M' }).modules
const qrPath = Array.from(modules.data, (on, i) =>
  on ? 'M' + ((i % modules.size) + 4) + ' ' + (Math.floor(i / modules.size) + 4) + 'h1v1h-1z' : ''
).join('')
const pct = (n, d) => (n / d) * 100 + '%'
export const latest = (ts) =>
  ts.filter((t) => !ts.some((other) => other.parent === (t.parent || t.id) && other.version > t.version))
function Tag({ t, edit, measure = false, sample = {}, showGrid = false }) {
  const { url } = useApp()
  const ref = useRef(),
    drag = useRef()
  const c = t.config,
    a = artwork(c)
  const { w, h, x, y, size } = c
  const start = (e) => {
    if (!edit) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = {
      x: e.clientX,
      y: e.clientY,
      c,
      scale: w / ref.current.getBoundingClientRect().width,
      resize: e.target.closest('.handle'),
    }
  }
  const move = (e) => {
    if (!drag.current || !edit) return
    const d = drag.current,
      dx = (e.clientX - d.x) * d.scale,
      dy = (e.clientY - d.y) * d.scale
    const clamp = (n, min, max) => Number(Math.max(min, Math.min(n, max)).toFixed(2))
    edit(
      d.resize
        ? { ...c, size: clamp(d.c.size + Math.max(dx, dy), 4, Math.min(w - x, h - y)) }
        : { ...c, x: clamp(d.c.x + dx, 0, w - size), y: clamp(d.c.y + dy, 0, h - size) },
      true
    )
  }
  if (!w || !h) return <p>Enter physical dimensions</p>
  return (
    <div
      className={cx('tag', edit && 'editing')}
      ref={ref}
      style={{
        aspectRatio: w + '/' + h,
        containerType: 'inline-size',
        width: 'min(100%, ' + (w / h) * 320 + 'px)',
      }}
    >
      <img
        draggable="false"
        alt={t.name || 'Pass artwork'}
        src={url('art/' + t.art)}
        style={{ width: pct(a.w, w), height: pct(a.h, h), left: pct(a.x, w), top: pct(a.y, h) }}
      />
      {showGrid && (
        <div
          className="gridLines"
          style={{
            backgroundSize: pct(5, w) + ' ' + pct(5, h),
            outlineOffset: (-c.safe / w) * ref.current?.offsetWidth,
          }}
        />
      )}
      <div
        className="caption"
        style={{ top: pct(c.ty, h), left: pct(c.tx, w), fontSize: (c.font / w) * 100 + 'cqw' }}
      >
        {caption(c, { name: 'Sample name', company: 'Company', category: t.category, ...sample })}
      </div>
      <div
        className="qrBox"
        onPointerDown={start}
        onPointerMove={move}
        onLostPointerCapture={() => {
          if (drag.current) edit(c)
          drag.current = null
        }}
        style={{ left: pct(x, w), top: pct(y, h), width: pct(size, w), height: pct(size, h) }}
      >
        <svg
          viewBox={'0 0 ' + (modules.size + 8) + ' ' + (modules.size + 8)}
          role="img"
          aria-label="Sample QR code"
          shapeRendering="crispEdges"
        >
          <path d={qrPath} />
        </svg>
        {edit && <span className="handle" />}
      </div>
      {measure && (
        <>
          <div className="ruler">
            <i />
            {w} mm
            <i />
          </div>
          <div className="ruler vertical">
            <i />
            {h} mm
            <i />
          </div>
        </>
      )}
    </div>
  )
}
function Sheet({ t, p, qty, page = 1, small = false }) {
  const l = layout(t.config, p, qty)
  if (!l.count || l.count > 1500) return <div className="warn">Check sheet size and margins.</div>
  return (
    <div
      className={cx('paper', small && 'mini')}
      style={{
        aspectRatio: l.W + '/' + l.H,
        width: 'min(100%, ' + (l.W / l.H) * (small ? 164 : 520) + 'px)',
      }}
    >
      {Array.from({ length: Math.max(0, Math.min(l.count, qty - (page - 1) * l.count)) }, (_, i) => (
        <div
          className="cell"
          key={i}
          style={{
            width: pct(t.config.w, l.W),
            height: pct(t.config.h, l.H),
            top: pct(l.oy + Math.floor(i / l.cols) * l.dy, l.H),
            left: pct(l.ox + (i % l.cols) * l.dx + (l.rot ? t.config.h : 0), l.W),
            transform: l.rot ? 'rotate(90deg)' : 'none',
            outline: p.guides ? '0.5px solid #aaa' : undefined,
          }}
        >
          <Tag t={t} />
        </div>
      ))}
    </div>
  )
}
const orient = (p) => (p.landscape ? 'Landscape' : 'Portrait')
function SheetModal({ t, p, qty, close, save }) {
  const [draft, change] = useState(p),
    [last, end] = useState(false)
  const l = layout(t.config, draft, qty)
  const { call, toast } = useApp()
  const set = (k) => (v) => change({ ...draft, [k]: v })
  const sample = async (single) => {
    try {
      const blob = await call('sample', { template: t.id, paper: draft, single }, true),
        a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = single ? 'sample-tag.pdf' : 'sample-sheet.pdf'
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 20000)
    } catch (e) {
      toast(e.message, true)
    }
  }
  return (
    <Modal
      title={save ? 'Configure print layout' : 'Print preview'}
      wide
      close={close}
      footer={
        <>
          <Btn icon={FileDown} onClick={() => sample(true)}>
            Sample tag
          </Btn>
          <Btn icon={Download} onClick={() => sample(false)}>
            Sample sheet
          </Btn>
          {save && (
            <Btn
              kind="primary"
              disabled={!l.count || l.count > 1500}
              onClick={() => {
                save(draft)
                close()
              }}
            >
              Apply layout
            </Btn>
          )}
        </>
      }
    >
      <div className="layoutEditor">
        <div className="stack">
          <div className="sheetBack">
            <Sheet t={t} p={draft} qty={qty} page={last ? l.pages : 1} />
          </div>
          <div className="row spread">
            <small>
              {l.W} × {l.H} mm · {l.cols} columns × {l.rows} rows {l.rot ? '· Rotated' : ''}
            </small>
            {l.pages > 1 && (
              <Btn kind="link" onClick={() => end(!last)}>
                {last ? 'First' : 'Last'} sheet
              </Btn>
            )}
          </div>
          <div className="numbers">
            <div>
              <b>{l.count}</b>Tags / sheet
            </div>
            <div>
              <b>{fmt(l.pages)}</b>Total sheets
            </div>
            <div>
              <b>{l.util}%</b>Utilization
            </div>
          </div>
          <small>
            Sheet {last ? fmt(l.pages) : 1} of {fmt(l.pages)} ·{' '}
            {l.count ? fmt(Math.min(qty, last ? l.last : l.count)) : '0'} tags ·{' '}
            {Math.round((100 - l.util) * 10) / 10}% unused on full sheets. Estimated PDF size ~
            {(0.25 + qty * 0.00031).toFixed(1)} MB.
          </small>
          <p>Sample PDFs use unassignable codes. Print at 100% scale and check a scan before production.</p>
        </div>
        {save && (
          <div className="stack">
            <div className="two">
              <Select
                label="Paper size"
                options={['A3', 'A4', 'A5', 'Custom']}
                value={draft.paper}
                onChange={set('paper')}
              />
              <Select
                label="Orientation"
                options={['Landscape', 'Portrait']}
                value={orient(draft)}
                onChange={(v) => set('landscape')(v === 'Landscape')}
              />
            </div>
            {draft.paper === 'Custom' && (
              <div className="two">
                <Num label="Short edge (mm)" value={draft.cw} onChange={set('cw')} />
                <Num label="Long edge (mm)" value={draft.ch} onChange={set('ch')} />
              </div>
            )}
            <h3>Margins & spacing (mm)</h3>
            <div className="two">
              {Object.entries({
                top: 'Top',
                bottom: 'Bottom',
                left: 'Left',
                right: 'Right',
                gapX: 'Horizontal gap',
                gapY: 'Vertical gap',
                bleed: 'Bleed allowance',
              }).map(([k, label]) => (
                <Num key={k} label={label} value={draft[k]} onChange={set(k)} />
              ))}
            </div>
            {Object.entries({
              auto: 'Auto-rotate for best fit',
              crop: 'Crop marks',
              guides: 'Cutting guides',
            }).map(([k, s]) => (
              <Tick key={k} value={draft[k]} onChange={set(k)}>
                {s}
              </Tick>
            ))}
          </div>
        )}
      </div>
    </Modal>
  )
}
export function Generation() {
  const { event, templates, batches, go, act, toast, call: submit } = useApp()
  const newest = latest(templates)
  const preferred = Number(sessionStorage.getItem('pick-' + event.id))
  const [tid, choose] = useState(templates.find((t) => t.id === preferred)?.id || newest[0]?.id)
  const choices = templates.filter((t) => newest.includes(t) || t.id === tid)
  const t = templates.find((t) => t.id === tid) || choices[0]
  const [paper, config] = useState(paperDefaults),
    [name, setName] = useState('Visitor Batch ' + String(batches.length + 1).padStart(3, '0')),
    [qty, num] = useState(30000),
    [prefix, pref] = useState(event.settings.prefix + '-' + (t?.category || 'VIS').slice(0, 3).toUpperCase()),
    [start, setStart] = useState(null),
    [modal, show] = useState(''),
    [advanced, more] = useState(false),
    [pre, mode] = useState(false),
    [selection, pick] = useState([]),
    [pending, wait] = useState(false)
  if (!t)
    return (
      <>
        <Head title="QR tag generation" />
        <Card>
          <Empty title="Add a tag template to get started">
            <Btn kind="primary" onClick={() => go('templates')}>
              Manage templates
            </Btn>
          </Empty>
        </Card>
      </>
    )
  const first =
    start ?? Math.max(1, ...batches.filter((b) => b.prefix === prefix).map((b) => b.start + b.qty))
  const count = pre ? selection.length : qty,
    l = layout(t.config, paper, count)
  const close = () => show('')
  const generate = async () => {
    wait(true)
    const result = await act(
      () =>
        submit('batches', {
          name,
          template: t.id,
          qty: count,
          prefix,
          start: first,
          paper,
          selection: pre ? selection : [],
        }),
      'Generation queued'
    )
    wait(false)
    if (result) go('batches')
  }
  const changeTemplate = (id) => {
    choose(+id)
    sessionStorage.setItem('pick-' + event.id, id)
    const cat = choices.find((t) => t.id == id)?.category
    pref(event.settings.prefix + '-' + cat.slice(0, 3).toUpperCase())
    pick([])
    setStart(null)
  }
  function confirm() {
    if (
      !name.trim() ||
      !prefix ||
      !Number.isInteger(count) ||
      count < 1 ||
      count > 200000 ||
      !first ||
      !l.count
    ) {
      toast('Enter a batch name, a serial prefix and 1 to 200,000 tags that fit the sheet.', true)
      return
    }
    show('confirm')
  }
  return (
    <>
      <Head title="QR tag generation" desc="Generate unique QR codes and prepare print-ready wristbands.">
        <Btn icon={History} onClick={() => go('batches')}>
          Batch history
        </Btn>
        <Btn kind="primary" icon={QrCode} onClick={confirm}>
          Generate tags
        </Btn>
      </Head>
      <Card
        className="hero"
        title="Tag preview"
        icon={ScanLine}
        action={
          <div className="row">
            <Btn kind="link" icon={Pencil} onClick={() => show('edit')}>
              Edit template
            </Btn>
            <div className="rule" />
            <Btn kind="flat" icon={Maximize2} aria-label="Expand tag preview" onClick={() => show('full')} />
          </div>
        }
      >
        <div className="canvas">
          <Tag t={t} measure sample={{ serial: prefix + '-' + String(first).padStart(6, '0') }} />
        </div>
      </Card>
      <div className="setup">
        <Card title="Batch details" icon={Layers}>
          <div className="formPad stack">
            <Select
              label="Tag template"
              icon={Ticket}
              value={t.id}
              options={choices.map((t) => [t.id, t.name])}
              onChange={changeTemplate}
            />
            <Field
              label="Batch name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={110}
            />
            <div className="two">
              <Field label="Tag quantity">
                <div className="stepper">
                  <Btn
                    icon={Minus}
                    disabled={pre || qty <= 1}
                    aria-label="Decrease quantity"
                    onClick={() => num(Math.max(1, qty - 1))}
                  />
                  <input
                    inputMode="numeric"
                    aria-label="Tag quantity"
                    disabled={pre}
                    value={count !== '' ? fmt(count) : ''}
                    onChange={(e) => {
                      const n = e.target.value.replace(/\D/g, '')
                      num(n ? Math.min(200000, Number(n)) : '')
                    }}
                  />
                  <Btn
                    icon={Plus}
                    aria-label="Increase quantity"
                    disabled={pre || qty >= 200000}
                    onClick={() => num(+qty + 1)}
                  />
                </div>
              </Field>
              <Field
                label="Serial prefix"
                value={prefix}
                maxLength={24}
                onChange={(e) => {
                  pref(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''))
                  setStart(null)
                }}
              />
            </div>
            <button className="advanced" onClick={() => more(!advanced)} aria-expanded={advanced}>
              <Settings2 />
              Advanced options{advanced ? <ChevronDown /> : <ChevronRight />}
            </button>
            {advanced && (
              <>
                <div className="two">
                  <Num label="Starting serial" value={first} min={1} step={1} onChange={setStart} />
                  <Select
                    label="Issuance"
                    options={['Unassigned', 'Pre-assigned']}
                    value={pre ? 'Pre-assigned' : 'Unassigned'}
                    onChange={(v) => mode(v === 'Pre-assigned')}
                  />
                </div>
                {pre && <Btn onClick={() => show('select')}>Choose registrations ({selection.length})</Btn>}
                <small>
                  {t.category} · Version {t.version} · {prefix}-{String(first).padStart(6, '0')}
                </small>
              </>
            )}
          </div>
        </Card>
        <Card
          title="Print layout"
          icon={Printer}
          action={
            <Btn kind="link" icon={SlidersHorizontal} onClick={() => show('layout')}>
              Configure
            </Btn>
          }
        >
          <div className="formPad layoutPad">
            <div className="layoutInfo">
              <button
                aria-label="View print layout"
                className="sheetBack thumb"
                onClick={() => show('sheet')}
              >
                <Sheet t={t} p={paper} qty={count} small />
              </button>
              <div className="specs">
                {Object.entries({
                  'Paper size': paper.paper,
                  Orientation: orient(paper),
                  'Tag size': t.config.w + ' × ' + t.config.h + ' mm',
                  Layout: l.cols + ' × ' + l.rows,
                  'Cutting gap':
                    (paper.gapX === paper.gapY ? paper.gapX : paper.gapX + ' × ' + paper.gapY) + ' mm',
                }).map(([k, v]) => (
                  <div key={k}>
                    <span>{k}</span>
                    <b>{v}</b>
                  </div>
                ))}
              </div>
            </div>
            <div className="numbers">
              <div>
                <b>{fmt(l.count)}</b>Tags per sheet
              </div>
              <div>
                <b>{fmt(l.pages)}</b>Total sheets
              </div>
              <div>
                <b>{fmt(count)}</b>Unique QR codes
              </div>
            </div>
            <Btn icon={Eye} className="previewBtn" onClick={() => show('sheet')}>
              Preview print sheet
            </Btn>
          </div>
        </Card>
      </div>
      {modal === 'layout' && <SheetModal t={t} p={paper} qty={count} save={config} close={close} />}
      {modal === 'sheet' && <SheetModal t={t} p={paper} qty={count} close={close} />}
      {modal === 'full' && (
        <Modal title={t.name} close={close} wide>
          <div className="canvas">
            <Tag t={t} measure />
          </div>
          <p>
            Sample QR · {t.category} · Version {t.version}
          </p>
        </Modal>
      )}
      {modal === 'edit' && (
        <Editor
          t={t}
          close={close}
          saved={(id) => {
            choose(id)
            sessionStorage.setItem('pick-' + event.id, id)
          }}
        />
      )}
      {modal === 'select' && (
        <Modal
          title="Select registrations"
          wide
          close={close}
          footer={
            <Btn kind="primary" onClick={close}>
              Use {selection.length} registrations
            </Btn>
          }
        >
          <List
            type="visitors"
            params={{ available: 1, category: t.category }}
            exportable={false}
            empty="No eligible registrations for this pass category"
            cols={{
              Select: (v) => (
                <Tick
                  value={selection.includes(v.id)}
                  onChange={(yes) => pick(yes ? [...selection, v.id] : selection.filter((x) => x !== v.id))}
                >
                  {v.name}
                </Tick>
              ),
              Registration: 'id',
              Company: 'company',
            }}
          />
        </Modal>
      )}
      {modal === 'confirm' && (
        <Modal
          title="Generate QR tags"
          close={close}
          footer={
            <>
              <Btn onClick={close}>Cancel</Btn>
              <Btn icon={QrCode} kind="primary" busy={pending} onClick={generate}>
                Generate {fmt(count)} tags
              </Btn>
            </>
          }
        >
          <h3>{name}</h3>
          <p>
            {t.name} · {paper.paper} {orient(paper)} · {fmt(l.pages)} sheets
          </p>
          <Tag t={t} />
          <p>
            Serial range{' '}
            <b>
              {prefix}-{String(first).padStart(6, '0')}
            </b>{' '}
            to{' '}
            <b>
              {prefix}-{String(+first + count - 1).padStart(6, '0')}
            </b>
          </p>
          <p>
            {pre
              ? 'These tags will be locked to selected registrations.'
              : 'Tags will remain unassigned until a visitor is linked at entry.'}{' '}
            Each code contains a unique random token.
          </p>
          {t.art === 'reference' && (
            <div className="warn">
              This template uses reconstructed artwork with the original expo logo. Replace it with the
              approved wristband file before mass printing.
            </div>
          )}
        </Modal>
      )}
    </>
  )
}
function Editor({ t, close, saved }) {
  const { call, act, toast } = useApp()
  const [meta, update] = useState(t || { name: '', category: 'Visitor', art: '' })
  const [stack, push] = useState([t?.config || initial]),
    [pos, index] = useState(0),
    [live, preview] = useState(),
    [lock, fix] = useState(true),
    [grid, guide] = useState(false),
    [zoom, scale] = useState(100),
    [loading, wait] = useState(false)
  const c = live || stack[pos],
    input = useRef()
  const change = (obj, temp = false) => {
    if (temp) {
      preview(obj)
      return
    }
    preview(null)
    push([...stack.slice(0, pos + 1), obj])
    index(pos + 1)
  }
  const edit = (k) => (v) => {
    const obj = { ...c, [k]: v }
    if (lock && ['w', 'h'].includes(k) && v && c[k]) {
      const ratio = v / c[k]
      for (const key of ['w', 'h', 'size', 'x', 'y', 'safe', 'tx', 'ty', 'font'])
        obj[key] = +(c[key] * ratio).toFixed(3)
    }
    change(obj)
  }
  const upload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    const f = new FormData()
    f.append('file', file)
    wait(true)
    try {
      const { art, iw, ih } = await call('art', f)
      update({ ...meta, art, name: meta.name || file.name.split('.')[0] })
      const conf = { ...c, iw, ih }
      if (!meta.art) {
        const r = iw / ih
        conf.w = r > 2 ? 200 : r < 0.7 ? 60 : 90
        conf.h = +(conf.w / r).toFixed(2)
        conf.size = Math.min(24, conf.h - 4)
        conf.x = conf.w - conf.size - 3
        conf.y = (conf.h - conf.size) / 2
      }
      push([conf])
      index(0)
      preview(null)
    } catch (err) {
      toast(err.message, true)
    } finally {
      wait(false)
      e.target.value = ''
    }
  }
  async function save() {
    const r = await act(() => call('templates', { ...meta, config: c }), 'Template saved')
    if (r) {
      saved?.(r.id)
      close()
    }
  }
  const issue = validateTag(c)
  const nums = (fields) =>
    Object.entries(fields).map(([k, v]) => <Num label={v} key={k} value={c[k]} onChange={edit(k)} />)
  const art = artwork(c)
  return (
    <Modal
      title={t ? 'Edit template' : 'New tag template'}
      close={close}
      wide
      footer={
        <>
          <Btn onClick={close}>Cancel</Btn>
          <Btn
            kind="primary"
            icon={Check}
            disabled={!meta.art || !meta.name || !meta.category || !!issue || loading}
            onClick={save}
          >
            {t ? 'Save new version' : 'Save template'}
          </Btn>
        </>
      }
    >
      <div className="two">
        <Field
          label="Template name"
          value={meta.name}
          onChange={(e) => update({ ...meta, name: e.target.value })}
        />
        <Field
          label="Pass category"
          list="cats"
          value={meta.category}
          onChange={(e) => update({ ...meta, category: e.target.value })}
        />
        <datalist id="cats">
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </datalist>
      </div>
      <div className="row spread wrap">
        <input
          hidden
          ref={input}
          type="file"
          style={{ display: 'none' }}
          accept=".png,.jpeg,.jpg,.webp,.pdf,.svg"
          onChange={upload}
        />
        <Btn busy={loading} icon={Upload} onClick={() => input.current.click()}>
          {meta.art ? 'Replace artwork' : 'Upload artwork'}
        </Btn>
        <div className="row wrap">
          <Btn kind="flat" icon={Undo2} aria-label="Undo" disabled={!pos} onClick={() => index(pos - 1)} />
          <Btn
            kind="flat"
            icon={Redo2}
            aria-label="Redo"
            disabled={pos >= stack.length - 1}
            onClick={() => index(pos + 1)}
          />
          <Btn
            aria-label="Toggle grid"
            kind={grid ? 'primary' : 'flat'}
            icon={Grid2X2}
            onClick={() => guide(!grid)}
          />
          <Btn
            kind="flat"
            icon={ZoomOut}
            aria-label="Zoom out"
            disabled={zoom === 100}
            onClick={() => scale(zoom - 50)}
          />
          {zoom}%
          <Btn
            kind="flat"
            icon={ZoomIn}
            aria-label="Zoom in"
            disabled={zoom === 500}
            onClick={() => scale(zoom + 50)}
          />
        </div>
      </div>
      <div className="editorScroll">
        <div className="canvas" style={{ width: zoom + '%' }}>
          {meta.art ? (
            <Tag t={{ ...meta, config: c }} edit={change} showGrid={grid} />
          ) : (
            <p>Choose PNG, JPEG, WebP, SVG or PDF artwork up to 12 MB.</p>
          )}
        </div>
      </div>
      <small>
        Drag the QR or resize it from the corner. Coordinates include a four-module quiet zone. Artwork is
        fitted without cropping.
      </small>
      {issue && <div className="warn">{issue}</div>}
      {meta.art && art.dpi < 300 && (
        <div className="warn">
          Artwork is {art.dpi} dpi at this size. Use a higher resolution source for 300 dpi.
        </div>
      )}
      <div className="two">
        <div className="stack">
          <h3>Tag dimensions (mm)</h3>
          <div className="two">{nums({ w: 'Width', h: 'Height' })}</div>
          <Select
            label="Orientation"
            value={c.w >= c.h ? 'Horizontal' : 'Vertical'}
            options={['Horizontal', 'Vertical']}
            onChange={() => {
              change({ ...c, w: c.h, h: c.w, x: Math.max(c.safe, c.h - c.size - c.safe), y: c.safe })
            }}
          />
          <Tick value={lock} onChange={fix}>
            Lock aspect ratio
          </Tick>
          <div className="two">{nums({ ax: 'Artwork X (%)', ay: 'Artwork Y (%)' })}</div>
        </div>
        <div className="stack">
          <h3>QR position (mm)</h3>
          <div className="two">
            {nums({ x: 'X position', y: 'Y position', size: 'Square size', safe: 'Safe margin' })}
          </div>
          <small>A square QR preserves the module proportions.</small>
        </div>
      </div>
      <h3>Optional printed text</h3>
      <div className="row wrap">
        {Object.entries({
          serial: 'Serial number',
          showName: 'Visitor name',
          showCompany: 'Company',
          showCategory: 'Pass category',
        }).map(([k, v]) => (
          <Tick key={k} value={c[k]} onChange={edit(k)}>
            {v}
          </Tick>
        ))}
      </div>
      {(c.serial || c.showName || c.showCompany || c.showCategory) && (
        <div className="three">{nums({ tx: 'X (mm)', ty: 'Y (mm)', font: 'Text size (mm)' })}</div>
      )}
    </Modal>
  )
}
export function Templates() {
  const { templates, event, session, act, call, go } = useApp()
  const [editor, edit] = useState(),
    [clone, copy] = useState(),
    [target, set] = useState(event.id),
    [versions, history] = useState(false)
  const duplicate = async () => {
    if (await act(() => call('clone', { id: clone.id, target }), 'Template copied')) copy(null)
  }
  return (
    <>
      <Head title="Tag templates" desc="Design wristbands and keep previous artwork versions.">
        <Btn icon={History} onClick={() => history(!versions)}>
          {versions ? 'Latest only' : 'Version history'}
        </Btn>
        <Btn icon={Plus} kind="primary" onClick={() => edit(null)}>
          New template
        </Btn>
      </Head>
      {!templates.length && (
        <Card>
          <Empty title="No templates yet">
            <Btn onClick={() => edit(null)}>Upload a design</Btn>
          </Empty>
        </Card>
      )}
      {(versions ? templates : latest(templates)).map((t) => (
        <Card key={t.id} title={t.name + ' · v' + t.version} className="hero">
          <div className="canvas">
            <Tag t={t} measure />
          </div>
          <div className="tools">
            <Badge>{t.category}</Badge>
            {t.art === 'reference' && <small>Reconstructed reference</small>}
            <div className="grow" />
            <Btn icon={Copy} onClick={() => copy(t)}>
              Clone
            </Btn>
            <Btn icon={Pencil} onClick={() => edit(t)}>
              Edit
            </Btn>
            <Btn
              kind="primary"
              onClick={() => {
                sessionStorage.setItem('pick-' + event.id, t.id)
                go('generate')
              }}
            >
              Use template
            </Btn>
          </div>
        </Card>
      ))}
      {editor !== undefined && <Editor t={editor} close={() => edit(undefined)} />}
      {clone && (
        <Modal
          title="Clone template"
          close={() => copy(null)}
          footer={
            <Btn kind="primary" onClick={duplicate}>
              Clone template
            </Btn>
          }
        >
          <Select
            label="Destination event"
            options={session.events.filter((e) => e.role === 'admin').map((e) => [e.id, e.name])}
            value={target}
            onChange={set}
          />
        </Modal>
      )}
    </>
  )
}
export function Batches() {
  const { jobs, batches, templates, call, act, go, url } = useApp()
  const [chosen, select] = useState(),
    [part, split] = useState(0),
    [detail, view] = useState(),
    [sample, show] = useState()
  const print = async (b) => {
    const r = await act(() => call('print', { id: b.id, part, confirm: true }), 'Print file queued')
    if (r) select(null)
  }
  const action = (path, id) => act(() => call(path, { id }), 'Batch updated')
  const files = (b) => jobs.filter((j) => j.batch === b.id && j.kind === 'PRINT' && j.status === 'COMPLETED')
  return (
    <>
      <Head title="Print batches" desc="Track generation, prepare PDF files and download existing tags.">
        <Btn icon={Plus} kind="primary" onClick={() => go('generate')}>
          New batch
        </Btn>
      </Head>
      {!batches.length && (
        <Card>
          <Empty title="No batches yet">
            <p>Generate a batch to prepare your first PDF.</p>
            <Btn kind="primary" onClick={() => go('generate')}>
              Generate tags
            </Btn>
          </Empty>
        </Card>
      )}
      {batches.map((b) => {
        const t = templates.find((t) => t.id === b.template)
        const j = jobs.find((j) => j.batch === b.id),
          f = files(b)[0],
          l = layout(t.config, b.config, b.qty)
        const active = ['PROCESSING', 'QUEUED'].includes(j.status),
          ready = jobs.some((j) => j.batch === b.id && j.kind === 'GENERATE' && j.status === 'COMPLETED')
        return (
          <Card
            key={b.id}
            title={b.name}
            icon={Layers}
            action={
              <Badge tone={!ready && !active ? 'amber' : ''}>
                {active
                  ? j.kind === 'GENERATE'
                    ? 'Generating tags'
                    : 'Preparing PDF'
                  : j.status === 'COMPLETED'
                    ? b.printed
                      ? 'Printed'
                      : f
                        ? 'PDF ready'
                        : 'Tags ready'
                    : cap(j.status)}
              </Badge>
            }
          >
            <div className="stack formPad">
              <p>
                {b.templateName} · {fmt(b.qty)} tags · {fmt(b.assigned)} assigned · {fmt(l.pages)}{' '}
                {b.config.paper} sheets · {date(b.created)} IST
              </p>
              {active && (
                <>
                  <progress value={j.done} max={b.qty} />
                  <span>
                    {fmt(j.done)} / {fmt(b.qty)} · {cap(j.status)}
                  </span>
                </>
              )}
              {j.error && <div className="warn">{j.error}</div>}
              <div className="row wrap">
                <Btn icon={Eye} onClick={() => show(b)}>
                  Preview
                </Btn>
                <Btn icon={History} onClick={() => view(b)}>
                  Details
                </Btn>
                {ready && (
                  <a href={url('list?type=tags&batch=' + b.id + '&format=csv')} className="btn">
                    Manifest CSV
                  </a>
                )}
                {active ? (
                  <Btn onClick={() => action('cancel', j.id)}>Cancel job</Btn>
                ) : (
                  j.status !== 'COMPLETED' && <Btn onClick={() => action('retry', j.id)}>Retry job</Btn>
                )}
                {f && !b.printed && (
                  <Btn icon={Check} onClick={() => action('printed', b.id)}>
                    Mark printed
                  </Btn>
                )}
                {ready && !active && (
                  <Btn
                    kind={f ? '' : 'primary'}
                    icon={Printer}
                    onClick={() => {
                      split(0)
                      select(b)
                    }}
                  >
                    {f ? 'Reprint / split' : 'Prepare PDF'}
                  </Btn>
                )}
                {f && (
                  <a className="btn primary" href={url('download/' + f.id)}>
                    <Download />
                    Download {f.part ? 'ZIP' : 'PDF'}
                  </a>
                )}
              </div>
              {f && (
                <small>Every download reuses the same QR codes. Avoid printing duplicate wristbands.</small>
              )}
            </div>
          </Card>
        )
      })}
      {chosen && (
        <Modal
          title="Prepare print files"
          close={() => select(null)}
          footer={
            <Btn kind="primary" icon={Printer} onClick={() => print(chosen)}>
              Prepare {part ? 'ZIP' : 'PDF'}
            </Btn>
          }
        >
          <h3>
            {chosen.name} · {fmt(chosen.qty)} tags
          </h3>
          {files(chosen).length > 0 && (
            <div className="warn">
              Reprinting uses the same tokens. Duplicate physical copies can cause conflicting admissions.
            </div>
          )}
          <Num
            label="Tags per PDF"
            hint="Leave at 0 for a single PDF. Split files are delivered in a ZIP."
            value={part}
            onChange={split}
          />
          <p>
            Print one sheet at actual size and scan a code before printing the full batch. Confirm that all
            artwork is approved.
          </p>
        </Modal>
      )}
      {sample && (
        <SheetModal
          t={templates.find((t) => t.id === sample.template)}
          p={sample.config}
          qty={sample.qty}
          close={() => show(null)}
        />
      )}
      {detail && (
        <Modal title={detail.name} close={() => view(null)}>
          <p>
            {detail.prefix} · {fmt(detail.qty)} tags · {fmt(detail.printed)} printed
          </p>
          <Table
            rows={jobs.filter((j) => j.batch === detail.id)}
            cols={{
              Job: (j) => cap(j.kind),
              Status: (j) => cap(j.status),
              Created: (j) => date(j.created),
              File: (j) =>
                j.kind === 'PRINT' && j.status === 'COMPLETED' ? (
                  <a className="link" href={url('download/' + j.id)}>
                    Download
                  </a>
                ) : (
                  '—'
                ),
            }}
          />
        </Modal>
      )}
    </>
  )
}
