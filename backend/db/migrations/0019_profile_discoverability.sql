ALTER TABLE users.profiles
  ADD COLUMN IF NOT EXISTS discoverable boolean NOT NULL DEFAULT true;
