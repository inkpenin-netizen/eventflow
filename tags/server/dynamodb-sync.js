import { createHash, createHmac } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Load EventFlow/.env when running locally without an explicit test DATA_DIR
export function loadProjectEnv() {
  if (process.env.DATA_DIR || process.env.EVENTFLOW_NO_ENV === '1') return;
  const envPath = fileURLToPath(new URL('../../.env', import.meta.url));
  if (existsSync(envPath)) process.loadEnvFile(envPath);
}

export function isDynamoEnabled() {
  return (process.env.DB_BACKEND || '').trim().toLowerCase() === 'dynamodb';
}

// 9 shared core EventFlow tables (already live in AWS DynamoDB) + 19 new Smart Tags tables
export const SYNC_TABLES = [
  // --- 9 existing shared tables (hydrated in FK order) ---
  {
    sql: 'app_flags',
    ddb: 'eventflow_app_flags',
    pk: { name: 'key', type: 'S' },
    cols: ['key'],
    sparseKeys: [],
    defaults: {},
    skipPull: (row) => String(row.key || '').startsWith('lock#') || String(row.key || '').startsWith('counter#'),
  },
  {
    sql: 'events',
    ddb: 'eventflow_events',
    pk: { name: 'id', type: 'S' },
    cols: ['id', 'slug', 'name', 'status', 'starts_on', 'ends_on', 'settings', 'revision', 'created_at', 'updated_at'],
    sparseKeys: [],
    defaults: { starts_on: null, ends_on: null, revision: 1 },
  },
  {
    sql: 'registrations',
    ddb: 'eventflow_registrations',
    pk: { name: 'id', type: 'S' },
    cols: ['id', 'event_id', 'token', 'name', 'mobile', 'whatsapp', 'email', 'category', 'phone_claim', 'email_claim', 'form_values', 'consent_at', 'status', 'revision', 'created_at', 'updated_at'],
    sparseKeys: ['mobile', 'email'],
    defaults: { mobile: '', whatsapp: '', email: '', category: '', phone_claim: null, email_claim: null, status: 'active', revision: 1 },
  },
  {
    sql: 'attendance',
    ddb: 'eventflow_attendance',
    pk: { name: 'event_id', type: 'S' },
    sk: { name: 'visitor_attendance_key', type: 'S', derive: (r) => `${r.visitor_id}#${r.attendance_day}` },
    sqlPk: ['event_id', 'visitor_id', 'attendance_day'],
    cols: ['event_id', 'visitor_id', 'attendance_day', 'event_day', 'attempt_id', 'checked_at', 'captured_at', 'actor_id', 'desk'],
    sparseKeys: [],
    defaults: { captured_at: null },
  },
  {
    sql: 'scan_logs',
    ddb: 'eventflow_scan_logs',
    pk: { name: 'id', type: 'S' },
    cols: ['id', 'event_id', 'visitor_id', 'event_day', 'outcome', 'scanned_at', 'captured_at', 'actor_id', 'desk'],
    sparseKeys: [],
    defaults: { visitor_id: null, captured_at: null },
  },
  {
    sql: 'audit_logs',
    ddb: 'eventflow_audit_logs',
    pk: { name: 'id', type: 'S' },
    cols: ['id', 'event_id', 'visitor_id', 'actor_id', 'action', 'created_at'],
    sparseKeys: [],
    defaults: { visitor_id: null },
  },
  {
    sql: 'request_quota',
    ddb: 'eventflow_request_quota',
    pk: { name: 'scope', type: 'S' },
    sk: { name: 'window', type: 'N' },
    cols: ['scope', 'window', 'count'],
    sparseKeys: [],
    defaults: { count: 0 },
  },
  {
    sql: 'eventflow_staff',
    ddb: 'eventflow_staff',
    pk: { name: 'id', type: 'S' },
    cols: ['id', 'name', 'role', 'events', 'invite_hash', 'invite_expires_at', 'user_id', 'active', 'created_at', 'claimed_at', 'revoked_at'],
    sparseKeys: ['user_id', 'invite_hash'],
    defaults: { invite_hash: null, invite_expires_at: null, user_id: null, active: 1, claimed_at: null, revoked_at: null },
  },
  {
    sql: 'notification_logs',
    ddb: 'eventflow_notification_logs',
    pk: { name: 'id', type: 'S' },
    cols: ['id', 'event_id', 'visitor_id', 'channel', 'status', 'created_at', 'completed_at', 'provider_message_id'],
    sparseKeys: [],
    defaults: { completed_at: null, provider_message_id: null },
  },

  // --- 19 new Smart Tags tables (created as eventflow_tag_* in DynamoDB) ---
  {
    sql: 'tag_settings',
    ddb: 'eventflow_tag_settings',
    isTagTable: true,
    pk: { name: 'event', type: 'S' },
    cols: ['event', 'config'],
    sparseKeys: [],
    defaults: {},
  },
  {
    sql: 'tag_consent',
    ddb: 'eventflow_tag_consent',
    isTagTable: true,
    pk: { name: 'visitor', type: 'S' },
    cols: ['visitor', 'category', 'source', 'sharing', 'notice', 'updated'],
    sparseKeys: [],
    defaults: { category: 'Visitor', source: 'Online', sharing: 0, notice: null },
  },
  {
    sql: 'companies',
    ddb: 'eventflow_tag_companies',
    isTagTable: true,
    pk: { name: 'id', type: 'N' },
    cols: ['id', 'event', 'name', 'contact', 'email', 'phone', 'description', 'logo', 'password', 'active'],
    sparseKeys: [],
    defaults: { password: '', active: 1 },
  },
  {
    sql: 'stalls',
    ddb: 'eventflow_tag_stalls',
    isTagTable: true,
    pk: { name: 'id', type: 'N' },
    cols: ['id', 'event', 'company', 'number', 'location', 'active'],
    sparseKeys: [],
    defaults: { active: 1 },
  },
  {
    sql: 'roles',
    ddb: 'eventflow_tag_roles',
    isTagTable: true,
    pk: { name: 'id', type: 'N' },
    cols: ['id', 'event', 'user', 'name', 'role', 'company', 'stall', 'counter'],
    sparseKeys: [],
    defaults: { company: null, stall: null, counter: null },
  },
  {
    sql: 'templates',
    ddb: 'eventflow_tag_templates',
    isTagTable: true,
    pk: { name: 'id', type: 'N' },
    cols: ['id', 'event', 'parent', 'version', 'name', 'category', 'art', 'config', 'created'],
    sparseKeys: [],
    defaults: { parent: null },
  },
  {
    sql: 'batches',
    ddb: 'eventflow_tag_batches',
    isTagTable: true,
    pk: { name: 'id', type: 'N' },
    cols: ['id', 'event', 'template', 'name', 'qty', 'prefix', 'start', 'config', 'selection', 'creator', 'created'],
    sparseKeys: [],
    defaults: {},
  },
  {
    sql: 'jobs',
    ddb: 'eventflow_tag_jobs',
    isTagTable: true,
    pk: { name: 'id', type: 'N' },
    cols: ['id', 'event', 'batch', 'kind', 'status', 'done', 'part', 'path', 'error', 'created', 'updated'],
    sparseKeys: [],
    defaults: { status: 'QUEUED', done: 0, part: 0, path: null, error: null },
  },
  {
    sql: 'tags',
    ddb: 'eventflow_tag_tags',
    isTagTable: true,
    pk: { name: 'id', type: 'N' },
    cols: ['id', 'event', 'batch', 'serial', 'token', 'status', 'visitor', 'created', 'printed', 'assigned', 'retired'],
    sparseKeys: [],
    defaults: { status: 'AVAILABLE', visitor: null, printed: null, assigned: null, retired: null },
  },
  {
    sql: 'assignments',
    ddb: 'eventflow_tag_assignments',
    isTagTable: true,
    pk: { name: 'id', type: 'N' },
    cols: ['id', 'event', 'tag', 'visitor', 'operator', 'previous', 'reason', 'created'],
    sparseKeys: [],
    defaults: { previous: null, reason: null },
  },
  {
    sql: 'admissions',
    ddb: 'eventflow_tag_admissions',
    isTagTable: true,
    pk: { name: 'id', type: 'N' },
    cols: ['id', 'event', 'visitor', 'tag', 'operator', 'counter', 'created'],
    sparseKeys: [],
    defaults: { tag: null },
  },
  {
    sql: 'leads',
    ddb: 'eventflow_tag_leads',
    isTagTable: true,
    pk: { name: 'id', type: 'N' },
    cols: ['id', 'event', 'visitor', 'company', 'stall', 'priority', 'status', 'products', 'followup', 'staff', 'visits', 'created', 'updated'],
    sparseKeys: [],
    defaults: { priority: 'WARM', status: 'NEW', products: null, followup: null, visits: 1 },
  },
  {
    sql: 'visits',
    ddb: 'eventflow_tag_visits',
    isTagTable: true,
    pk: { name: 'id', type: 'N' },
    cols: ['id', 'event', 'lead', 'staff', 'created'],
    sparseKeys: [],
    defaults: {},
  },
  {
    sql: 'notes',
    ddb: 'eventflow_tag_notes',
    isTagTable: true,
    pk: { name: 'id', type: 'N' },
    cols: ['id', 'lead', 'staff', 'body', 'created'],
    sparseKeys: [],
    defaults: {},
  },
  {
    sql: 'audit',
    ddb: 'eventflow_tag_audit',
    isTagTable: true,
    pk: { name: 'id', type: 'N' },
    cols: ['id', 'event', 'user', 'action', 'detail', 'created'],
    sparseKeys: [],
    defaults: {},
  },
  {
    sql: 'tag_requests',
    ddb: 'eventflow_tag_requests',
    isTagTable: true,
    pk: { name: 'id', type: 'S' },
    cols: ['id', 'user', 'event', 'route', 'result', 'created'],
    sparseKeys: [],
    defaults: {},
  },
  {
    sql: 'tag_art',
    ddb: 'eventflow_tag_art',
    isTagTable: true,
    pk: { name: 'event', type: 'S' },
    sk: { name: 'art', type: 'S' },
    cols: ['art', 'event', 'iw', 'ih'],
    sparseKeys: [],
    defaults: {},
  },
  {
    sql: 'portal_accounts',
    ddb: 'eventflow_tag_portal_accounts',
    isTagTable: true,
    pk: { name: 'id', type: 'N' },
    cols: ['id', 'event', 'kind', 'name', 'email', 'phone', 'company_name', 'requested_number', 'stall', 'counter', 'status', 'password_hash', 'setup_digest', 'setup_expires', 'created'],
    sparseKeys: [],
    defaults: { phone: null, company_name: null, requested_number: null, stall: null, counter: null, password_hash: null, setup_digest: null, setup_expires: null },
  },
  {
    sql: 'portal_sessions',
    ddb: 'eventflow_tag_portal_sessions',
    isTagTable: true,
    pk: { name: 'digest', type: 'S' },
    cols: ['digest', 'account', 'expires'],
    sparseKeys: [],
    defaults: {},
  },
];

