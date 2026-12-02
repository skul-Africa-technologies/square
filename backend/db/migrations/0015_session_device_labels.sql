ALTER TABLE identity.sessions
  ADD COLUMN IF NOT EXISTS device_label text NOT NULL DEFAULT 'Unknown device',
  ADD COLUMN IF NOT EXISTS browser_label text NOT NULL DEFAULT 'Unknown browser';
