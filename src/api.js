import { createPassAttachment, passDates } from './email-pass.js';
import { DEFAULT_FIELDS, EVENT_DEFAULTS, seedDatabase } from './schema.js';

const CODES = ['draft', 'published', 'active', 'closed', 'inactive', 'archived'];
const PUBLIC_STATUSES = ['published', 'active', 'closed'];
const DESK_ROLES = ['desk', 'staff', 'scanner', 'registration_desk', 'registration_desk_staff', 'desk_staff'];
const GLOBAL_ROLES = ['owner', 'super_admin', 'superadmin'];
const FIELD_TYPES = [
  'text', 'tel', 'phone', 'email', 'number', 'select', 'dropdown', 'radio', 'checkbox', 'textarea', 'date',
];
const TOKEN_REGEX = /^[A-Za-z0-9_-]{43}$/;
const MAX_JSON_BYTES = 1_800_000;
const DELIVERY_LEASE_MS = 90_000;

class ApiError extends Error {
  constructor(status, message, code = 'invalid_request') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const json = (body, status = 200, headers = {}) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });

async function readBody(request) {
  if (Number(request.headers.get('Content-Length')) > MAX_JSON_BYTES) {
    throw new ApiError(413, 'This request is too large.', 'body_too_large');
  }
  const text = await request.text();
  if (text.length > MAX_JSON_BYTES || new TextEncoder().encode(text).length > MAX_JSON_BYTES) {
    throw new ApiError(413, 'This request is too large.', 'body_too_large');
  }
  try {
    const body = JSON.parse(text);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
    return body;
  } catch {
    throw new ApiError(400, 'Send a valid JSON object.');
  }
}

function roleOf(actor) {
  return String(actor?.role || '').toLowerCase().replace(/[ -]/g, '_');
}

function isDesk(actor) {
  return DESK_ROLES.includes(roleOf(actor));
}

function isGlobal(actor) {
  const role = roleOf(actor);
  return GLOBAL_ROLES.includes(role) || (role === 'admin' && actor.events == null);
}

function canAccess(actor, event) {
  if (isGlobal(actor)) return true;
  return Array.isArray(actor?.events) && actor.events.some((assignment) =>
    [event.id, event.slug].includes(assignment) ||
    [event.id, event.slug].includes(assignment?.id) ||
    event.slug === assignment?.slug);
}

function requireActor(actor) {
  if (!actor?.id) throw new ApiError(401, 'Sign in to continue.', 'sign_in_required');
}

function requireManager(actor) {
  if (isDesk(actor)) throw new ApiError(403, 'Event management access is required.', 'forbidden');
}

function requireGlobal(actor) {
  if (!isGlobal(actor)) throw new ApiError(403, 'Platform administrator access is required.', 'forbidden');
}

function shortText(value, limit = 200) {
  return typeof value === 'string' ? value.trim().slice(0, limit) : '';
}

function slugText(value) {
  return shortText(value, 140).toLowerCase()
    .normalize('NFKD').replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
    .slice(0, 70).replace(/-$/g, '');
}

function dateValue(value, label) {
  if (value == null || value === '') return '';
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new ApiError(400, `Enter a valid ${label} date.`);
  }
  const time = Date.parse(value);
  if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== value) {
    throw new ApiError(400, `Enter a valid ${label} date.`);
  }
  return value;
}

function localDatetime(value, label) {
  if (value == null || value === '') return '';
  if (typeof value !== 'string') throw new ApiError(400, `Enter a valid ${label}.`);
  if (value.length === 10) {
    const day = dateValue(value, label);
    return `${day}T${label === 'registration closing time' ? '23:59' : '00:00'}`;
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) {
    dateValue(value.slice(0, 10), label);
    const time = Date.parse(`${value}:00+05:30`);
    if (!Number.isNaN(time) && indiaDateTime(time) === value) return value;
  }
  const time = /(?:Z|[+-]\d\d:\d\d)$/.test(value) ? Date.parse(value) : NaN;
  if (Number.isNaN(time)) throw new ApiError(400, `Enter a valid ${label}.`);
  return indiaDateTime(time);
}

function indiaDateTime(time) {
  return new Date(time + 330 * 60_000).toISOString().slice(0, 16);
}

function normalizeUrl(value, label, allowImage = false) {
  const url = shortText(value, allowImage ? 700_001 : 2048);
  if (!url) return '';
  if (allowImage) {
    if (url.length > 700_000) throw new ApiError(413, `${label} must be under 500 KB.`);
    if (/^\/(?!\/)[a-z0-9_/.\-%]+$/i.test(url)) return url;
    if (/^data:image\/(?:png|jpe?g|webp|gif);base64,[a-z0-9+/=]+$/i.test(url)) return url;
  }
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) throw new Error();
    return parsed.href;
  } catch {
    throw new ApiError(400, `Enter a valid HTTPS URL for ${label.toLowerCase()}.`);
  }
}

function normalizeFields(fields) {
  if (!Array.isArray(fields) || fields.length > 40) {
    throw new ApiError(400, 'Add up to 40 registration fields.');
  }
  const usedKeys = new Set();
  const form = fields.map((field) => {
    if (typeof field !== 'object' || field == null) {
      throw new ApiError(400, 'Every field needs a name and a type.');
    }
    const key = shortText(field.key, 45);
    const label = shortText(field.label, 100);
    const type = shortText(field.type, 15);
    if (!/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(key) || usedKeys.has(key) ||
      ['constructor', 'prototype', '__proto__'].includes(key) || !label || !FIELD_TYPES.includes(type)) {
      throw new ApiError(400, 'Every field needs a unique key, a label, and a supported type.');
    }
    usedKeys.add(key);
    const options = Array.isArray(field.options)
      ? [...new Set(field.options.map((option) => shortText(option, 100)).filter(Boolean))].slice(0, 40)
      : [];
    if (['select', 'dropdown', 'radio'].includes(type) && options.length === 0) {
      throw new ApiError(400, `Add at least one option to ${label}.`);
    }
    const fieldSettings = { key, label, type, required: Boolean(field.required), options };
    if (Number.isInteger(field.maxLength) && field.maxLength >= 1 && field.maxLength <= 3000) {
      fieldSettings.maxLength = field.maxLength;
    }
    if (key === 'name') {
      fieldSettings.type = 'text';
      fieldSettings.required = true;
    }
    return fieldSettings;
  });
  if (!usedKeys.has('name')) form.unshift(DEFAULT_FIELDS[0]);
  return form;
}