const BY_SQL = Object.fromEntries(SYNC_TABLES.map((t) => [t.sql, t]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha256Hex = (data) => createHash('sha256').update(data).digest('hex');
const hmac = (key, data) => createHmac('sha256', key).update(data).digest();

function awsConfig() {
  const region = process.env.AWS_REGION?.trim();
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY?.trim();
  if (!region || !accessKeyId || !secretAccessKey) {
    throw new Error('DB_BACKEND=dynamodb requires AWS_REGION, AWS_ACCESS_KEY_ID, and AWS_SECRET_ACCESS_KEY.');
  }
  return { region, accessKeyId, secretAccessKey };
}

export async function ddbCall(action, payload, retries = 6) {
  const { region, accessKeyId, secretAccessKey } = awsConfig();
  const host = `dynamodb.${region}.amazonaws.com`;
  const body = JSON.stringify(payload);
  const payloadHash = sha256Hex(body);

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.slice(0, 8);
    const headers = {
      'content-type': 'application/x-amz-json-1.0',
      host,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
      'x-amz-target': `DynamoDB_20120810.${action}`,
    };
    const sortedKeys = Object.keys(headers).sort();
    const canonicalHeaders = sortedKeys.map((k) => `${k}:${headers[k]}\n`).join('');
    const signedHeaders = sortedKeys.join(';');
    const canonicalRequest = ['POST', '/', '', canonicalHeaders, signedHeaders, payloadHash].join('\n');
    const scope = `${dateStamp}/${region}/dynamodb/aws4_request`;
    const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256Hex(canonicalRequest)].join('\n');
    const kDate = hmac('AWS4' + secretAccessKey, dateStamp);
    const kRegion = hmac(kDate, region);
    const kService = hmac(kRegion, 'dynamodb');
    const kSigning = hmac(kService, 'aws4_request');
    const signature = hmac(kSigning, stringToSign).toString('hex');

    const reqHeaders = { ...headers, authorization: `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}` };
    delete reqHeaders.host;

    let res;
    let text;
    try {
      res = await fetch(`https://${host}/`, {
        method: 'POST',
        headers: reqHeaders,
        body,
        signal: AbortSignal.timeout(30_000),
      });
      text = await res.text();
    } catch (netErr) {
      if (attempt < retries) {
        await sleep(Math.min(4000, 250 * 2 ** attempt));
        continue;
      }
      throw netErr;
    }
    let data;
    try { data = text ? JSON.parse(text) : {}; } catch { data = { message: text }; }
    if (res.ok) return data;
    const errType = (data.__type || '').split('#').pop();
    const retryable =
      res.status >= 500 ||
      errType === 'ProvisionedThroughputExceededException' ||
      errType === 'ThrottlingException' ||
      errType === 'RequestLimitExceeded' ||
      errType === 'InternalServerError';
    if (retryable && attempt < retries) {
      await sleep(Math.min(4000, 150 * 2 ** attempt));
      continue;
    }
    const err = new Error(`DynamoDB ${action} failed (${res.status} ${errType}): ${data.message || text.slice(0, 300)}`);
    err.ddbType = errType;
    throw err;
  }
}

