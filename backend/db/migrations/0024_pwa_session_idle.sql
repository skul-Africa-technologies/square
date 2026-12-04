ALTER TABLE identity.sessions
  ADD COLUMN IF NOT EXISTS is_pwa boolean NOT NULL DEFAULT false;
