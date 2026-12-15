-- 0032_notification_cards_all: notification cards + @all tagging.
-- Additive only. A card is a chat.messages row with kind='card' (same id is
-- mirrored into feeds.posts so the existing channel list/read path renders it).
-- Staged uploads live in chat.message_attachments until a card uses them once.

ALTER TABLE chat.messages
  ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'message'
    CHECK (kind IN ('message', 'card')),
  ADD COLUMN IF NOT EXISTS card_title text,
  ADD COLUMN IF NOT EXISTS card_body text,
  ADD COLUMN IF NOT EXISTS card_tone text
    CHECK (card_tone IS NULL OR card_tone IN ('red', 'green', 'orange', 'blue', 'purple')),
  ADD COLUMN IF NOT EXISTS mentions_all boolean NOT NULL DEFAULT false;

-- Cards carry title/body inline for report snapshots and moderation text checks.
-- Guarded so a database that already has the constraint (applied outside the
-- runner, so no schema_migrations row) can finish this migration.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chat_messages_card_shape_chk'
      AND conrelid = 'chat.messages'::regclass
  ) THEN
    ALTER TABLE chat.messages
      ADD CONSTRAINT chat_messages_card_shape_chk CHECK (
        (kind = 'message' AND card_title IS NULL AND card_body IS NULL AND card_tone IS NULL)
        OR (kind = 'card' AND card_title IS NOT NULL AND card_body IS NOT NULL AND card_tone IS NOT NULL)
      );
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS chat.message_attachments (
  id text PRIMARY KEY,
  message_id text REFERENCES chat.messages(id) ON DELETE CASCADE,
  uploader_id text NOT NULL REFERENCES users.profiles(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('image', 'file')),
  storage_public_id text NOT NULL,
  storage_url text NOT NULL,
  thumb_url text,
  display_url text,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 160),
  size_bytes bigint NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 10485760),
  mime text NOT NULL,
  width integer,
  height integer,
  position integer NOT NULL DEFAULT 0 CHECK (position >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  used_at timestamptz,
  CHECK ((message_id IS NULL AND used_at IS NULL) OR (message_id IS NOT NULL AND used_at IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS message_attachments_message_idx
  ON chat.message_attachments(message_id, position, created_at);
CREATE INDEX IF NOT EXISTS message_attachments_staging_idx
  ON chat.message_attachments(uploader_id, created_at DESC)
  WHERE message_id IS NULL;
-- An attachment can be claimed by exactly one card.
CREATE UNIQUE INDEX IF NOT EXISTS message_attachments_single_use_idx
  ON chat.message_attachments(message_id, id)
  WHERE message_id IS NOT NULL;

ALTER TABLE communities.communities
  ADD COLUMN IF NOT EXISTS allow_member_cards boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS allow_member_all boolean NOT NULL DEFAULT true;

-- Per-user, per-cluster @all opt-out (default on = no row).
CREATE TABLE IF NOT EXISTS notifications.cluster_all_preferences (
  community_id text NOT NULL REFERENCES communities.communities(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users.profiles(id) ON DELETE CASCADE,
  notify_all boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (community_id, user_id)
);

CREATE INDEX IF NOT EXISTS chat_messages_mentions_all_idx
  ON chat.messages(asset_id, created_at DESC)
  WHERE mentions_all = true;
