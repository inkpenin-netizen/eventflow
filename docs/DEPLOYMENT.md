# Combined host deployment and architecture

See [Start here](../START-HERE.md) for the original schema importer, onboarding and diagnostics, and [the proxy contract](PROXY.md) for path routing.

The supplied EventFlow portal uses a Fetch Worker and the D1-style adapter in scripts/sqlite.mjs for local development. The integrated host runs those handlers with the same adapter, along with Express, a React UI and a Node worker thread for bulk jobs. This implementation requires Node 24, a persistent writable filesystem and a single combined server instance. A Worker-only deployment does not provide these runtime features.

## Install and secure

1. Install Node 24, npm and Poppler utilities (pdfinfo and pdftocairo). Use a non-root application account. In the project root run `npm run setup`, `npm run bundle` and `npm test`. The original portal scripts and the new tag module each have their own lockfile. The Inter font is served by the original /assets endpoint.
2. Back up all portal data. Choose an absolute DATA_DIR outside the web root. Default is the project’s .local folder. Use a persistent local disk and private file permissions. Set a restrictive umask. Protect storage, backups and access logs. Monitor free space for PDF and ZIP spool files.
3. Provide the environment variables listed in .env.example through a secret manager. The process reads exported variables. PUBLIC_ORIGIN must be the canonical HTTPS origin without a trailing slash. EVENTFLOW_OWNER_EMAIL identifies the verified organizer. AUTH_PROXY_SECRET must be a random value of at least 32 characters. Set HOST to 127.0.0.1 if the proxy is on the same host and PORT to the chosen port. Configure CONNECTOR_KEY and CONNECTOR_EVENT only for server API access.
4. Terminate TLS and identity at a trusted reverse proxy. Require verified, expiring sessions for the protected application and APIs. Strip incoming identity and proxy headers before injecting verified values. Set X-EventFlow-Proxy to the shared secret and provide OAI-Authenticated-User-Id, OAI-Authenticated-User-Email and optionally OAI-Authenticated-User-Full-Name. Route sign-in and sign-out to the identity provider, including the original /signin-with-chatgpt and /signout-with-chatgpt paths. Never pass through untrusted identity headers. Protect the origin from direct internet access. Forward trusted client IPs and independently rate-limit sign-in, lookups, uploads and registration traffic at the edge.
5. Permit visitor access to /register, /pass, /api/public, /api/pass and the required static assets when public registration is desired. Avoid logging pass tokens in URL paths. Serve the smart tag UI and API on the same origin. For external server calls forward the connector Authorization header over HTTPS. Do not store the connector key in client code.
6. Start the combined host using `npm start` under a process supervisor. Never enable --preview for public use. Check /health, event scope, access revocation, backups and restore, sample uploads, downloads, role denials and invitation claiming in staging. Configure Resend and optionally WhatsApp as described in ORIGINAL-PORTAL.md. Use a verified provider account to test actual delivery.
7. Monitor job states and server error logs. Jobs persist progress every 500 records for tag issuance and 100 tags for printing. Startup requeues interrupted jobs. Printing restarts from the same ordered token set. Retry a cancelled job from Print batches. Do not run two independent schedulers on a shared SQLite file. High-volume multi-node deployments need an external job lease, durable shared object storage and a suitable transactional database.

## Separate staff portals

The Node host applies migration `0005_portals.sql` on startup. Back up the existing combined database first. The migration adds login and session tables without changing registration, wristband or original staff records.

For a production installation, route `/entry/{slug}`, `/stalls/{slug}`, `/stalls/{slug}/register`, `/access/{kind}/{slug}/*`, `/assets/*` and `/smart/*` to the combined host over the same canonical HTTPS origin. These links implement their own authentication. Keep organizer pages and `/api/v1/portals` protected by the verified proxy. Use edge rate limits on login, activation and registration. Forward a verified client IP at the trusted proxy, preserve path-scoped cookies and disable caching of private responses. Strip inbound trusted identity headers. Keep setup links, login bodies and session cookies out of logs. The preview organizer simulation is only safe behind the private development gate.

Passwords use salted scrypt. Setup codes and session tokens are stored as digests. Each one-time setup link expires after 48 hours. Sessions expire after 12 hours, with separate HTTP-only same-site cookies per event and portal. Replacing a link or revoking an account removes its sessions. A closed event or disabled stall blocks further portal access. Include account details, pending requests, backups and audit logs in the event’s privacy and retention plan.

## Private preview behind a proxy

When a Cloud preview rewrites the Host header, set `CODEX_PREVIEW_HOST` to the exact HTTPS preview hostname supplied by Cloud, without a scheme or path. Pass it to the preview launcher so it persists across restarts. Restart the preview when this address changes. The server checks this origin for both ticket and wristband uploads and preserves local loopback access. Forwarded host headers do not grant access. Production continues to require `PUBLIC_ORIGIN` and the authenticated proxy.

## Data migration

The local adapter applies numbered migrations once using _local_migrations. Migration 0004_tags.sql adds tables and a read-only visitors view, preserving the original registration and ticket columns. First startup initializes the supplied portal’s seed event and adds the reference template to it when no template exists.

For an existing local installation, shut down writes and use a SQLite-consistent backup or restored staging copy of eventflow.sqlite including its migration ledger. Keep the artwork and spool directories with the database. Run staging checks before switching the public origin. Restore the complete previous backup to roll back.

An existing hosted D1 database is not present in the ZIP. No connection to a live instance has been made. Do not start the Node host against an empty database expecting it to see hosted registrations. Use an authorized staging export and a reviewed data migration into the combined schema, preserving events, registration IDs, original tokens, cancellation state, attendance, staff identities and the appropriate migration records. Reconcile counts and validate previously issued passes. Alternatively adapt the data access and worker queue for the deployment’s bindings before enabling both systems. Avoid simultaneous independent writers. Never replace a live portal with the empty evaluation database.

## Relationships

```mermaid
erDiagram
  EVENTS ||--o{ REGISTRATIONS : accepts
  EVENTS ||--o{ TEMPLATES : owns
  TEMPLATES ||--o{ BATCHES : snapshots
  BATCHES ||--o{ JOBS : processes
  BATCHES ||--o{ TAGS : contains
  REGISTRATIONS ||--o| TAG_CONSENT : chooses
  REGISTRATIONS ||--o{ ASSIGNMENTS : history
  TAGS ||--o| ASSIGNMENTS : locks
  REGISTRATIONS ||--o{ ATTENDANCE : verifies
  TAGS ||--o{ ADMISSIONS : records
  EVENTS ||--o{ COMPANIES : hosts
  COMPANIES ||--o{ STALLS : operates
  COMPANIES ||--o{ ROLES : delegates
  STALLS ||--o{ LEADS : receives
  REGISTRATIONS ||--o{ LEADS : permits
  LEADS ||--o{ VISITS : records
  LEADS ||--o{ NOTES : stores
  EVENTS ||--o{ AUDIT : records
```

The original eventflow_staff record carries the operator or manager’s event list. Verified company email grants are scoped to one event and company, and optionally a stall. Database uniqueness enforces one active band per registration, one assignment per band, unique random token, event-specific serial and one lead per registration per stall. Assignment, admission and replacement use immediate transactions. The original attendance table remains authoritative for unique attendance. Tag admissions separately record repeat transactions.

Tokens carry 128 random bits with a TF- prefix. QR graphics are drawn as filled vector modules with a four-module white border. Backgrounds are shared PDF resources. Physical geometry is computed once in tags/shared.js for the sheet preview and print service. The QR coordinates are relative to the unrotated tag. Images are fitted and positioned without stretching.
