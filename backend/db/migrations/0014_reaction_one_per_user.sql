-- One reaction per user per message.
-- Replace the old unique (message_id, user_id, emoji) with (message_id, user_id):
-- keep each user's latest reaction on a message, drop the rest, then rebuild
-- reaction_counts in this same transaction.

DELETE FROM chat.reactions a
USING chat.reactions b
WHERE a.message_id = b.message_id
  AND a.user_id = b.user_id
  AND (a.created_at, a.emoji) < (b.created_at, b.emoji);

DELETE FROM dm.reactions a
USING dm.reactions b
WHERE a.message_id = b.message_id
  AND a.user_id = b.user_id
  AND (a.created_at, a.emoji) < (b.created_at, b.emoji);

ALTER TABLE chat.reactions DROP CONSTRAINT IF EXISTS reactions_pkey;
ALTER TABLE dm.reactions DROP CONSTRAINT IF EXISTS reactions_pkey;

ALTER TABLE chat.reactions ADD CONSTRAINT chat_reactions_message_user_key UNIQUE (message_id, user_id);
ALTER TABLE dm.reactions ADD CONSTRAINT dm_reactions_message_user_key UNIQUE (message_id, user_id);

SELECT chat.reconcile_reaction_counts();
SELECT dm.reconcile_reaction_counts();