ALTER TABLE users.profiles
  ADD COLUMN IF NOT EXISTS avatar_id text;

COMMENT ON COLUMN users.profiles.avatar_id IS
  'Stable Square avatar library identifier; arbitrary avatar URLs are no longer accepted.';
