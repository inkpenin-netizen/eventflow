# EventFlow | Start here

This folder contains your original EventFlow application with Smart Tags, stall access and entry counters. The two portals operate on the same visitor and wristband records. Use the combined Node service for the complete application. Your hosting account, live database, passwords, sign-in provider and production artwork still need to come from you.

**For the organizer** — Read the first two pages of [the printable guide](EventFlow-Integration-Guide.pdf). Give this whole ZIP to the person who manages your existing website. Ask them to keep the old visitor pass URLs working, connect a staging copy and show you a successful scan of an existing ticket before switching.

## 1. Try it locally with disposable data

Use a computer with Node.js 24 and npm. Install Poppler utilities for PDF artwork imports. The first install needs npm registry access. Extract the ZIP, then open a terminal inside the extracted EventFlow folder containing package.json. Run these commands individually.

```sh
node --version
npm run setup
npm run demo
```

The demo binds only to 127.0.0.1 on port 3100. It creates a separate database on every run, generates a fresh test visitor and wristband, and prints their folder in the terminal. The prebuilt Smart Tags interface is in `tags/dist`. If you change the source, run `npm run bundle` before restarting.

1. Open [Portal access](http://127.0.0.1:3100/#access) on the same computer. Use **Add counter login** to create Main entry. Choose **Create setup link**, then **Open setup** and set a password of at least 12 characters. Keep the counter tab open.
2. Choose **Add stall login** in the organizer tab. Use a different test email, create a new exhibitor and stall 2, and open its setup link in a second tab. Alternatively use the **Stall registration** link and submit a request. Return to **Stall requests → Refresh → Review** to check the booking and approve it.
3. At the counter choose **QR image**. Upload `01-visitor.png`, check Ananya Kumar's details, then upload `02-wristband.png`. For this synthetic example, enable sharing and admission and choose **Assign, lock & admit**.
4. In the stall portal select **Scan visitor**, upload the same wristband and check the lead. Repeat once. The visit count should increase while the lead stays unique. Return to the organizer to check the admission and lead totals.
5. Stop with Ctrl+C. Demo images remain in the printed folder under `.local`. Each run has different tokens. Use only that run's images. The private Cloud demo images and old setup links belong to their original database.

The demo gives local visitors organizer access. Never expose it to a network or point a preview at actual visitor records. The finished package excludes all preview data.

## 2. Identify the right connection

| Existing setup | What your developer should do |
|---|---|
| Original EventFlow from the supplied ZIP, using local SQLite or hosted D1 | Move a verified snapshot into the combined service using the steps below. Route registration, pass, organizer and tag traffic to that service. |
| Already running this combined EventFlow app | Stop writes. Restore a consistent backup of the **entire** data directory into a new staging directory, including the migration ledger, uploaded artwork and job files. Use that directory as DATA_DIR. Skip the original-only importer. |
| Existing portal has its own frontend or backend | Keep the interface. Send registration and desk operations to the combined host with [the API](docs/API.md). Use event-specific links for the stall and counter portals. |
| Original Worker must continue writing directly to D1, or a different system owns registrations | A reviewed adapter or coordinated migration is required. There is no automatic two-way database sync. An API key cannot make data in a separate database visible. Avoid independent writers. |

The supplied archive contains a Worker build and a Node adapter. A Sites or Worker-only deployment cannot run the local filesystem, SQLite and worker-thread print service. The live environment was unavailable for validation. `npm run build` alone builds the original Worker. `npm run bundle` builds both interfaces. Run the full app on one persistent Node host.

## 3. Move existing records safely

1. Obtain the current portal host, domain, original database type and owner-approved export. Back up all storage and test a restore first. For a local SQLite source use a consistent backup, including any committed WAL changes. For D1 use the provider's database export. A CSV of names and phone numbers cannot preserve existing QR passes.
2. For a trusted D1 SQL export, restore it first to a **new** private SQLite file on an isolated machine. Your administrator can use the SQLite CLI as shown below. Review any provider-specific syntax first. Skip this command for an existing SQLite snapshot. Never execute an untrusted SQL file.
3. From this folder, run the importer with a read-only snapshot and a new destination path whose parent already exists. The example paths below are placeholders.

```sh
# Only for a reviewed SQL export, using a new file
sqlite3 -bail /secure/original.sqlite < /secure/approved-export.sql

# For the original 0001–0003 schema
node scripts/stage-existing.mjs /secure/original.sqlite /secure/ef-stage
```

4. Expect a new `/secure/ef-stage/eventflow.sqlite` and table totals. The tool builds migrations 0001–0005, copies the nine original application tables, verifies the ticket mappings and checks foreign keys. It skips provider and migration bookkeeping. Source data stays read-only. Additional tables, custom triggers or views, missing columns, incompatible passes and existing destination folders stop the import. Inspect failures with your developer. Never start the service on an incomplete destination.
5. Compare events, visitor totals by status, staff assignments, attendance, logs and sample pass links against the source. A tag printed for a particular event stays with that event. Check permissions from the new identity provider before allowing users to sign in. The transfer preserves original staff user IDs and outstanding legacy invitations. Review or reissue invitations if needed.
6. Preserve the canonical domain and `/pass/{token}` routes or arrange secure routing from the old URLs. Keep raw pass URLs, dumps, artwork and keys private. If the old portal stays open during staging, repeat the export and import to another fresh directory in a final maintenance window.

## 4. Configure the combined host

Use Node 24, a private persistent disk, a non-root service user and one active app process. For Debian or Ubuntu, the package for PDF tools is `poppler-utils`. Install dependencies with `npm run setup`, build with `npm run bundle`, then run `npm test`. Install both dependency trees including build dependencies before selecting production settings. See [deployment](docs/DEPLOYMENT.md).

Copy the variable names from `.env.example` into a private service environment. Keep secrets separate from the project. The app reads exported variables. Editing the example alone has no effect.

| Setting | Value |
|---|---|
| PUBLIC_ORIGIN | Canonical HTTPS origin such as `https://events.example.com`, no path or trailing slash |
| EVENTFLOW_OWNER_EMAIL | Verified email of the organizer account at the trusted identity provider |
| AUTH_PROXY_SECRET | Random secret shared only by the identity proxy and Node service, at least 32 characters |
| DATA_DIR | Absolute path to the verified data directory containing eventflow.sqlite |
| HOST and PORT | `127.0.0.1` and `3000` when the HTTPS proxy runs on the same machine |
| CONNECTOR_EVENT | Immutable event ID, required only for an additional server integration |
| CONNECTOR_KEY | Separate random secret of at least 32 characters. Leave both connector settings unset if unused |
| RESEND_API_KEY and EMAIL_FROM | Optional verified visitor email delivery. Keep disabled during staging |
| WHATSAPP_* | Optional provider settings documented in [original portal](docs/ORIGINAL-PORTAL.md) |

Generate two independent values in a secure password manager. Restrict the service environment file to its owner. With variables injected by the service manager, run `npm start` from the project root. With Node 24 and a protected environment file, use the following equivalent commands in a new shell.

```sh
cd tags
node --env-file=/secure/eventflow.env server/app.js
```

A wrong DATA_DIR can create an empty seeded event. Check that the expected file exists before starting. Confirm `GET /health` returns `{"ok":true}`. A healthy process alone does not verify that old records were loaded.

### Proxy and identity requirements

- Serve the app at the root of a dedicated HTTPS origin. Route requests to the one Node process. Preserve the original browser Origin, cookies, path and query string. Allow the camera on the same origin and support the 12 MiB artwork upload plus multipart overhead. Keep the Node port private.
- Require a verified organizer session for the admin UI and admin APIs. Strip client-supplied `OAI-Authenticated-User-*`, `X-EventFlow-Proxy` and client-IP assertions. Inject `X-EventFlow-Proxy` from the secret store. For verified users only, send `OAI-Authenticated-User-Id` and `OAI-Authenticated-User-Email`, optionally `OAI-Authenticated-User-Full-Name`. Keep IDs stable. Do not give every request the owner's email. Integrate `/signin-with-chatgpt` and `/signout-with-chatgpt` with the deployment's sign-in flow. Validate return paths within the same origin.
- Allow the public visitor paths, the dedicated portal screens, `/access/*` and their static assets without requiring organizer login. The dedicated portals enforce their own authorization. The server connector needs its Authorization header passed through to the permitted API routes. Skip browser sign-in redirects on these service calls. The app still verifies the bearer key and event.
- Protect secrets, QR tokens, cookies and visitor information from access logs and caches. Apply trusted visitor IP forwarding, request limits and backups. Require HTTPS for cameras on staff phones. Never use `--preview` as an authentication solution.
- See [proxy contract and checks](docs/PROXY.md). Actual provider authentication and TLS are configured on your infrastructure.

## 5. Connect a separate portal backend

If you operate the combined host alone, the registration and tag modules already share storage. No connector key is required for that setup. If you have a separate application backend, provision only PUBLIC_ORIGIN, CONNECTOR_KEY and CONNECTOR_EVENT on that backend. It never needs the proxy secret. Use [examples/connector.mjs](examples/connector.mjs) with Node 24 or implement the same HTTP contract.

Run this read-only check from the project root after exporting those three variables, or choose the second command for a protected environment file.

```sh
npm run check:connection
node --env-file=/secure/connector.env examples/check-connection.mjs
```

Expect **Connector verified** and the event-specific URLs. It checks the restricted connector identity and event in both session and state. It does not read visitor details. A connector authorizes one event on this server. The demo event ID and slug both equal `genz-agri-expo-2027`. For other events, get the ID from the authorized administrator session at `GET /api/v1/session`. Use the slug for public links.

| External portal task | Call on the combined host |
|---|---|
| Show the existing registration form | Link to `/register/{slug}` or read `GET /api/public/{slug}` |
| Submit an online registration | `POST /api/public/{slug}/register` using the current form fields and explicit consent. Store the returned pass identifier and keep its token private |
| Verify a visitor | `POST /api/v1/ticket` with the scanned code. Confirm the saved profile at the counter |
| Check a physical tag | `POST /api/v1/validate` with code and registration ID |
| Assign and admit | `POST /api/v1/assign` with the verified visitor, physical code, counter, admission and explicit sharing choice |
| Walk-in or history | `POST /api/v1/walk-in` or `GET /api/v1/history` |
| Exhibitor access | Direct users to the stall portal. The desk connector has no lead or admin access |

For protected calls use `Authorization: Bearer <CONNECTOR_KEY>`, `X-Event-ID: <CONNECTOR_EVENT>` and JSON. Keep the key exclusively on the backend. Authenticate the operator in your own app before serving visitor details. Save a fresh UUID as the Idempotency-Key for each walk-in or assignment. Retry the same operation with the same UUID and identical data within 24 hours. Check uncertain outcomes before repeating any registration. [API examples and status codes](docs/API.md) include exact request fields.

## 6. Put the links on your website

Replace the domain with PUBLIC_ORIGIN and the sample slug with your event slug. Organizer URLs use the current event selection. Check the event picker first.

| Menu label | Path |
|---|---|
| Visitor registration | /register/genz-agri-expo-2027 |
| Original event management | /portal |
| Smart Tags | /tags |
| Approvals and staff logins | /#access |
| Stall self-registration | /stalls/genz-agri-expo-2027/register |
| Stall sign-in | /stalls/genz-agri-expo-2027 |
| Wristband entry counter | /entry/genz-agri-expo-2027 |
| Legacy ticket-only check-in | /desk/genz-agri-expo-2027 |

The event must be published or active for dedicated logins. Verify a stall booking and contact before approving a request. Give its single-use setup link privately to the intended person. Links expire after 48 hours, and no setup email is sent automatically. Sessions last 12 hours. **Reset** or **Revoke** invalidates prior sessions. Sharing with exhibitors requires a separate choice from registration consent.

## 7. Approve the launch

- Compare existing active and cancelled tickets and confirm a QR from the old system still resolves. A cancelled ticket must be rejected. Check sign-in, sign-out, non-admin denials and password reset.
- With synthetic staging records, test public registration, walk-in, consent, tag assignment, repeat admission and a second stall at the same company. Confirm the second stall cannot view or export the first stall's leads. Confirm withdrawing sharing removes the visitor from future stall results.
- Compare organizer totals with ticket check-in and check the allocated counter appears in history. Check CSV and Excel exports, delivery with a controlled recipient, phone cameras and browser permission denial.
- Upload the final approved wristband master. The included design is a reconstruction. Check a full-size proof, position, QR quiet zone, cutters and scans before bulk printing. [Operating guide](docs/OPERATIONS.md) covers tag quantities, batches, reprints and lost bands.
- During cutover, pause writes, take a final snapshot, repeat the transfer and check counts. Switch all URLs together. Keep the previous system read-only. For rollback, pause writes, preserve the new database and files, reconcile any new records, then restore the previous service and routes. Never blindly restore an older database over new admissions.

## Troubleshooting

| Symptom | First check |
|---|---|
| Use the EventFlow origin | Compare browser origin with PUBLIC_ORIGIN including scheme and port. Preserve Origin through the proxy. Host UI and API together |
| Existing ticket missing | Check the original registration token, event ID and the actual data directory. A newly seeded event starts empty |
| 401 or login page instead of JSON | Check proxy identity, bearer forwarding or a portal session. Use the matching authentication method |
| 403 | Check event scope, role, active stall, visitor consent and settings |
| 409 | Check duplicate mobile, previous assignment, admission rules and retired tags |
| Setup link fails | Open the complete link including its fragment. Use New link for a used or expired link |
| Camera blocked | Open the HTTPS portal directly and allow camera access, or upload a QR image |
| PDF upload fails | Check pdfinfo and pdftocairo in the service PATH and a single-page artwork file |

Further details are in [deployment](docs/DEPLOYMENT.md), [API reference](docs/API.md), [operations](docs/OPERATIONS.md) and [verification](docs/VERIFICATION.md).
