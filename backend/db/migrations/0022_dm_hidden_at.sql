ALTER TABLE dm.conversations
  ADD COLUMN IF NOT EXISTS hidden_at timestamptz;
