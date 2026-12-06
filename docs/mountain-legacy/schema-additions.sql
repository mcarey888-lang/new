-- Review only for production. Already applied to DEVELOPMENT during this work.
-- Additive only; no backfill, UPDATE, DELETE, DROP, ownership rewrite or existing table alteration.
-- Stop if the managed publication preview includes anything beyond these additions.
BEGIN;
CREATE TABLE mountain_legacy_outings (
  owner_user_id text NOT NULL,
  outing_id text NOT NULL,
  revision integer NOT NULL,
  payload jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_user_id, outing_id)
);
CREATE INDEX mountain_legacy_owner_updated_idx
  ON mountain_legacy_outings (owner_user_id, updated_at);
CREATE TABLE mountain_legacy_preferences (
  owner_user_id text PRIMARY KEY,
  opt_in boolean NOT NULL DEFAULT false,
  display_name text NOT NULL DEFAULT 'Mountain walker',
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMIT;
-- Reversal is NOT an automatic DROP: disable app exposure and preserve any new
-- owner history pending explicit export/deletion approval.
