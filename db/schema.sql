-- Avant Départ — Minimal Neon Postgres schema (server-only, session-scoped)
-- Apply via psql "$DATABASE_URL" -f db/schema.sql

CREATE TABLE IF NOT EXISTS demo_cases (
  session_id TEXT NOT NULL,
  case_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('keep', 'review_and_keep', 'release_proposed', 'released')),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  has_strict_proof BOOLEAN NOT NULL DEFAULT FALSE,
  last_actor TEXT NOT NULL DEFAULT 'systeme',
  last_note TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (session_id, case_id)
);

CREATE TABLE IF NOT EXISTS decision_events (
  event_id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  case_id TEXT NOT NULL,
  actor TEXT NOT NULL CHECK (actor IN ('technicien', 'dispatch', 'systeme')),
  action TEXT NOT NULL CHECK (
    action IN (
      'seed',
      'signal_recurrence',
      'signal_uncertainty',
      'propose_release',
      'dispatcher_approve_release',
      'dispatcher_keep'
    )
  ),
  from_status TEXT NOT NULL,
  to_status TEXT NOT NULL,
  expected_version INTEGER NOT NULL,
  new_version INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (session_id, case_id)
    REFERENCES demo_cases (session_id, case_id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_decision_events_session_created
  ON decision_events (session_id, created_at DESC);