function normalizeEvent(body, previous) {
  const candidate = { ...EVENT_DEFAULTS, status: 'draft', ...previous, ...body };
  const name = shortText(candidate.name, 120);
  if (name.length < 2) throw new ApiError(400, 'Enter an event name.');
  const slug = slugText(candidate.slug || name);
  if (slug.length < 2) throw new ApiError(400, 'Enter a registration link slug.');
  const startsOn = dateValue(candidate.startsOn, 'start');
  const endsOn = dateValue(candidate.endsOn, 'end');
  if (startsOn && endsOn && startsOn > endsOn) {
    throw new ApiError(400, 'The event end date must follow its start date.');
  }
  const status = { planned: 'draft', live: 'published', disabled: 'inactive', completed: 'closed' }[candidate.status] ??
    candidate.status;
  if (!CODES.includes(status)) throw new ApiError(400, 'Select a valid event status.');
  const attendanceMode = { 'multi-day': 'daily', multi_day: 'daily', 'single-entry': 'single', single_entry: 'single' }[
    candidate.attendanceMode
  ] ?? candidate.attendanceMode;
  if (!['daily', 'single'].includes(attendanceMode)) {
    throw new ApiError(400, 'Select daily or single-entry attendance.');
  }
  const registrationOpens = localDatetime(candidate.registrationOpens, 'registration opening time');
  const registrationCloses = localDatetime(candidate.registrationCloses, 'registration closing time');
  if (registrationOpens && registrationCloses && registrationOpens > registrationCloses) {
    throw new ApiError(400, 'Registration closing time must follow opening time.');
  }
  const color = /^#[\da-f]{6}$/i.test(candidate.color) ? candidate.color : EVENT_DEFAULTS.color;
  const duplicateRule = candidate.duplicateRule;
  if (!['mobile', 'email', 'mobile_or_email', 'none'].includes(duplicateRule)) {
    throw new ApiError(400, 'Choose a supported duplicate registration rule.');
  }
  return {
    id: previous?.id ?? crypto.randomUUID(),
    slug,
    name,
    status,
    startsOn,
    endsOn,
    settings: {
      tagline: shortText(candidate.tagline, 180),
      description: shortText(candidate.description, 3000),
      venue: shortText(candidate.venue, 180),
      address: shortText(candidate.address, 250),
      website: normalizeUrl(candidate.website, 'Website'),
      phone: shortText(candidate.phone, 40),
      phone2: shortText(candidate.phone2, 40),
      logo: normalizeUrl(candidate.logo, 'Logo', true),
      banner: normalizeUrl(candidate.banner, 'Banner', true),
      color,
      attendanceMode,
      fields: normalizeFields(candidate.fields),
      privacy: shortText(candidate.privacy, 3000) || EVENT_DEFAULTS.privacy,
      registrationOpens,
      registrationCloses,
      duplicateRule,
    },
  };
}

export function eventFromRow(row) {
  const parsed = JSON.parse(row.settings);
  const rawFields = Array.isArray(parsed.fields) ? parsed.fields : DEFAULT_FIELDS;
  const fields = rawFields
    .filter((f) => f.key !== 'whatsapp')
    .map((f) => (f.key === 'email' ? { ...f, required: false } : f));
  return {
    ...EVENT_DEFAULTS,
    ...parsed,
    fields,
    id: row.id,
    slug: row.slug,
    name: row.name,
    status: row.status,
    startsOn: row.starts_on ?? '',
    endsOn: row.ends_on ?? '',
  };
}

async function eventRow(db, slug) {
  const row = await db.prepare('SELECT * FROM events WHERE slug = ? OR id = ? ORDER BY slug = ? DESC LIMIT 1')
    .bind(slug, slug, slug).first();
  if (!row) throw new ApiError(404, 'Event not found.', 'event_not_found');
  return row;
}

function eventAudit(db, eventId, actor, action, visitorId = null) {
  return db.prepare(`
    INSERT INTO audit_logs (id, event_id, visitor_id, actor_id, action, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).bind(crypto.randomUUID(), eventId, visitorId, String(actor.id), action, new Date().toISOString());
}

async function createEvent(db, body, actor) {
  const event = normalizeEvent(body);
  const now = new Date().toISOString();
  const { id, slug, name, status, startsOn, endsOn, settings } = event;
  try {
    await db.batch([
      db.prepare(`
        INSERT INTO events (id, slug, name, status, starts_on, ends_on, settings, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).bind(id, slug, name, status, startsOn || null, endsOn || null, JSON.stringify(settings), now, now),
      eventAudit(db, id, actor, 'event_created'),
    ]);
  } catch (error) {
    if (isUniqueError(error)) throw new ApiError(409, 'That registration link is already in use.', 'slug_taken');
    throw error;
  }
  return json({ event: { ...settings, id, slug, name, status, startsOn, endsOn } }, 201);
}

async function editEvent(db, before, row, body, actor) {
  const { id, slug, name, status, startsOn, endsOn, settings } = normalizeEvent(body, before);
  const now = new Date().toISOString();
  const modeChanged = settings.attendanceMode !== before.attendanceMode;
  const revisionChange = crypto.randomUUID();
  let result;
  try {
    result = await db.batch([
      db.prepare(`
        UPDATE events SET slug = ?, name = ?, status = ?, starts_on = ?, ends_on = ?,
          settings = ?, revision = revision + 1, updated_at = ?
        WHERE id = ? AND revision = ?
          AND (? = 0 OR NOT EXISTS (SELECT 1 FROM attendance WHERE event_id = ?))
      `).bind(slug, name, status, startsOn || null, endsOn || null, JSON.stringify(settings), now, id, row.revision,
        modeChanged ? 1 : 0, id),
      db.prepare(`
        INSERT INTO audit_logs (id, event_id, visitor_id, actor_id, action, created_at)
        SELECT ?, id, NULL, ?, ?, ? FROM events WHERE id = ? AND changes() = 1
      `).bind(revisionChange, String(actor.id), status === 'archived' ? 'event_archived' : 'event_updated', now, id),
    ]);
  } catch (error) {
    if (isUniqueError(error)) throw new ApiError(409, 'That registration link is already in use.', 'slug_taken');
    throw error;
  }
  if (!result[0].meta.changes) {
    const attendance = modeChanged && await db.prepare('SELECT 1 FROM attendance WHERE event_id = ? LIMIT 1')
      .bind(id).first();
    throw new ApiError(409, attendance
      ? 'Attendance mode is locked after the first check-in.'
      : 'The event was updated in another session. Refresh and try again.', 'update_conflict');
  }
  return json({ event: { ...settings, id, slug, name, status, startsOn, endsOn } });
}

