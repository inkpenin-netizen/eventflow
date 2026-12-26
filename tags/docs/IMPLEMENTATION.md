# EventFlow integration record

The supplied ZIP supersedes the isolated plan. EventFlow uses a Fetch Worker, vanilla JS browser modules, raw SQL migrations under drizzle, a D1 binding and a local Node SQLite adapter. Existing identity comes from trusted authenticated-user headers and eventflow_staff invitations. Registrations have 43-character tokens, /pass/ links, form_values, mobile/email claims and cancellation. Attendance is keyed by event, registration and day or *. Delivery uses Resend and optional WhatsApp. There was no test script. The ZIP contains the authentic expo logo and hero, no complete wristband file.

Keep the original Worker routes. Add a combined Node host for durable worker threads, local storage and the original Fetch handlers. Replace the provisional standalone schema with 0004_tags.sql. Reuse events, registrations, staff identity, consent, ticket parsing, email dispatch, and attendance. Add a read-only registration view, a separate opt-in for lead sharing and scoped company/stall grants. Provide a versioned API. Use only the original developer identity in explicit preview mode. Hosted data needs an authorized export. The combined host requires a trusted identity proxy.

## Implementation record

| Stage | Main changes | Verification |
|---|---|---|
| 1 | drizzle/0004_tags.sql, migration journal, server/app.js, server/db.js, original src/api.js exports | Fresh local schema, event scope, signed-in actor, manager, operator, connector and company grants |
| 2 | tags/src/studio.jsx, shared.js, server/upload.js, server/reference.png and expo-logo.webp reuse | Browser upload, sizing, version save, reference print proof |
| 3 | server/worker.js, server/print.js and API job routes | 30,000 distinct tags, page geometry, sampled decoding, cancel/retry and reprint ZIP |
| 4 | src/operations.jsx, server/routes.js and original registration service | Public token lookup, walk-in, lock, simultaneous claims, shared attendance and replacements |
| 5–6 | src/workspace.jsx, operations, server/reports.js, server/workbook.js | Company and stall access, scan of printed QR, note edits, repeated visits, consent, CSV and XLSX |
| 7 | Dashboard, reports, audit and retention controls | Live metrics, profile scoping and report exports |
| 8 | tags/test, proxy validation, job recovery and idempotency | Build, automated checks and local concurrency results in docs/VERIFICATION.md |
| 9 | Root README, docs and examples/connector.mjs | Deployment dependencies, API, operator guides, outstanding device, artwork and live integration checks documented |

Migration 0004 adds Smart Tags. Migration 0005 adds separate event-scoped staff logins and sessions. See START-HERE.md for migration and connector checks. The production environment and original wristband file remain external dependencies. See docs/DEPLOYMENT.md and docs/VERIFICATION.md for rollout constraints.
