-- These logins are local to the smart tag portals. They cannot grant organizer access.
CREATE TABLE portal_accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event TEXT NOT NULL REFERENCES events,
  kind TEXT NOT NULL CHECK(kind IN ('stalls','entry')),
  name TEXT NOT NULL,
  email TEXT NOT NULL COLLATE NOCASE,
  phone TEXT,
  company_name TEXT,
  requested_number TEXT,
  stall INTEGER REFERENCES stalls,
  counter TEXT,
  status TEXT NOT NULL CHECK(status IN ('pending','invited','active','declined','revoked')),
  password_hash TEXT,
  setup_digest TEXT UNIQUE,
  setup_expires INTEGER,
  created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK(kind = 'stalls' OR (stall IS NULL AND counter IS NOT NULL AND status != 'pending')),
  CHECK(kind = 'entry' OR status IN ('pending','declined') OR stall IS NOT NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX portal_identity ON portal_accounts(event,kind,email) WHERE status IN ('active','invited','pending');
--> statement-breakpoint
CREATE TABLE portal_sessions (
  digest TEXT PRIMARY KEY,
  account INTEGER NOT NULL REFERENCES portal_accounts ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX portal_session_owner ON portal_sessions(account);