function isUniqueError(error) {
  return /UNIQUE constraint failed|SQLITE_CONSTRAINT_UNIQUE|SQLITE_CONSTRAINT_PRIMARYKEY/i.test(String(error));
}

function normalizePhone(value, label) {
  if (!/^[+()\s.\d-]+$/.test(value)) throw new ApiError(400, `Enter a valid ${label}.`, 'invalid_phone');
  let digits = value.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  if (digits.length === 10 && !value.startsWith('+')) digits = '91' + digits;
  if (!/^[1-9]\d{7,14}$/.test(digits)) throw new ApiError(400, `Enter a valid ${label}.`, 'invalid_phone');
  return '+' + digits;
}

function validateValues(fields, submitted) {
  if (!submitted || typeof submitted !== 'object' || Array.isArray(submitted)) {
    throw new ApiError(400, 'Complete the registration form.');
  }
  const values = Object.create(null);
  for (const field of fields) {
    const { key, label, type, required, options } = field;
    const source = Object.hasOwn(submitted, key) ? submitted[key] : undefined;
    if (type === 'checkbox') {
      const checked = [true, 'true', 'on', 'yes', '1', 1].includes(source);
      if (required && !checked) throw new ApiError(400, `${label} is required.`, 'field_required');
      values[key] = checked;
      continue;
    }
    const value = typeof source === 'string' || typeof source === 'number' ? String(source).trim() : '';
    if (required && !value) throw new ApiError(400, `${label} is required.`, 'field_required');
    if (!value) continue;
    const maxLength = field.maxLength ?? (type === 'textarea' ? 3000 : 320);
    if (value.length > maxLength) throw new ApiError(400, `${label} is too long.`);
    if (type === 'email' || key === 'email') {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) || value.length > 254) {
        throw new ApiError(400, `Enter a valid ${label}.`, 'invalid_email');
      }
      values[key] = value.toLowerCase();
    } else if (['tel', 'phone'].includes(type) || ['mobile', 'whatsapp'].includes(key)) {
      values[key] = normalizePhone(value, label);
    } else if (['select', 'dropdown', 'radio'].includes(type)) {
      if (!options.includes(value)) throw new ApiError(400, `Select a valid option for ${label}.`);
      values[key] = value;
    } else if (type === 'number') {
      if (!Number.isFinite(Number(value))) throw new ApiError(400, `Enter a valid number for ${label}.`);
      values[key] = value;
    } else {
      values[key] = type === 'date' ? dateValue(value, label) : value;
    }
  }
  return values;
}

function randomToken() {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function registrationId(event) {
  const prefix = event.slug === 'genz-agri-expo-2027' ? 'GENZ-2027' : event.slug.slice(0, 18).toUpperCase();
  const code = Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
    byte.toString(16).padStart(2, '0')).join('').toUpperCase();
  return `${prefix}-${code}`;
}

function publicEvent(event) {
  const { duplicateRule, ...safe } = event;
  return safe;
}

function createPass(row, event, env, emailStatus) {
  return {
    id: row.id,
    token: row.token,
    name: row.name,
    category: row.category,
    event: publicEvent(event),
    createdAt: row.created_at,
    delivery: deliveryAvailability(row, env),
    emailStatus,
  };
}

function assertRegistrationOpen(event) {
  const current = indiaDateTime(Date.now());
  if (!['published', 'active'].includes(event.status) ||
    (event.registrationCloses && current > event.registrationCloses)) {
    throw new ApiError(409, 'Registration is closed for this event.', 'registration_closed');
  }
  if (event.registrationOpens && current < event.registrationOpens) {
    throw new ApiError(409, 'Registration for this event has not opened yet.', 'registration_not_open');
  }
}

async function limitRegistration(db, request, event) {
  const ip = request.headers.get('CF-Connecting-IP');
  if (!ip) return;
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256',
    new TextEncoder().encode(`${event.id}:${ip}`)));
  const scope = Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
  const window = Math.floor(Date.now() / 60_000);
  const result = await db.prepare(`
    INSERT INTO request_quota (scope, window, count) VALUES (?, ?, 1)
    ON CONFLICT (scope, window) DO UPDATE SET count = count + 1
    RETURNING count
  `).bind(scope, window).first();
  if (Math.random() < 0.012) {
    await db.prepare('DELETE FROM request_quota WHERE window < ?').bind(window - 120).run();
  }
  if (result.count > 90) {
    throw new ApiError(429, 'Too many registration attempts. Try again in one minute.', 'rate_limited');
  }
}

export async function register(request, db, body, event, { row, actor, env, ctx, extraInserts }) {
  if (body.consent !== true) {
    throw new ApiError(400, 'Accept the privacy notice to register.', 'consent_required');
  }
  const values = validateValues(event.fields, body.values);
  const allowDuplicate = Boolean(actor && body.allowDuplicate === true);
  const mobile = values.mobile || '';
  const email = values.email || '';
  const mobileClaim = !allowDuplicate && ['mobile', 'mobile_or_email'].includes(event.duplicateRule) ? mobile || null : null;
  const emailClaim = !allowDuplicate && ['email', 'mobile_or_email'].includes(event.duplicateRule) ? email || null : null;
  const registration = {
    id: registrationId(event),
    token: randomToken(),
    name: values.name,
    category: values.category || '',
    email,
    whatsapp: values.whatsapp || mobile,
    created_at: new Date().toISOString(),
  };
  const insert = db.prepare(`
    INSERT INTO registrations (id, event_id, token, name, mobile, whatsapp, email, category,
      phone_claim, email_claim, form_values, consent_at, created_at, updated_at)
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
    WHERE EXISTS (SELECT 1 FROM events WHERE id = ? AND revision = ?)
      AND NOT EXISTS (
        SELECT 1 FROM registrations WHERE event_id = ?
        AND ((? IS NOT NULL AND mobile = ?) OR (? IS NOT NULL AND email = ?))
      )
  `).bind(registration.id, event.id, registration.token, registration.name, mobile, registration.whatsapp,
    email, registration.category, mobileClaim, emailClaim, JSON.stringify(values), registration.created_at,
    registration.created_at, registration.created_at, event.id, row.revision, event.id, mobileClaim, mobileClaim,
    emailClaim, emailClaim);
  let result;
  try {
    if (actor) {
      [result] = await db.batch([
        insert,
        db.prepare(`
          INSERT INTO audit_logs (id, event_id, visitor_id, actor_id, action, created_at)
          SELECT ?, event_id, id, ?, ?, ? FROM registrations WHERE id = ? AND changes() = 1
        `).bind(crypto.randomUUID(), String(actor.id), allowDuplicate ? 'duplicate_override' : 'visitor_added',
          registration.created_at, registration.id),
        ...(extraInserts?.(registration) || []),
      ]);
    } else {
      result = await insert.run();
    }
  } catch (error) {
    if (isUniqueError(error)) throw new ApiError(409, 'An existing registration uses these details for this event.',
      'duplicate_registration');
    throw error;
  }
  if (!result.meta.changes) {
    const latest = await db.prepare('SELECT revision FROM events WHERE id = ?').bind(event.id).first();
    if (latest.revision !== row.revision) {
      throw new ApiError(409, 'The registration form changed. Refresh and try again.', 'form_updated');
    }
    throw new ApiError(409, 'An existing registration uses these details for this event.', 'duplicate_registration');
  }
  const emailStatus = await queueRegistrationEmail(request, db, event, registration, env, ctx);
  return json({ pass: createPass(registration, event, env, emailStatus) }, 201);
}

