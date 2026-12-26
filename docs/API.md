# EventFlow Smart Tags API v1

The combined Node host serves these routes under `/api/v1`. The standard EventFlow registration and ticket endpoints continue to use `/api`. Use the same EventFlow database. This API does not copy or fetch registrations from an unrelated deployment. An empty source checkout has no live visitor records.

## Connect another server

1. Configure `PUBLIC_ORIGIN`, the production proxy settings and a random, server-only `CONNECTOR_KEY` of at least 32 characters. Set `CONNECTOR_EVENT` to the exact immutable EventFlow event ID. The supplied expo ID is `genz-agri-expo-2027`. Leaving the key unset disables this integration.
2. From a trusted backend, send `Authorization: Bearer <key>`, `X-Event-ID: <id>` and `Content-Type: application/json`. Keep the key out of browsers, QR codes and logs. Use HTTPS. Send an `Idempotency-Key` UUID for each logical write. Persist the same key and exact body for a retry within 24 hours. A new physical visit gets a new key.
3. Use `GET /api/v1/session` to verify the selected event. Obtain fields and privacy text from `GET /api/v1/state`. For an online visitor, validate the original emailed pass. For a walk-in, register once. Confirm the visitor, code and consent before calling assign.
4. Read the response before showing success. A lost response can mean a committed action. Retry with the original key. Do not put a failed or pending assignment into an offline queue.

### Server example

The included `examples/connector.mjs` runs with Node 24. The application making the calls must authenticate its own desk operators. The connector has one shared audit identity. Use individual EventFlow sessions for operator-level attribution.

```js
import { eventFlowClient } from './examples/connector.mjs'
const client = eventFlowClient({
  origin: process.env.PUBLIC_ORIGIN,
  event: process.env.CONNECTOR_EVENT,
  key: process.env.CONNECTOR_KEY
})

const registration = await client.ticket(scannedEmailPass)
const physical = await client.validate(scannedWristband, registration.id)
if (physical.category !== registration.category) throw Error('Wrong pass category')
// Show both identifiers and obtain a decision from the operator before this step.
const result = await client.assign({
  visitor: registration.id,
  code: scannedWristband,
  admit: true,
  counter: 'Main entrance',
  sharing: visitorExplicitlyOptedIn
}, persistedRequestId)
// result.serial and result.admission are confirmed by EventFlow.
```

### Connector routes

| Verb | Path under /api/v1 | Request and result |
|---|---|---|
| GET | /session | Actor and accessible events. No event header needed. |
| GET | /state | Event including fields, attendance mode, privacy and tag settings. |
| POST | /ticket | Send `{code}` with the original pass token, /pass/ link, registration ID, unique mobile or the QR token of a linked wristband. Returns id, name, email, mobile, company, pass category, consent, active serial, fromWristband and a details object containing the saved values of the current event form fields. The visitor category is details.category. This read-only check creates no admission. Limit access to authorized desk staff and never log the response. |
| POST | /validate | Send `{code,visitor}` with a tag token or manual serial and registration ID. Returns serial, category and status. No mutation. |
| POST | /walk-in | Send `{values,consent:true,sharing,category}`. Values follow the event form, including required name, mobile, whatsapp and email in the default expo. Returns registration id. Delivery depends on original EventFlow settings. |
| POST | /assign | Send `{visitor,code,admit,counter,sharing}`. Omit sharing to leave recorded consent unchanged. An existing active tag may be used to verify the same visitor. Returns serial and admission. |
| GET | /history?page=0 | Recent tag admissions for this connector. Pages start at zero. |

Use `GET /api/public/{slug}` and `POST /api/public/{slug}/register` for the original public registration workflow. Registration accepts `{values,consent:true}` and returns an EventFlow pass including a private token. Never distribute the connector key to public visitors. EventFlow also accepts its original account-authorized routes for events, registrations, check-in and invitations. Treat the email pass token as sensitive. Physical QR tokens have no public person lookup.

### Signed-in application operations

These require the authenticated identity proxy described in the deployment guide. The connector key cannot access these endpoints. Provide the event header. Authorized image and download links can use the event query parameter. All mutations use JSON except multipart uploads.

