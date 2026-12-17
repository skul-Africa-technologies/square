ALTER TABLE chat.messages
  ADD COLUMN IF NOT EXISTS card_art text
    CHECK (card_art IS NULL OR card_art IN ('welcome','event','update','announcement','code','alert','hero')),
  ADD COLUMN IF NOT EXISTS card_cta_label text,
  ADD COLUMN IF NOT EXISTS card_cta_url text;

-- update card shape constraint to allow new nullable fields (already nullable, no change needed)