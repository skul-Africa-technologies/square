ALTER TABLE identity.accounts
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active'
  CHECK (status IN ('active', 'banned'));

ALTER TABLE users.schools
  ADD COLUMN IF NOT EXISTS email_domains text[] NOT NULL DEFAULT '{}';

CREATE TABLE IF NOT EXISTS identity.google_identities (
  google_sub text PRIMARY KEY,
  account_id text NOT NULL UNIQUE REFERENCES identity.accounts(id) ON DELETE CASCADE,
  email text NOT NULL,
  linked_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS google_identities_account_idx
  ON identity.google_identities(account_id);
