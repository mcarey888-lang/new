-- PREPARED ONLY: do not apply as part of source preparation.
-- Separately approve retention, schema rollout and measurement activation.
CREATE TABLE openai_measurement (
  owner_user_id text PRIMARY KEY,
  state jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE openai_measurement_clicks (
  click_key text PRIMARY KEY,
  owner_user_id text NOT NULL
);
CREATE INDEX openai_measurement_clicks_owner ON openai_measurement_clicks(owner_user_id);
-- Restricted application data. Never expose these tables through public reads.
