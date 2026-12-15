-- Revert 0032_notification_cards_all (additive migration; drop in reverse).

DROP INDEX IF EXISTS chat.message_attachments_single_use_idx;
DROP INDEX IF EXISTS chat.message_attachments_staging_idx;
DROP INDEX IF EXISTS chat.message_attachments_message_idx;
DROP TABLE IF EXISTS chat.message_attachments;

ALTER TABLE chat.messages DROP CONSTRAINT IF EXISTS chat_messages_card_shape_chk;
ALTER TABLE chat.messages DROP COLUMN IF EXISTS mentions_all;
ALTER TABLE chat.messages DROP COLUMN IF EXISTS card_tone;
ALTER TABLE chat.messages DROP COLUMN IF EXISTS card_body;
ALTER TABLE chat.messages DROP COLUMN IF EXISTS card_title;
ALTER TABLE chat.messages DROP COLUMN IF EXISTS kind;

DROP TABLE IF EXISTS notifications.cluster_all_preferences;
DROP INDEX IF EXISTS chat_messages_mentions_all_idx;

ALTER TABLE communities.communities DROP COLUMN IF EXISTS allow_member_all;
ALTER TABLE communities.communities DROP COLUMN IF EXISTS allow_member_cards;