function toDdbAttr(val) {
  if (val === null || val === undefined) return { NULL: true };
  if (typeof val === 'number') return { N: String(val) };
  if (typeof val === 'boolean') return { BOOL: val };
  return { S: String(val) };
}

function fromDdbAttr(attr) {
  if (!attr || attr.NULL) return null;
  if ('S' in attr) return attr.S;
  if ('N' in attr) return Number(attr.N);
  if ('BOOL' in attr) return attr.BOOL ? 1 : 0;
  return null;
}

function rowToItem(row, spec) {
  const item = {};
  const sparse = new Set(spec.sparseKeys || []);
  for (const col of spec.cols) {
    const v = row[col];
    if (sparse.has(col) && (v === null || v === undefined || v === '')) continue;
    item[col] = toDdbAttr(v);
  }
  if (spec.sk?.derive) {
    item[spec.sk.name] = { [spec.sk.type]: String(spec.sk.derive(row)) };
  }
  item[spec.pk.name] = { [spec.pk.type]: String(row[spec.pk.name]) };
  if (spec.sk && !spec.sk.derive) {
    item[spec.sk.name] = { [spec.sk.type]: String(row[spec.sk.name]) };
  }
  return item;
}

function itemToRow(item, spec) {
  const row = {};
  for (const col of spec.cols) {
    row[col] = col in spec.defaults ? spec.defaults[col] : null;
  }
  for (const [k, attr] of Object.entries(item)) {
    if (spec.cols.includes(k)) row[k] = fromDdbAttr(attr);
  }
  return row;
}