| Role | Verb and route | Purpose |
|---|---|---|
| Event admin | GET /state | Templates and versions, companies, stalls, batches, job status, access and recent actions. |
| Event admin | POST /art | Multipart file named file. Returns art, iw, ih. Limit 12 MiB. |
| Event admin | GET /art/{key} | Authorized raster artwork for preview. |
| Event admin | POST /templates | name, category, art, config. Include id to create another version. Use config from state, with w, h, x, y, size, safe and text coordinates in mm. |
| Event admin | POST /clone | Template id and destination event ID in target. Must administer both. |
| Event admin | POST /sample | template ID, paper object and single boolean. Returns unassignable PDF proof. |
| Event admin | POST /batches | name, template, qty, prefix, start, paper and optional array selection of eligible registration IDs. Returns id and job. |
| Event admin | POST /print | Batch id, part in tags per file (0 for one PDF), confirm true for duplicate print jobs. |
| Event admin | POST /cancel, /retry | Job id. Cancelled batches keep their serial reservation. |
| Event admin | GET /download/{jobId} | Complete PDF or ZIP for this event. |
| Event admin | POST /printed | Batch id. Confirms physical production separately from download. |
| Event admin | POST /retire | serial, reason, status LOST, VOID or REPLACED. Include replacement code for REPLACED. |
| Event admin | POST /consent | visitor registration ID, category and explicit sharing choice. |
| Event admin | POST /companies, /stalls | Create or edit by id. Company fields include name, email, contact, phone, logo, description, active. Stall fields include company ID, number, location and active. |
| Event or company admin | POST /team | name, email, company, role (staff or exhibitor) and stall for staff. Send remove with a grant ID to revoke. Company administrators can only manage their own stall staff. |
| Authorized stall members | POST /scan | stall ID and physical code. Returns id and visits. A repeat scan increments the same stall lead. A serial is accepted only in the administrator scanner. |
| Authorized stall members | POST /leads | id, priority, status, products, followup and optional note. Records a new note. |
| Authorized users | GET /list | type is leads, audit, visitors, tags or history. Results contain n and rows. Filters include q, page, limit, status, priority, stall, batch, day, staff, sort and id as applicable. Access depends on role. |
| Authorized users | GET /summary | Event or restricted company/stall metrics. Optional day in YYYY-MM-DD for attendance and last-visit filters. |
| Event admin | POST /settings | allow, share field array, prefix, days and reentry (Allow or Block). |
| Event admin | GET /retention, POST /purge | Review expired leads and delete expired lead data with confirm equal to event name. |

For CSV or Excel add `format=csv` or `format=xlsx` to an authorized list. Optional `columns=name,company,priority` selects permitted columns. The filters apply across all matching rows. Staff cannot export. Company admins can export their own permitted leads. Only event administrators can export inventory and registrations. CSV cells beginning with formula triggers are neutralized and Excel strings are stored as literal inline text.

### Example batch JSON

```json
{
  "name": "Visitor Batch 001",
  "template": 1,
  "qty": 30000,
  "prefix": "AGR27-VIS",
  "start": 1,
  "selection": [],
  "paper": {
    "paper": "A3", "landscape": true, "top": 5, "bottom": 5,
    "left": 5, "right": 5, "gapX": 2, "gapY": 2, "bleed": 0,
    "crop": true, "guides": false, "auto": true, "cw": 297, "ch": 420
  }
}
```

Use a template ID returned by the selected event. Batch jobs progress through QUEUED, PROCESSING, COMPLETED, FAILED or CANCELLED. Poll state at a modest interval while a job is running. Generate and print are separate requests. Reprinting a job reuses the original tokens.

### Error handling

Errors return JSON with an error message. 400 indicates bad input, 401 missing identity, 403 insufficient scope or consent, 404 missing or out-of-event record, 409 conflicting state, 413 large request and 429 a rate limit. For a 5xx or interrupted response, check the operation before retrying. Keep all delivery keys, proxy secrets, authorization headers and raw QR payloads out of telemetry.


## Separate portal access

Organizer endpoints use the existing EventFlow administrator identity and event header. The desk connector cannot manage logins.

| Endpoint | Operation |
|---|---|
| GET /api/v1/portals | List pending requests and current logins for the event |
| POST /api/v1/portals | Submit an action of invite, approve, decline, reset or revoke |

An invite needs `name`, `email`, and `kind` of `entry` or `stalls`. Use `counter` for entry. For stall access pass an existing `stall` ID or a new `number` plus `company` ID or `companyName`. Approval requires the request `id` and the chosen stall details. Decline, reset and revoke require `id`. Invite, approve and reset return a one-time `code`. The organizer UI puts it in the fragment of the sign-in URL. The server stores only its digest. If the response is lost, check the login list before issuing a replacement.

For portal clients the prefix is `/access/{kind}/{event-slug}`. GET `/info` reports the event name and session state. POST `/request` accepts a stall application with `companyName`, `number`, `name`, `phone` and `email`. This grants no access. POST `/activate` takes a valid setup code and a password. POST `/login` takes email and password. POST `/logout` takes an empty JSON object. Use the session cookie on this same prefix for authenticated operations under `/v1/`. The server derives the event, assigned counter or stall and permitted operations from the login. Portal sessions grant no administrator access.
