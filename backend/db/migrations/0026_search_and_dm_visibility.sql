ALTER TABLE dm.conversations
  ADD COLUMN IF NOT EXISTS last_message_id text;

UPDATE dm.conversations conversation
SET last_message_id = (
  SELECT message.id
  FROM dm.messages message
  WHERE message.conversation_id = conversation.id
  ORDER BY message.seq DESC, message.id DESC
  LIMIT 1
)
WHERE conversation.last_message_id IS NULL
  AND EXISTS (
    SELECT 1
    FROM dm.messages message
    WHERE message.conversation_id = conversation.id
  );

CREATE INDEX IF NOT EXISTS profiles_search_username_prefix_idx
  ON users.profiles (lower(username) text_pattern_ops, id)
  WHERE deleted_at IS NULL AND discoverable = true;

CREATE INDEX IF NOT EXISTS profiles_search_display_name_prefix_idx
  ON users.profiles (lower(display_name) text_pattern_ops, id)
  WHERE deleted_at IS NULL AND discoverable = true AND display_name IS NOT NULL;

CREATE INDEX IF NOT EXISTS communities_search_name_prefix_idx
  ON communities.communities (lower(name) text_pattern_ops, id)
  WHERE deleted_at IS NULL AND is_public = true;

CREATE INDEX IF NOT EXISTS communities_search_slug_prefix_idx
  ON communities.communities (lower(slug) text_pattern_ops, id)
  WHERE deleted_at IS NULL AND is_public = true;

CREATE INDEX IF NOT EXISTS profiles_new_school_recent_idx
  ON users.profiles (school_id, joined_at DESC, id DESC)
  WHERE deleted_at IS NULL AND discoverable = true;

CREATE INDEX IF NOT EXISTS profiles_new_recent_idx
  ON users.profiles (joined_at DESC, id DESC)
  WHERE deleted_at IS NULL AND discoverable = true;

CREATE INDEX IF NOT EXISTS dm_messages_conversation_seq_desc_idx
  ON dm.messages (conversation_id, seq DESC, id DESC);