function keyForRow(row, spec) {
  const key = { [spec.pk.name]: { [spec.pk.type]: String(row[spec.pk.name]) } };
  if (spec.sk) {
    const v = spec.sk.derive ? spec.sk.derive(row) : row[spec.sk.name];
    key[spec.sk.name] = { [spec.sk.type]: String(v) };
  }
  return key;
}

async function scanAll(tableName) {
  const items = [];
  let lastKey;
  do {
    const payload = { TableName: tableName };
    if (lastKey) payload.ExclusiveStartKey = lastKey;
    const res = await ddbCall('Scan', payload);
    items.push(...(res.Items || []));
    lastKey = res.LastEvaluatedKey;
  } while (lastKey);
  return items;
}

async function ensureTagTables() {
  const tagSpecs = SYNC_TABLES.filter((t) => t.isTagTable);
  for (let i = 0; i < tagSpecs.length; i += 6) {
    await Promise.all(tagSpecs.slice(i, i + 6).map(async (spec) => {
      try {
        const desc = await ddbCall('DescribeTable', { TableName: spec.ddb });
        if (desc.Table?.TableStatus === 'ACTIVE') return;
      } catch (err) {
        if (err.ddbType !== 'ResourceNotFoundException') throw err;
        const ks = [{ AttributeName: spec.pk.name, KeyType: 'HASH' }];
        const defs = [{ AttributeName: spec.pk.name, AttributeType: spec.pk.type }];
        if (spec.sk) {
          ks.push({ AttributeName: spec.sk.name, KeyType: 'RANGE' });
          defs.push({ AttributeName: spec.sk.name, AttributeType: spec.sk.type });
        }
        try {
          await ddbCall('CreateTable', {
            TableName: spec.ddb,
            KeySchema: ks,
            AttributeDefinitions: defs,
            BillingMode: 'PAY_PER_REQUEST',
          });
        } catch (ce) {
          if (ce.ddbType !== 'ResourceInUseException') throw ce;
        }
      }
      for (let w = 0; w < 60; w += 1) {
        const desc = await ddbCall('DescribeTable', { TableName: spec.ddb });
        if (desc.Table?.TableStatus === 'ACTIVE') return;
        await sleep(1500);
      }
      throw new Error(`Timed out waiting for DynamoDB table ${spec.ddb}`);
    }));
  }
}

