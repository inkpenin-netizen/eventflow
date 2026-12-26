# Verification and rollout status

The combined app and original portal were exercised locally with synthetic records in isolated data directories. The delivery archive excludes test users, private storage, installed dependencies and live secrets.

## Handoff package checks

The release was installed with both npm lockfiles in a clean folder on Node 24. The combined build, five automated tests and both Chromium walkthroughs passed. The local demo generated two new, independently decoded images. The ticket and wristband were verified against the demo database, then assigned and admitted. Two scans produced two visits on the same stall lead.

The original three migration files match the supplied EventFlow.zip. A synthetic SQLite snapshot using those migrations was transferred with the included importer. The test checked unchanged source bytes, a retained attendance row and the original pass URL against the restricted connector. The actual production database, hosted D1 export, identity proxy, DNS, TLS, message delivery and physical devices require separate validation.

## Measured checks

| Check | Observed result |
|---|---|
| Bulk issue | 30,000 rows, 30,000 distinct serials and 30,000 distinct tokens in a single event. About 3.0 seconds including worker startup and polling. |
| Complete batch | About 30.3 seconds for the PDF job. 8,907,578 bytes and 1,154 A3 landscape pages. |
| Geometry | 420 × 297 mm, 200 × 20 mm tags, 5 mm margins, 2 mm gaps, 2 columns × 13 rows. Final page 22 tags. |
| Decode | Rasterized pages 1, 573 and 1,154 at 250 dpi. All 74 codes matched the corresponding token sets. This is a sample of the batch. A separate 27-position proof tested the single-tag last page at 300 dpi. |
| Concurrent writes | 100 parallel assignment requests against one Node host and 100 distinct test registrations. 100 admitted, 100 locked, zero re-entries. One run took 728 ms overall with median 372 ms and p95 626 ms. |
| Assignment collision | Two simultaneous requests for one code produced one successful assignment. Reusing a registration with another active code was rejected. |
| Portal interoperability | Registered through the original public endpoint, verified pass lookup and pass-link parsing, checked duplicate admission in the original desk and decoded the original PDF email attachment format. No message was sent. |
| Lifecycle | Invalid and cross-event lookups, cancellation and retry, duplicate requests, pre-assignment, replacement, lost codes and cancelled visitors covered by integration tests. |
| Roles and consent | Owner, manager, desk, event-limited connector, exhibitor administrator, staff, unauthenticated and unassigned callers exercised. Denied consent, repeat visit counting, independent companies and unauthorized exports covered. |
| Exports | Verified literal formula-like values and company isolation. Reopened Excel with openpyxl and checked the ZIP directory and reprint token persistence. |
| Browser | Chromium widths 320, 390, 768, 1024, 1280 and 1440. Exercised artwork upload, versioning, sheet change, interrupted generation request, PDF download, permission failure, walk-in, lock, stall creation, scan of a single rendered tag and lead notes. Original organizer and registration pages loaded. |
| Dedicated logins | Stall request, approval, manual invitation, counter setup, sign-out and simultaneous tabs tested in Chromium. API checks cover session isolation, two stalls under one company, filtered exports, ticket assignment, counter binding, expired and reused setup links, reset and revocation. |
| Dependency scan | npm audit --omit=dev reported zero known vulnerabilities for both production dependency trees at verification time. |

These numbers describe this Cloud computer with two CPU cores available under its quota. They do not predict venue throughput. The parallel test uses one simulated organizer and local HTTP requests. No sustained 100-device or 100,000-registration test has been conducted.

## Reproduce

Run `npm test` from the project root after setup. For the other checks, change directory to tags. Run `node test/portal-browser.js` for dedicated portal walkthroughs with synthetic records.

- `npm run test:browser` requires Chromium at /usr/bin/chromium or CHROME and pdftoppm.
- `npm run test:volume` prints a temporary data directory. Run `python test/decode.py DIRECTORY` with PyMuPDF, Pillow and zxing-cpp available.
- `node test/bench.js` exercises 100 simultaneous writes.
- `node test/pass.js OUTPUT_PREFIX` creates a temporary synthetic email pass and its expected payload.
- `node test/art.js` renders the reconstructed reference from its SVG source and the supplied logo using local Chromium. The ready-made PNG is included.

## Before live use

- Obtain the original master wristband and approved sponsor, English and Tamil artwork. The included reconstruction uses the original expo logo but the remaining lettering, sponsor graphics and dimensions were inferred visually. Replace the design and check a physical proof before releasing any production job.
- Verify hosted identity, operator invitations, production data migration, actual email and WhatsApp delivery, backup restoration and revocation against staging. Provide the integration key only to trusted servers.
- Confirm phone capture on representative iOS Safari and Android Chrome devices, including flash, facing mode, camera cleanup, bad lighting, folded bands and venue connectivity. Ensure printers use actual scale and correct stock.
- Review privacy notices, sharing fields, lawful basis, data deletion and retention obligations, including Indian DPDP requirements, with the organizer. The lead purge is manual. It does not erase portal records, external exports, previous PDFs or backups.
- Review accessibility with keyboard, screen reader and contrast testing. Perform deployment-specific security testing, upload resource isolation and monitoring, and sustained traffic tests before opening all counters.

## Scope and limits

The integrated runtime uses local SQLite and a single scheduler. It has no live D1 synchronization, standalone identity provider, automatic remote deployment or offline claim resolution. The original desk retains its pending-scan behavior. Tag actions require an online server confirmation. The connector has one configured event per service key and one integration identity. Each exhibitor staff grant applies to one stall per event, while a company administrator sees all its stalls. A lead is unique per visitor and stall. The event overview is per event.

The editor supports square QR sizing, mm position, one optional text line and uniform sheet rotation. A compound design with independent text objects, multilingual variable text shaping, mixed-rotation nesting, automatically extended bleed and press color management needs separate prepress work. Uploaded vector artwork is rasterized for reuse. QR graphics stay vector. Very large personalized batches can occupy the SQLite write lock during final assignment. Pre-assignment is bounded by the 4 MiB request limit. The reports reflect authorized live data. The day filter applies to attendance and lead last-visit dates, while inventory is an all-time status snapshot.