function visitorFromRow(row, actor) {
  return {
    id: row.id,
    ...(isDesk(actor) ? {} : { token: row.token }),
    name: row.name,
    mobile: row.mobile,
    whatsapp: row.whatsapp,
    email: row.email,
    category: row.category,
    createdAt: row.created_at,
    checkedAt: row.checked_at ?? null,
    status: row.status === 'cancelled' ? 'cancelled' : row.checked_at ? 'checked_in' : 'pending',
    values: isDesk(actor) ? {} : JSON.parse(row.form_values),
  };
}

const visitorColumns = `r.*, (
  SELECT MAX(a.checked_at) FROM attendance a WHERE a.event_id = r.event_id AND a.visitor_id = r.id
) AS checked_at`;

async function visitorRow(db, eventId, visitorId) {
  const row = await db.prepare(`
    SELECT ${visitorColumns} FROM registrations r WHERE r.event_id = ? AND r.id = ?
  `).bind(eventId, visitorId).first();
  if (!row) throw new ApiError(404, 'Visitor not found.', 'visitor_not_found');
  return row;
}

function visitorFilter(event, params) {
  const status = params.get('status') || 'all';
  const query = shortText(params.get('q'), 100);
  const phone = /^[+()\s.\d-]+$/.test(query) ? query.replace(/\D/g, '') : '';
  const from = dateValue(params.get('from'), 'filter start');
  const to = dateValue(params.get('to'), 'filter end');
  const filters = ['r.event_id = ?'];
  const bindings = [event.id];
  if (query) {
    filters.push(`(instr(lower(r.name), lower(?)) > 0 OR instr(lower(r.id), lower(?)) > 0
      OR instr(lower(r.email), lower(?)) > 0 OR instr(r.mobile, ?) > 0 OR instr(r.whatsapp, ?) > 0)`);
    bindings.push(query, query, query, phone || query, phone || query);
  }
  if (status === 'cancelled') {
    filters.push("r.status = 'cancelled'");
  } else if (['pending', 'checked_in', 'checked-in', 'attended', 'present'].includes(status)) {
    filters.push("r.status = 'active'");
    const condition = status === 'pending' ? 'NOT EXISTS' : 'EXISTS';
    filters.push(`${condition} (SELECT 1 FROM attendance a WHERE a.event_id = r.event_id AND a.visitor_id = r.id)`);
  }
  if (from) {
    filters.push("date(r.created_at, '+330 minutes') >= ?");
    bindings.push(from);
  }
  if (to) {
    filters.push("date(r.created_at, '+330 minutes') <= ?");
    bindings.push(to);
  }
  return { sql: filters.join(' AND '), bindings };
}

async function listVisitors(db, event, params, actor) {
  const { sql, bindings } = visitorFilter(event, params);
  const maximum = isDesk(actor) ? 50 : 1000;
  const limit = Math.min(maximum, Math.max(1, Math.trunc(Number(params.get('limit'))) || maximum));
  const offset = Math.max(0, Math.trunc(Number(params.get('offset'))) || 0);
  if (isDesk(actor) && !shortText(params.get('q'), 100)) return json({ visitors: [], nextOffset: null });
  const result = await db.prepare(`
    SELECT ${visitorColumns} FROM registrations r WHERE ${sql}
    ORDER BY r.created_at DESC, r.id DESC LIMIT ? OFFSET ?
  `).bind(...bindings, limit + 1, offset).all();
  const visitors = result.results.slice(0, limit).map((row) => visitorFromRow(row, actor));
  return json({ visitors, nextOffset: result.results.length > limit ? offset + limit : null });
}