function dropTriggers(db) {
  const triggers = db.prepare("SELECT name FROM sqlite_master WHERE type='trigger' AND name LIKE '_ddb_sync_%'").all();
  for (const { name } of triggers) {
    db.exec(`DROP TRIGGER IF EXISTS "${name}"`);
  }
}

  function ensureSyncMeta(db) {
    const companyCols = db.prepare('PRAGMA table_info(companies)').all();
    if (companyCols.length && !companyCols.some((c) => c.name === 'password')) {
      db.exec("ALTER TABLE companies ADD COLUMN password TEXT DEFAULT ''");
    }
    db.exec(`
    CREATE TABLE IF NOT EXISTS _ddb_outbox (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      tbl TEXT NOT NULL,
      op TEXT NOT NULL,
      pk_json TEXT NOT NULL,
      row_json TEXT
    );
    CREATE TABLE IF NOT EXISTS _ddb_sync_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      suppress INTEGER NOT NULL DEFAULT 0
    );
    INSERT OR IGNORE INTO _ddb_sync_state(id, suppress) VALUES (1, 0);
  `);
  }

  function installTriggers(db) {
    ensureSyncMeta(db);
    dropTriggers(db);

    for (const spec of SYNC_TABLES) {
      const pkCols = spec.sqlPk || (spec.sk ? [spec.pk.name, spec.sk.name] : [spec.pk.name]);
      const newRowExpr = `json_object(${spec.cols.map((c) => `'${c}',NEW."${c}"`).join(',')})`;
      const newPkExpr = `json_object(${pkCols.map((c) => `'${c}',NEW."${c}"`).join(',')})`;
      const oldPkExpr = `json_object(${pkCols.map((c) => `'${c}',OLD."${c}"`).join(',')})`;
      const oldRowExpr = `json_object(${spec.cols.map((c) => `'${c}',OLD."${c}"`).join(',')})`;
      const whenActive = `WHEN COALESCE((SELECT suppress FROM _ddb_sync_state WHERE id = 1), 0) = 0`;

      db.exec(`
      CREATE TRIGGER "_ddb_sync_${spec.sql}_ins" AFTER INSERT ON "${spec.sql}" ${whenActive} BEGIN
        INSERT INTO _ddb_outbox(tbl, op, pk_json, row_json) VALUES ('${spec.sql}', 'PUT', ${newPkExpr}, ${newRowExpr});
      END;
      CREATE TRIGGER "_ddb_sync_${spec.sql}_upd" AFTER UPDATE ON "${spec.sql}" ${whenActive} BEGIN
        INSERT INTO _ddb_outbox(tbl, op, pk_json, row_json) VALUES ('${spec.sql}', 'PUT', ${newPkExpr}, ${newRowExpr});
      END;
      CREATE TRIGGER "_ddb_sync_${spec.sql}_del" AFTER DELETE ON "${spec.sql}" ${whenActive} BEGIN
        INSERT INTO _ddb_outbox(tbl, op, pk_json, row_json) VALUES ('${spec.sql}', 'DEL', ${oldPkExpr}, ${oldRowExpr});
      END;
    `);
    }
  }

  // Strictly READ-ONLY pull from DynamoDB into local SQLite cache.
  // Never deletes or modifies any data in DynamoDB (only flushes any leftover outbox first).
  export async function hydrateFromDynamoDB(db) {
    await ensureTagTables();

    ensureSyncMeta(db);
    // If a previous run exited ungracefully with pending outbox writes, flush them before pulling
    await flushDynamoOutbox(db);

    const pulled = [];
    for (let i = 0; i < SYNC_TABLES.length; i += 6) {
      const chunk = await Promise.all(SYNC_TABLES.slice(i, i + 6).map(async (spec) => {
        const items = await scanAll(spec.ddb);
        const rows = items.map((it) => itemToRow(it, spec)).filter((r) => !spec.skipPull?.(r));
        return { spec, rows };
      }));
      pulled.push(...chunk);
    }

    dropTriggers(db);
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('BEGIN IMMEDIATE;');
    try {
      // Clear local SQLite cache only (never touches DynamoDB) in reverse FK order
      for (let i = SYNC_TABLES.length - 1; i >= 0; i -= 1) {
        db.exec(`DELETE FROM "${SYNC_TABLES[i].sql}"`);
      }
      db.exec('DELETE FROM _ddb_outbox');
      let totalRows = 0;
      for (const { spec, rows } of pulled) {
        if (!rows.length) continue;
        const placeholders = spec.cols.map(() => '?').join(',');
        const colsSql = spec.cols.map((c) => `"${c}"`).join(',');
        const stmt = db.prepare(`INSERT OR REPLACE INTO "${spec.sql}" (${colsSql}) VALUES (${placeholders})`);
        for (const row of rows) {
          stmt.run(...spec.cols.map((c) => row[c] ?? null));
        }
        totalRows += rows.length;
      }
      db.exec('COMMIT;');
      db.exec('PRAGMA foreign_keys = ON;');
      installTriggers(db);
      return {
        totalRows,
        events: pulled.find((p) => p.spec.sql === 'events')?.rows.length || 0,
        registrations: pulled.find((p) => p.spec.sql === 'registrations')?.rows.length || 0,
      };
    } catch (err) {
      db.exec('ROLLBACK;');
      db.exec('PRAGMA foreign_keys = ON;');
      throw err;
    }
  }

  async function batchWriteTable(tableName, requests) {
    if (!requests.length) return;
    for (let i = 0; i < requests.length; i += 25) {
      let pending = requests.slice(i, i + 25);
      for (let attempt = 0; attempt < 8 && pending.length > 0; attempt += 1) {
        const res = await ddbCall('BatchWriteItem', { RequestItems: { [tableName]: pending } });
        pending = res.UnprocessedItems?.[tableName] || [];
        if (pending.length > 0) await sleep(150 * 2 ** attempt);
      }
      if (pending.length > 0) throw new Error(`Unprocessed DynamoDB writes in ${tableName}`);
    }
  }

  // Keep eventold's atomic lock items in eventflow_app_flags in sync when shared tables change
  function collectLockUpdates(tbl, op, row, lockOps) {
    const putLock = (key, refId) => lockOps.set(key, { PutRequest: { Item: { key: { S: key }, ref_id: { S: String(refId) } } } });
    const delLock = (key) => lockOps.set(key, { DeleteRequest: { Key: { key: { S: key } } } });

    if (tbl === 'events' && row?.slug) {
      if (op === 'PUT') putLock(`lock#event_slug#${row.slug}`, row.id);
      else delLock(`lock#event_slug#${row.slug}`);
    } else if (tbl === 'registrations' && row) {
      if (row.phone_claim) {
        if (op === 'PUT') putLock(`lock#reg_phone#${row.event_id}#${row.phone_claim}`, row.id);
        else delLock(`lock#reg_phone#${row.event_id}#${row.phone_claim}`);
      }
      if (row.email_claim) {
        if (op === 'PUT') putLock(`lock#reg_email#${row.event_id}#${row.email_claim}`, row.id);
        else delLock(`lock#reg_email#${row.event_id}#${row.email_claim}`);
      }
    } else if (tbl === 'eventflow_staff' && row?.user_id) {
      if (op === 'PUT') putLock(`lock#staff_user#${row.user_id}`, row.id);
      else delLock(`lock#staff_user#${row.user_id}`);
    }
  }

  let flushing = false;
  let flushGeneration = 0;
  export async function flushDynamoOutbox(db) {
    if (flushing) return 0;
    flushing = true;
    let totalFlushed = 0;
    try {
      for (; ;) {
        const batch = db.prepare('SELECT seq, tbl, op, pk_json, row_json FROM _ddb_outbox ORDER BY seq ASC LIMIT 200').all();
        if (!batch.length) break;

        // Coalesce repeated writes to the same table+PK within this batch
        const byTable = new Map();
        const lockOps = new Map();
        for (const entry of batch) {
          const spec = BY_SQL[entry.tbl];
          if (!spec) continue;
          const row = entry.row_json ? JSON.parse(entry.row_json) : JSON.parse(entry.pk_json);
          const ddbKey = keyForRow(row, spec);
          const keyId = JSON.stringify(ddbKey);
          if (!byTable.has(spec.ddb)) byTable.set(spec.ddb, new Map());
          if (entry.op === 'DEL') {
            byTable.get(spec.ddb).set(keyId, { DeleteRequest: { Key: ddbKey } });
          } else {
            byTable.get(spec.ddb).set(keyId, { PutRequest: { Item: rowToItem(row, spec) } });
          }
          collectLockUpdates(entry.tbl, entry.op, row, lockOps);
        }

        if (lockOps.size > 0) {
          if (!byTable.has('eventflow_app_flags')) byTable.set('eventflow_app_flags', new Map());
          for (const [k, req] of lockOps.entries()) {
            byTable.get('eventflow_app_flags').set(`lock:${k}`, req);
          }
        }

        await Promise.all([...byTable.entries()].map(([tableName, map]) => batchWriteTable(tableName, [...map.values()])));

        const maxSeq = batch[batch.length - 1].seq;
        db.prepare('DELETE FROM _ddb_outbox WHERE seq <= ?').run(maxSeq);
        totalFlushed += batch.length;
        flushGeneration += 1;
      }
      return totalFlushed;
    } finally {
      flushing = false;
    }
  }

  const SHARED_PULL_TABLES = SYNC_TABLES.filter((t) => !t.isTagTable && t.sql !== 'request_quota');

  function buildUpsertSql(spec) {
    const pkCols = spec.sqlPk || (spec.sk ? [spec.pk.name, spec.sk.name] : [spec.pk.name]);
    const pkSet = new Set(pkCols);
    const nonPkCols = spec.cols.filter((c) => !pkSet.has(c));
    const colsSql = spec.cols.map((c) => `"${c}"`).join(',');
    const placeholders = spec.cols.map(() => '?').join(',');
    const conflictSql = pkCols.map((c) => `"${c}"`).join(',');

    if (!nonPkCols.length) {
      return `INSERT INTO "${spec.sql}" (${colsSql}) VALUES (${placeholders}) ON CONFLICT(${conflictSql}) DO NOTHING`;
    }
    const setSql = nonPkCols.map((c) => `"${c}"=excluded."${c}"`).join(',');
    const diffSql = nonPkCols.map((c) => `"${spec.sql}"."${c}" IS NOT excluded."${c}"`).join(' OR ');
    return `INSERT INTO "${spec.sql}" (${colsSql}) VALUES (${placeholders}) ON CONFLICT(${conflictSql}) DO UPDATE SET ${setSql} WHERE ${diffSql}`;
  }

  let pulling = false;
  // Incrementally pull shared core tables from DynamoDB into local SQLite without
  // firing outbox triggers or disturbing Smart Tags foreign keys.
  export async function pullSharedFromDynamoDB(db) {
    if (pulling || flushing) return { skipped: true, changes: 0 };
    pulling = true;
    try {
      ensureSyncMeta(db);
      await flushDynamoOutbox(db);
      const genBeforeScan = flushGeneration;

      const pulled = await Promise.all(SHARED_PULL_TABLES.map(async (spec) => {
        const items = await scanAll(spec.ddb);
        const rows = items.map((it) => itemToRow(it, spec)).filter((r) => !spec.skipPull?.(r));
        if (spec.sql === 'registrations') {
          // Apply cancelled rows first so phone_claim / email_claim are released before new active rows claim them
          rows.sort((a, b) => (a.status === 'active' ? 1 : 0) - (b.status === 'active' ? 1 : 0));
        }
        return { spec, rows };
      }));

      db.exec('BEGIN IMMEDIATE;');
      try {
        // If local writes occurred or flushed while DynamoDB was being scanned, skip this cycle
        if (flushGeneration !== genBeforeScan || db.prepare('SELECT 1 FROM _ddb_outbox LIMIT 1').get()) {
          db.exec('ROLLBACK;');
          return { skipped: true, changes: 0 };
        }

        db.exec('UPDATE _ddb_sync_state SET suppress = 1 WHERE id = 1;');
        let changes = 0;
        let regChanges = 0;
        for (const { spec, rows } of pulled) {
          if (!rows.length) continue;
          const stmt = db.prepare(buildUpsertSql(spec));
          for (const row of rows) {
            try {
              const info = stmt.run(...spec.cols.map((c) => row[c] ?? null));
              if (info.changes) {
                changes += info.changes;
                if (spec.sql === 'registrations') regChanges += info.changes;
              }
            } catch (rowErr) {
              if (/FOREIGN KEY constraint failed/i.test(String(rowErr?.message || ''))) continue;
              throw rowErr;
            }
          }
        }
        db.exec('UPDATE _ddb_sync_state SET suppress = 0 WHERE id = 1;');
        db.exec('COMMIT;');
        if (changes > 0) {
          console.log(`EventFlow DynamoDB live pull applied (${changes} row changes, ${regChanges} registration changes)`);
        }
        return { skipped: false, changes, regChanges };
      } catch (err) {
        try { db.exec('ROLLBACK;'); } catch { }
        try { db.exec('UPDATE _ddb_sync_state SET suppress = 0 WHERE id = 1;'); } catch { }
        throw err;
      }
    } finally {
      pulling = false;
    }
  }

  const TURSO_SYNC_TABLES = [
    { sql: 'events', wm: `SELECT COUNT(*) AS c, COALESCE(MAX(updated_at),'') AS m FROM "events"` },
    { sql: 'registrations', wm: `SELECT COUNT(*) AS c, COALESCE(MAX(updated_at),'') AS m FROM "registrations"` },
    { sql: 'attendance', wm: `SELECT COUNT(*) AS c, COALESCE(MAX(checked_at),'') AS m FROM "attendance"` },
    { sql: 'scan_logs', wm: `SELECT COUNT(*) AS c, COALESCE(MAX(scanned_at),'') AS m FROM "scan_logs"` },
    { sql: 'audit_logs', wm: `SELECT COUNT(*) AS c, COALESCE(MAX(created_at),'') AS m FROM "audit_logs"` },
    { sql: 'eventflow_staff', wm: `SELECT COUNT(*) AS c, COALESCE(MAX(COALESCE(revoked_at, claimed_at, created_at)),'') AS m FROM "eventflow_staff"` },
    { sql: 'notification_logs', wm: `SELECT COUNT(*) AS c, COALESCE(MAX(COALESCE(completed_at, created_at)),'') AS m FROM "notification_logs"` },
  ];

  function tursoLiveConfig() {
    const rawUrl = (process.env.TURSO_LIVE_SYNC_URL || process.env.TURSO_DATABASE_URL || '').trim();
    const token = (process.env.TURSO_LIVE_SYNC_TOKEN || process.env.TURSO_AUTH_TOKEN || '').trim();
    if (!rawUrl || !token) return null;
    const endpoint = rawUrl.replace(/^libsql:\/\//i, 'https://').replace(/\/+$/, '') + '/v2/pipeline';
    return { endpoint, token };
  }

  function parseTursoResult(result) {
    const cols = (result?.cols || []).map((c) => c.name);
    return (result?.rows || []).map((row) => {
      const obj = {};
      for (let i = 0; i < cols.length; i += 1) {
        const cell = row[i];
        if (!cell || cell.type === 'null') obj[cols[i]] = null;
        else if (cell.type === 'integer' || cell.type === 'float') obj[cols[i]] = Number(cell.value);
        else obj[cols[i]] = cell.value ?? null;
      }
      return obj;
    });
  }

  // Strictly READ-ONLY Turso HTTP pipeline query helper (refuses non-SELECT SQL).
  async function tursoSelectBatch(cfg, sqlList) {
    for (const sql of sqlList) {
      if (!/^\s*SELECT\b/i.test(sql)) {
        throw new Error(`Refusing non-SELECT query against live Turso DB: ${sql}`);
      }
    }
    const res = await fetch(cfg.endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        requests: [
          ...sqlList.map((sql) => ({ type: 'execute', stmt: { sql } })),
          { type: 'close' },
        ],
      }),
      signal: AbortSignal.timeout(20_000),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`Turso live sync HTTP ${res.status}: ${text.slice(0, 200)}`);
    const data = JSON.parse(text);
    const out = [];
    for (let i = 0; i < sqlList.length; i += 1) {
      const entry = data.results?.[i];
      if (!entry || entry.type === 'error') {
        throw new Error(entry?.error?.message || 'Turso live sync SELECT failed');
      }
      out.push(parseTursoResult(entry.response?.result));
    }
    return out;
  }

  function buildTursoUpsertSql(spec) {
    const pkCols = spec.sqlPk || (spec.sk ? [spec.pk.name, spec.sk.name] : [spec.pk.name]);
    const pkSet = new Set(pkCols);
    const nonPkCols = spec.cols.filter((c) => !pkSet.has(c));
    const colsSql = spec.cols.map((c) => `"${c}"`).join(',');
    const placeholders = spec.cols.map(() => '?').join(',');
    const conflictSql = pkCols.map((c) => `"${c}"`).join(',');

    if (!nonPkCols.length) {
      return `INSERT INTO "${spec.sql}" (${colsSql}) VALUES (${placeholders}) ON CONFLICT(${conflictSql}) DO NOTHING`;
    }
    const setSql = nonPkCols.map((c) => `"${c}"=excluded."${c}"`).join(',');
    const diffSql = nonPkCols.map((c) => `"${spec.sql}"."${c}" IS NOT excluded."${c}"`).join(' OR ');
    const newerGuard = spec.cols.includes('updated_at')
      ? ` AND excluded."updated_at" >= "${spec.sql}"."updated_at"`
      : '';
    return `INSERT INTO "${spec.sql}" (${colsSql}) VALUES (${placeholders}) ON CONFLICT(${conflictSql}) DO UPDATE SET ${setSql} WHERE (${diffSql})${newerGuard}`;
  }

  let tursoPulling = false;
  const lastTursoWatermarks = new Map();

  // Strictly READ-ONLY pull from live Turso (eventold) into EventFlow SQLite,
  // letting SQLite triggers automatically mirror only new/changed rows into DynamoDB.
  export async function pullSharedFromTurso(db) {
    const cfg = tursoLiveConfig();
    if (!cfg || tursoPulling || pulling) return { skipped: true, changes: 0, regChanges: 0 };
    tursoPulling = true;
    try {
      ensureSyncMeta(db);
      const wmResults = await tursoSelectBatch(cfg, TURSO_SYNC_TABLES.map((t) => t.wm));
      const changed = [];
      const nextWatermarks = new Map();
      for (let i = 0; i < TURSO_SYNC_TABLES.length; i += 1) {
        const entry = TURSO_SYNC_TABLES[i];
        const row = wmResults[i]?.[0] || { c: 0, m: '' };
        const sig = `${row.c}|${row.m}`;
        nextWatermarks.set(entry.sql, sig);
        if (lastTursoWatermarks.get(entry.sql) !== sig) {
          changed.push(entry.sql);
        }
      }
      if (!changed.length) return { skipped: false, changes: 0, regChanges: 0 };

      const fetched = [];
      for (const sqlName of changed) {
        const spec = BY_SQL[sqlName];
        if (!spec) continue;
        const colsSql = spec.cols.map((c) => `"${c}"`).join(',');
        const rows = [];
        const pageSize = 500;
        for (let offset = 0; ; offset += pageSize) {
          const [chunk] = await tursoSelectBatch(cfg, [
            `SELECT ${colsSql} FROM "${sqlName}" ORDER BY rowid ASC LIMIT ${pageSize} OFFSET ${offset}`,
          ]);
          rows.push(...chunk);
          if (chunk.length < pageSize) break;
        }
        if (sqlName === 'registrations') {
          rows.sort((a, b) => (a.status === 'active' ? 1 : 0) - (b.status === 'active' ? 1 : 0));
        }
        fetched.push({ spec, rows });
      }

      db.exec('BEGIN IMMEDIATE;');
      let changes = 0;
      let regChanges = 0;
      const deferredTables = new Set();
      try {
        // Keep _ddb_sync_state.suppress = 0 so only genuinely new/changed rows enqueue to DynamoDB
        for (const { spec, rows } of fetched) {
          if (!rows.length) continue;
          const stmt = db.prepare(buildTursoUpsertSql(spec));
          for (const row of rows) {
            const vals = spec.cols.map((c) => {
              const v = row[c];
              if (v === undefined) return c in spec.defaults ? spec.defaults[c] : null;
              return v;
            });
            try {
              const info = stmt.run(...vals);
              if (info.changes) {
                changes += info.changes;
                if (spec.sql === 'registrations') regChanges += info.changes;
              }
            } catch (rowErr) {
              // Parent registration may have committed after the registrations scan; retry on next tick
              if (/FOREIGN KEY constraint failed/i.test(String(rowErr?.message || ''))) {
                deferredTables.add(spec.sql);
                continue;
              }
              throw rowErr;
            }
          }
        }
        db.exec('COMMIT;');
      } catch (err) {
        try { db.exec('ROLLBACK;'); } catch { }
        throw err;
      }

      for (const [k, v] of nextWatermarks.entries()) {
        if (!deferredTables.has(k)) lastTursoWatermarks.set(k, v);
      }
      if (changes > 0) {
        await flushDynamoOutbox(db);
        console.log(`EventFlow live Turso sync applied (${changes} row changes, ${regChanges} registration changes -> mirrored to DynamoDB)`);
      }
      return { skipped: false, changes, regChanges };
    } finally {
      tursoPulling = false;
    }
  }

  export function startDynamoSyncLoop(db) {
      const flushTimer = setInterval(() => {
        flushDynamoOutbox(db).catch((err) => console.error('DynamoDB sync error:', err?.message || err));
      }, 500);
      flushTimer.unref();

      const rawPullMs = Number(process.env.DYNAMODB_PULL_INTERVAL_MS ?? 5000);
      const pullMs = Number.isFinite(rawPullMs) && rawPullMs > 0 ? Math.max(1000, rawPullMs) : 0;
      let pullTimer = null;
      const runPullCycle = async () => {
        if (tursoLiveConfig()) {
          await pullSharedFromTurso(db);
        }
        await pullSharedFromDynamoDB(db);
      };
      if (pullMs > 0) {
        // Run one pull immediately on startup so EventFlow catches up with live Turso right away
        runPullCycle().catch((err) => console.error('Live sync pull error:', err?.message || err));
        pullTimer = setInterval(() => {
          runPullCycle().catch((err) => console.error('Live sync pull error:', err?.message || err));
        }, pullMs);
        pullTimer.unref();
      }

      const stop = () => {
        clearInterval(flushTimer);
        if (pullTimer) clearInterval(pullTimer);
      };

      const onExit = async (signal) => {
        stop();
        try { await flushDynamoOutbox(db); } catch (err) { console.error('Final DynamoDB flush failed:', err?.message || err); }
        process.exit(signal === 'SIGINT' ? 130 : 0);
      };
      process.once('SIGINT', () => onExit('SIGINT'));
      process.once('SIGTERM', () => onExit('SIGTERM'));

      return {
        flush: () => flushDynamoOutbox(db),
        pull: () => runPullCycle(),
        stop,
      };
    }
