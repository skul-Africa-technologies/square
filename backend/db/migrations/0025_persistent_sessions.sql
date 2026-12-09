ALTER TABLE identity.sessions
  ADD COLUMN IF NOT EXISTS last_reauthenticated_at timestamptz;

UPDATE identity.sessions
SET last_reauthenticated_at = created_at
WHERE last_reauthenticated_at IS NULL;

UPDATE identity.sessions
SET expires_at = now() + interval '400 days'
WHERE revoked_at IS NULL
  AND expires_at > now();

UPDATE identity.refresh_token_history history
SET expires_at = session.expires_at
FROM identity.sessions session
WHERE history.session_id = session.id
  AND history.token_hash = session.refresh_hash
  AND session.revoked_at IS NULL
  AND session.expires_at > now();
