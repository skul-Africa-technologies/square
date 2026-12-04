ALTER TABLE identity.refresh_token_history
  ADD COLUMN IF NOT EXISTS rotated_at timestamptz,
  ADD COLUMN IF NOT EXISTS replacement_token_ciphertext text;