async function changeVisitor(db, event, id, body, actor) {
  const before = await visitorRow(db, event.id, id);
  const status = { confirmed: 'active', registered: 'active', pending: 'active', canceled: 'cancelled' }[
    body.status
  ] ?? (body.status || before.status);
  if (!['active', 'cancelled'].includes(status)) throw new ApiError(400, 'Select a valid visitor status.');
  const previousValues = JSON.parse(before.form_values);
  const values = body.values
    ? { ...previousValues, ...validateValues(event.fields, { ...previousValues, ...body.values }) }
    : previousValues;
  if (body.values) {
    for (const field of event.fields) {
      if (Object.hasOwn(body.values, field.key) && body.values[field.key] === '') delete values[field.key];
    }
  }
  const mobile = values.mobile || '';
  const email = values.email || '';
  const changedMobile = mobile !== before.mobile;
  const changedEmail = email !== before.email;
  const phoneClaim = changedMobile
    ? (['mobile', 'mobile_or_email'].includes(event.duplicateRule) ? mobile || null : null)
    : before.phone_claim;
  const emailClaim = changedEmail
    ? (['email', 'mobile_or_email'].includes(event.duplicateRule) ? email || null : null)
    : before.email_claim;
  const checkedMobile = changedMobile ? phoneClaim : null;
  const checkedEmail = changedEmail ? emailClaim : null;
  const now = new Date().toISOString();
  const action = status !== before.status ? (status === 'cancelled' ? 'visitor_cancelled' : 'visitor_restored') : 'visitor_updated';
  let result;
  try {
    [result] = await db.batch([
      db.prepare(`
        UPDATE registrations SET status = ?, name = ?, mobile = ?, whatsapp = ?, email = ?,
          category = ?, form_values = ?, phone_claim = ?, email_claim = ?, updated_at = ?, revision = revision + 1
        WHERE event_id = ? AND id = ? AND revision = ?
          AND NOT EXISTS (SELECT 1 FROM registrations WHERE event_id = ? AND id <> ?
            AND ((? IS NOT NULL AND mobile = ?) OR (? IS NOT NULL AND email = ?)))
      `).bind(status, values.name || before.name, mobile, values.whatsapp || '', email, values.category || '',
        JSON.stringify(values), phoneClaim, emailClaim, now, event.id, id, before.revision, event.id, id,
        checkedMobile, checkedMobile, checkedEmail, checkedEmail),
      db.prepare(`
        INSERT INTO audit_logs (id, event_id, visitor_id, actor_id, action, created_at)
        SELECT ?, event_id, id, ?, ?, ? FROM registrations WHERE event_id = ? AND id = ? AND changes() = 1
      `).bind(crypto.randomUUID(), String(actor.id), action, now, event.id, id),
    ]);
  } catch (error) {
    if (!isUniqueError(error)) throw error;
  }
  if (!result?.meta.changes) {
    const current = await visitorRow(db, event.id, id);
    if (current.revision !== before.revision) {
      throw new ApiError(409, 'The visitor was updated in another session. Refresh and try again.', 'update_conflict');
    }
    throw new ApiError(409, 'An existing registration uses these details for this event.', 'duplicate_registration');
  }
  return json({ visitor: visitorFromRow(await visitorRow(db, event.id, id), actor) });
}

