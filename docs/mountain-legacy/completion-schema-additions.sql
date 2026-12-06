-- Development/review only. Additive; never run automatically against production.
-- Prior Mountain Legacy tables must already exist. No historical competitive
-- backfill and no edits to GPS, canonical credits, subscriptions or auth.
BEGIN;
ALTER TABLE mountain_legacy_preferences ADD COLUMN IF NOT EXISTS local_opt_in boolean NOT NULL DEFAULT false;
ALTER TABLE mountain_legacy_preferences ADD COLUMN IF NOT EXISTS coarse_region text;
ALTER TABLE mountain_legacy_preferences ADD COLUMN IF NOT EXISTS eligible_after timestamptz;
CREATE TABLE IF NOT EXISTS mountain_legacy_photos (
  owner_user_id text NOT NULL,
  photo_id text NOT NULL,
  object_path text NOT NULL,
  size_bytes integer NOT NULL,
  content_type text NOT NULL,
  state text NOT NULL DEFAULT 'reserved',
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(owner_user_id,photo_id)
);
CREATE INDEX IF NOT EXISTS mountain_legacy_photos_owner_idx ON mountain_legacy_photos(owner_user_id);
CREATE TABLE IF NOT EXISTS mountain_legacy_verifications (
  owner_user_id text NOT NULL,
  hike_id text NOT NULL,
  source_revision text NOT NULL,
  track_hash text NOT NULL,
  result jsonb NOT NULL,
  evaluated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(owner_user_id,hike_id)
);
CREATE INDEX IF NOT EXISTS mountain_legacy_verifications_track_idx ON mountain_legacy_verifications(track_hash);
COMMIT;
-- Rollback: revert code first and keep tables/data. Destructive DROP would erase
-- private photo inventory and verification records, orphaning media; it is NOT
-- an appropriate automatic rollback. No existing data is overwritten.
