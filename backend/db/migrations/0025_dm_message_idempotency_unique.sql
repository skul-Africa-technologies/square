-- Older databases created dm.messages in 0002 before the unique key was
-- introduced in 0004. Preserve duplicate messages while clearing duplicate
-- idempotency keys, then enforce the key required by the send upsert.
WITH duplicate_client_ids AS (
  SELECT id,
         row_number() OVER (
           PARTITION BY conversation_id, client_msg_id
           ORDER BY created_at, id
         ) AS duplicate_number
  FROM dm.messages
  WHERE client_msg_id IS NOT NULL
)
UPDATE dm.messages AS message
SET client_msg_id = NULL
FROM duplicate_client_ids AS duplicate
WHERE message.id = duplicate.id
  AND duplicate.duplicate_number > 1;

CREATE UNIQUE INDEX IF NOT EXISTS dm_messages_conversation_client_msg_id_idx
  ON dm.messages (conversation_id, client_msg_id);