export function tokenFromInput(input) {
  const value = shortText(input, 1500);
  if (TOKEN_REGEX.test(value)) return value;
  const match = value.match(/(?:^|\/)pass\/([\w-]{43})(?:[/?#]|$)/);
  return match?.[1] || '';
}

function scanLog(db, { id, eventId, visitorId, day, outcome, now, capturedAt, actorId, desk }) {
  return db.prepare(`
    INSERT INTO scan_logs (id, event_id, visitor_id, event_day, outcome, scanned_at, captured_at, actor_id, desk)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(id, eventId, visitorId, day, outcome, now, capturedAt, actorId, desk);
}

async function checkIn(db, event, body, actor) {
  const time = Date.now();
  const currentDay = indiaDateTime(time).slice(0, 10);
  const capturedTime = typeof body.capturedAt === 'string' ? Date.parse(body.capturedAt) : NaN;
  const capturedDay = Number.isFinite(capturedTime) ? indiaDateTime(capturedTime).slice(0, 10) : '';
  const allowedCapture = capturedTime <= time && time - capturedTime <= 86_400_000 &&
    (capturedDay === currentDay || (
      event.startsOn && event.endsOn && capturedDay >= event.startsOn && capturedDay <= event.endsOn
    ));
  const attempt = {
    id: crypto.randomUUID(),
    eventId: event.id,
    visitorId: null,
    day: allowedCapture ? capturedDay : currentDay,
    now: new Date(time).toISOString(),
    capturedAt: allowedCapture ? new Date(capturedTime).toISOString() : null,
    actorId: String(actor.id),
    desk: shortText(body.desk, 100) || 'Main desk',
  };
  const visitorId = shortText(body.visitorId, 100) || shortText(body.id, 100);
  const token = tokenFromInput(body.token || body.code);
  let visitor;
  if (token) {
    visitor = await db.prepare('SELECT id, event_id FROM registrations WHERE token = ?').bind(token).first();
  } else if (visitorId) {
    visitor = await db.prepare('SELECT id, event_id FROM registrations WHERE id = ?').bind(visitorId).first();
  }
  if (!visitor || visitor.event_id !== event.id) {
    const status = visitor ? 'wrong_event' : 'invalid';
    await scanLog(db, { ...attempt, outcome: status }).run();
    return json({ status, visitor: null, checkedAt: null });
  }

  const { id, eventId, day, now, capturedAt, actorId, desk } = attempt;
  const [inserted, logged, loaded] = await db.batch([
    db.prepare(`
      INSERT INTO attendance (event_id, visitor_id, attendance_day, event_day, attempt_id, checked_at, captured_at, actor_id, desk)
      SELECT r.event_id, r.id, CASE json_extract(e.settings, '$.attendanceMode') WHEN 'daily' THEN ? ELSE '*' END,
        ?, ?, ?, ?, ?, ?
      FROM registrations r JOIN events e ON e.id = r.event_id
      WHERE r.id = ? AND r.event_id = ? AND r.status = 'active' AND e.status NOT IN ('inactive', 'archived')
      ON CONFLICT (event_id, visitor_id, attendance_day) DO NOTHING
    `).bind(day, day, id, now, capturedAt, actorId, desk, visitor.id, eventId),
    db.prepare(`
      INSERT INTO scan_logs (id, event_id, visitor_id, event_day, outcome, scanned_at, captured_at, actor_id, desk)
      SELECT ?, r.event_id, r.id, ?, CASE
        WHEN EXISTS (SELECT 1 FROM attendance WHERE attempt_id = ?) THEN 'verified'
        WHEN r.status = 'cancelled' OR e.status IN ('inactive', 'archived') THEN 'cancelled'
        ELSE 'duplicate' END, ?, ?, ?, ?
      FROM registrations r JOIN events e ON e.id = r.event_id WHERE r.id = ? AND r.event_id = ?
      RETURNING outcome
    `).bind(id, day, id, now, capturedAt, actorId, desk, visitor.id, eventId),
    db.prepare(`
      SELECT r.*, a.checked_at
      FROM registrations r JOIN events e ON e.id = r.event_id
      LEFT JOIN attendance a ON a.event_id = r.event_id AND a.visitor_id = r.id
        AND a.attendance_day = CASE json_extract(e.settings, '$.attendanceMode') WHEN 'daily' THEN ? ELSE '*' END
      WHERE r.id = ? AND r.event_id = ?
    `).bind(day, visitor.id, eventId),
  ]);
  const status = logged.results[0]?.outcome ?? (inserted.meta.changes ? 'verified' : 'invalid');
  const row = loaded.results[0];
  return json({
    status,
    visitor: row ? visitorFromRow(row, actor) : null,
    checkedAt: ['verified', 'duplicate'].includes(status) ? row?.checked_at ?? null : null,
    attendanceDate: ['verified', 'duplicate'].includes(status) ? day : null,
  });
}

async function analyzeEvent(db, event, params) {
  const from = dateValue(params.get('from'), 'filter start') || '0000-01-01';
  const to = dateValue(params.get('to'), 'filter end') || '9999-12-31';
  if (from > to) throw new ApiError(400, 'The filter end date must follow its start date.');
  const id = event.id;
  const [totals, daily, categories, duplicates, newToday] = await db.batch([
    db.prepare(`
      SELECT COUNT(*) AS registered,
        COUNT(CASE WHEN EXISTS (SELECT 1 FROM attendance a WHERE a.event_id = r.event_id
          AND a.visitor_id = r.id AND a.event_day BETWEEN ? AND ?) THEN 1 END) AS attended
      FROM registrations r
      WHERE r.event_id = ? AND r.status = 'active' AND
        (? = '0000-01-01' OR date(r.created_at, '+330 minutes') <= ?)
    `).bind(from, to, id, from, to),
    db.prepare(`
      SELECT date, SUM(registered) AS registered, SUM(attended) AS attended FROM (
        SELECT date(created_at, '+330 minutes') AS date, COUNT(*) AS registered, 0 AS attended
        FROM registrations WHERE event_id = ? AND status = 'active'
          AND date(created_at, '+330 minutes') BETWEEN ? AND ? GROUP BY date
        UNION ALL
        SELECT a.event_day AS date, 0 AS registered, COUNT(DISTINCT a.visitor_id) AS attended
        FROM attendance a JOIN registrations r ON a.event_id = r.event_id AND a.visitor_id = r.id
        WHERE a.event_id = ? AND r.status = 'active' AND a.event_day BETWEEN ? AND ? GROUP BY a.event_day
      ) GROUP BY date ORDER BY date
    `).bind(id, from, to, id, from, to),
    db.prepare(`
      SELECT COALESCE(NULLIF(category, ''), 'Uncategorized') label, COUNT(*) AS count
      FROM registrations WHERE event_id = ? AND status = 'active'
        AND date(created_at, '+330 minutes') BETWEEN ? AND ?
      GROUP BY label ORDER BY count DESC, label ASC
    `).bind(id, from, to),
    db.prepare(`
      SELECT COUNT(*) AS count FROM scan_logs
      WHERE event_id = ? AND outcome = 'duplicate' AND event_day BETWEEN ? AND ?
    `).bind(id, from, to),
    db.prepare(`
      SELECT COUNT(*) AS count FROM registrations WHERE event_id = ? AND status = 'active'
        AND date(created_at, '+330 minutes') = ?
    `).bind(id, indiaDateTime(Date.now()).slice(0, 10)),
  ]);

  const { registered, attended } = totals.results[0];
  const dailyRows = new Map(daily.results.map((entry) => [entry.date, entry]));
  if (event.startsOn && event.endsOn) {
    const start = Date.parse(event.startsOn);
    const end = Date.parse(event.endsOn);
    if (end - start <= 32 * 86_400_000) {
      for (let time = start; time <= end; time += 86_400_000) {
        const date = new Date(time).toISOString().slice(0, 10);
        if (date >= from && date <= to && !dailyRows.has(date)) {
          dailyRows.set(date, { date, registered: 0, attended: 0 });
        }
      }
    }
  }
  return {
    registered,
    attended,
    pending: registered - attended,
    rate: registered ? Math.round(attended / registered * 1000) / 10 : 0,
    duplicates: duplicates.results[0].count,
    today: newToday.results[0].count,
    daily: [...dailyRows.values()].sort((a, b) => a.date.localeCompare(b.date)),
    categories: categories.results,
  };
}

function csvCell(value) {
  let content = String(value ?? '');
  if (/^[\u0000-\u0020]*[=+\-@]/.test(content)) content = "'" + content;
  return `"${content.replace(/"/g, '""')}"`;
}

function exportVisitors(db, event, params, actor) {
  const { sql, bindings } = visitorFilter(event, params);
  const customFields = event.fields.filter((field) => !['name', 'mobile', 'whatsapp', 'email', 'category'].includes(field.key));
  const headers = ['Visitor ID', 'Full name', 'Mobile', 'WhatsApp', 'Email', 'Visitor category',
    'Registered at (UTC)', 'Last checked in (UTC)', 'Status', ...customFields.map((field) => field.label)];
  const chunkSize = 250;
  let offset = 0;
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode('\uFEFF' + headers.map(csvCell).join(',') + '\r\n'));
    },
    async pull(controller) {
      const result = await db.prepare(`
        SELECT ${visitorColumns} FROM registrations r WHERE ${sql}
        ORDER BY r.created_at ASC, r.id ASC LIMIT ? OFFSET ?
      `).bind(...bindings, chunkSize, offset).all();
      const records = result.results.map((row) => {
        const visitor = visitorFromRow(row, actor);
        const standard = [visitor.id, visitor.name, visitor.mobile, visitor.whatsapp, visitor.email,
          visitor.category, visitor.createdAt, visitor.checkedAt, visitor.status];
        return [...standard, ...customFields.map((field) => visitor.values[field.key])].map(csvCell).join(',');
      });
      if (records.length) controller.enqueue(encoder.encode(records.join('\r\n') + '\r\n'));
      offset += result.results.length;
      if (result.results.length < chunkSize) controller.close();
    },
  });
  return new Response(stream, {
    headers: {
      'Content-Type': 'text/csv;charset=UTF-8',
      'Content-Disposition': `attachment; filename="${event.slug}-visitors.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}

async function handlePublicApi(request, db, segments, env, ctx) {
  const [kind, key, action] = segments;
  const method = request.method;
  if (kind === 'public' && key && !action && method === 'GET') {
    const row = await eventRow(db, key);
    const event = eventFromRow(row);
    if (row.slug !== key || !PUBLIC_STATUSES.includes(event.status)) {
      throw new ApiError(404, 'This registration page is not available.', 'event_not_found');
    }
    return json({ event: publicEvent(event) });
  }
  if (kind === 'public' && key && action === 'register' && method === 'POST') {
    const row = await eventRow(db, key);
    const event = eventFromRow(row);
    if (row.slug !== key || !PUBLIC_STATUSES.includes(event.status)) {
      throw new ApiError(404, 'This registration page is not available.', 'event_not_found');
    }
    assertRegistrationOpen(event);
    await limitRegistration(db, request, event);
    return register(request, db, await readBody(request), event, { row, env, ctx });
  }
  if (kind === 'pass' && key && !action && method === 'GET') {
    const { registration, event } = await passRecord(db, key);
    const emailStatus = await passEmailStatus(db, event, registration, env);
    return json({ pass: createPass(registration, event, env, emailStatus) });
  }
  if (kind === 'pass' && key && action === 'deliver' && method === 'POST') {
    const { registration, event } = await passRecord(db, key);
    return deliverPass(request, db, event, registration, env);
  }
  throw new ApiError(404, 'This API route does not exist.', 'not_found');
}

async function passRecord(db, token) {
  const registration = TOKEN_REGEX.test(token) && await db.prepare('SELECT * FROM registrations WHERE token = ?')
    .bind(token).first();
  if (!registration) throw new ApiError(404, 'Visitor pass not found.', 'pass_not_found');
  if (registration.status === 'cancelled') throw new ApiError(410, 'This visitor pass was cancelled.', 'pass_cancelled');
  const event = eventFromRow(await eventRow(db, registration.event_id));
  return { registration, event };
}

async function handleEventApi(request, db, segments, params, actor, env, ctx) {
  const [, key, route, subkey, extra] = segments;
  const method = request.method;
  requireActor(actor);
  if (!key) {
    if (method === 'POST') {
      requireGlobal(actor);
      return createEvent(db, await readBody(request), actor);
    }
    if (method === 'GET') {
      const result = await db.prepare('SELECT * FROM events ORDER BY created_at ASC').all();
      const events = result.results.map(eventFromRow).filter((event) => canAccess(actor, event));
      return json({ events });
    }
  }
  const row = await eventRow(db, key);
  const event = eventFromRow(row);
  if (!canAccess(actor, event)) throw new ApiError(403, 'Access to this event is required.', 'forbidden');
  if (!route && method === 'GET') return json({ event, stats: await analyzeEvent(db, event, params) });
  if (!route && method === 'PATCH') {
    requireManager(actor);
    return editEvent(db, event, row, await readBody(request), actor);
  }
  if (!route && method === 'DELETE') {
    requireGlobal(actor);
    return editEvent(db, event, row, { status: 'archived' }, actor);
  }
  if (route === 'stats' && !subkey && method === 'GET') {
    requireManager(actor);
    return json({ stats: await analyzeEvent(db, event, params) });
  }
  if (route === 'visitors' && !subkey && method === 'GET') return listVisitors(db, event, params, actor);
  if (route === 'visitors' && !subkey && method === 'POST') {
    requireManager(actor);
    return register(request, db, await readBody(request), event, { row, actor, env, ctx });
  }
  if (route === 'visitors' && subkey && !extra && method === 'GET') {
    requireManager(actor);
    return json({ visitor: visitorFromRow(await visitorRow(db, event.id, subkey), actor) });
  }
  if (route === 'visitors' && subkey && !extra && method === 'PATCH') {
    requireManager(actor);
    return changeVisitor(db, event, subkey, await readBody(request), actor);
  }
  if (route === 'check-in' && !subkey && method === 'POST') {
    return checkIn(db, event, await readBody(request), actor);
  }
  if (route === 'report.csv' && !subkey && method === 'GET') {
    requireManager(actor);
    return exportVisitors(db, event, params, actor);
  }
  throw new ApiError(404, 'This API route does not exist.', 'not_found');
}

export async function handleApi(request, env, actor, ctx) {
  try {
    const url = new URL(request.url);
    const [prefix, ...segments] = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
    if (prefix !== 'api') return json({ error: 'This API route does not exist.', code: 'not_found' }, 404);
    const db = env.DB;
    if (!db) throw new ApiError(503, 'Event storage is unavailable.', 'storage_unavailable');
    await seedDatabase(db);
    if (segments[0] === 'events') return await handleEventApi(request, db, segments, url.searchParams, actor, env, ctx);
    if (segments.length > 3) throw new ApiError(404, 'This API route does not exist.', 'not_found');
    return await handlePublicApi(request, db, segments, env, ctx);
  } catch (error) {
    if (error instanceof ApiError) return json({ error: error.message, code: error.code }, error.status);
    if (error instanceof URIError) return json({ error: 'The link is invalid.', code: 'invalid_link' }, 400);
    console.error('EventFlow API failure:', error.message);
    return json({ error: 'Something went wrong. Try again in a moment.', code: 'server_error' }, 500);
  }
}

function deliveryAvailability(registration, env) {
  return {
    email: Boolean(registration.email && env?.RESEND_API_KEY && env?.EMAIL_FROM),
    whatsapp: Boolean(registration.whatsapp && env?.WHATSAPP_TOKEN && env?.WHATSAPP_PHONE_ID && env?.WHATSAPP_TEMPLATE),
  };
}

async function passEmailStatus(db, event, registration, env) {
  if (!deliveryAvailability(registration, env).email) return 'unavailable';
  try {
    return await deliveryStatus(db, event.id, registration.id, 'email');
  } catch {
    return 'failed';
  }
}

async function queueRegistrationEmail(request, db, event, registration, env, ctx) {
  if (!deliveryAvailability(registration, env).email) return 'unavailable';
  try {
    const claim = await claimDelivery(db, event.id, registration.id, 'email');
    if (!claim) return passEmailStatus(db, event, registration, env);
    const work = dispatchDelivery(request, db, event, registration, 'email', claim, env).catch(() => 'failed');
    if (typeof ctx?.waitUntil === 'function') {
      ctx.waitUntil(work);
      return 'queued';
    }
    return await work;
  } catch {
    return 'failed';
  }
}

async function deliverPass(request, db, event, registration, env) {
  const { channel } = await readBody(request);
  if (!['email', 'whatsapp'].includes(channel)) throw new ApiError(400, 'Select an available delivery channel.');
  if (!deliveryAvailability(registration, env)[channel]) {
    throw new ApiError(503, 'This delivery channel is unavailable. Download or print your pass here.', 'delivery_unavailable');
  }

  const claim = await claimDelivery(db, event.id, registration.id, channel);
  if (!claim) {
    const status = await deliveryStatus(db, event.id, registration.id, channel);
    if (status === 'sent' || (channel === 'email' && status === 'queued')) {
      return json({ delivery: { channel, status } });
    }
    throw new ApiError(409, 'A delivery is pending or the retry limit was reached. You can download your pass here.',
      'delivery_limit');
  }

  const status = await dispatchDelivery(request, db, event, registration, channel, claim, env);
  if (status !== 'sent') {
    throw new ApiError(502, 'The provider could not accept this delivery. Try again or download your pass here.',
      'delivery_failed');
  }
  return json({ delivery: { channel, status } });
}

async function deliveryStatus(db, eventId, registrationId, channel) {
  const prior = await db.prepare(`
    SELECT status, created_at FROM notification_logs WHERE event_id = ? AND visitor_id = ? AND channel = ?
    ORDER BY status = 'sent' DESC, created_at DESC, rowid DESC LIMIT 1
  `).bind(eventId, registrationId, channel).first();
  if (prior?.status === 'sent') return 'sent';
  if (prior?.status === 'processing' && Date.now() - Date.parse(prior.created_at) < DELIVERY_LEASE_MS) return 'queued';
  return 'failed';
}

async function claimDelivery(db, eventId, registrationId, channel) {
  const now = new Date().toISOString();
  const stale = new Date(Date.now() - DELIVERY_LEASE_MS).toISOString();
  return db.prepare(`
    INSERT INTO notification_logs (id, event_id, visitor_id, channel, status, created_at)
    SELECT ?, ?, ?, ?, 'processing', ?
    WHERE EXISTS (SELECT 1 FROM registrations WHERE id = ? AND status = 'active')
      AND (
        SELECT COUNT(*) FROM notification_logs WHERE event_id = ? AND visitor_id = ? AND channel = ?
      ) < 3
      AND NOT EXISTS (
        SELECT 1 FROM notification_logs WHERE event_id = ? AND visitor_id = ? AND channel = ?
          AND (status = 'sent' OR (status = 'processing' AND created_at > ?))
      )
    RETURNING id
  `).bind(crypto.randomUUID(), eventId, registrationId, channel, now, registrationId,
    eventId, registrationId, channel, eventId, registrationId, channel, stale).first('id');
}

async function dispatchDelivery(request, db, event, registration, channel, claim, env) {
  const passUrl = new URL('/pass/' + registration.token, request.url).href;
  let providerId;
  try {
    const current = await db.prepare('SELECT status, email, whatsapp FROM registrations WHERE id = ?')
      .bind(registration.id).first();
    if (current?.status !== 'active' || current[channel] !== registration[channel]) {
      throw new Error('Delivery contact changed.');
    }
    if (channel === 'email') {
      await limitRecipient(db, registration.email);
      providerId = await sendPassEmail(registration, event, passUrl, env);
    } else {
      providerId = await sendPassWhatsApp(registration, passUrl, env);
    }
  } catch {
    await completeDelivery(db, claim, 'failed', null);
    return 'failed';
  }
  await completeDelivery(db, claim, 'sent', providerId);
  return 'sent';
}

async function completeDelivery(db, id, status, providerId) {
  await db.prepare(`
    UPDATE notification_logs SET status = ?, completed_at = ?, provider_message_id = ? WHERE id = ?
  `).bind(status, new Date().toISOString(), providerId, id).run();
}

async function digest(value) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function limitRecipient(db, address) {
  const scope = await digest('pass-email:' + address);
  const window = Math.floor(Date.now() / 600_000) * 10;
  const result = await db.prepare(`
    INSERT INTO request_quota (scope, window, count) VALUES (?, ?, 1)
    ON CONFLICT (scope, window) DO UPDATE SET count = count + 1
    RETURNING count
  `).bind(scope, window).first();
  if (result.count > 6) throw new Error('Delivery recipient limit reached.');
}

async function sendPassEmail(registration, event, passUrl, env) {
  const subject = `Your visitor pass for ${event.name.replace(/[\r\n]/g, ' ')}`;
  let attachment;
  try {
    attachment = await createPassAttachment(registration, event);
  } catch (error) {
    console.warn('Pass PDF unavailable:', error.name);
  }
  const location = [event.venue, event.address].filter((value, index, all) =>
    value && (index === 0 ? !all[1]?.startsWith(value) : true)).join(' · ');
  const details = [
    `Visitor ID: ${registration.id}`,
    passDates(event) && `Dates: ${passDates(event)}`,
    location && `Venue: ${location}`,
  ].filter(Boolean);
  const parameters = {
    from: env.EMAIL_FROM,
    to: [registration.email],
    subject,
    text: `Hi ${registration.name},\n\nYour registration for ${event.name} is confirmed.\n\n` +
      `${details.join('\n')}\n\n` +
      (attachment ? 'Your printable QR pass is attached.\n' : '') +
      `Open or download your QR visitor pass: ${passUrl}\n\nShow the QR code at the registration desk.`,
    ...(attachment ? { attachments: [attachment] } : {}),
  };
  // Keep retries for the same registration and address idempotent even if a delivery log was not updated.
  const key = await digest(registration.id + '\0' + registration.email);
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + env.RESEND_API_KEY,
      'Content-Type': 'application/json',
      'Idempotency-Key': 'eventflow-pass-' + key,
    },
    body: JSON.stringify(parameters),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error('Email delivery was rejected.');
  return shortText((await response.json()).id, 200) || null;
}

async function sendPassWhatsApp(registration, passUrl, env) {
  const phoneId = String(env.WHATSAPP_PHONE_ID);
  const version = env.WHATSAPP_API_VERSION || 'v23.0';
  if (!/^\d+$/.test(phoneId) || !/^v\d+\.\d+$/.test(version)) throw new Error('WhatsApp configuration is invalid.');
  const parameters = {
    messaging_product: 'whatsapp',
    to: registration.whatsapp.replace(/\D/g, ''),
    type: 'template',
    template: {
      name: env.WHATSAPP_TEMPLATE,
      language: { code: env.WHATSAPP_TEMPLATE_LANGUAGE || 'en' },
      components: [{ type: 'body', parameters: [{ type: 'text', text: passUrl }] }],
    },
  };
  const response = await fetch(`https://graph.facebook.com/${version}/${phoneId}/messages`, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + env.WHATSAPP_TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify(parameters),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error('WhatsApp delivery was rejected.');
  const result = await response.json();
  return shortText(result.messages?.[0]?.id, 200) || null;
}
