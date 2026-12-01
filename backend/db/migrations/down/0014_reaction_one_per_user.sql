-- Revert 0014_reaction_one_per_user: restore the (message_id, user_id, emoji)
-- primary key. Existing rows already satisfy it (one row per user per message).

ALTER TABLE chat.reactions DROP CONSTRAINT IF EXISTS chat_reactions_message_user_key;
ALTER TABLE dm.reactions DROP CONSTRAINT IF EXISTS dm_reactions_message_user_key;

ALTER TABLE chat.reactions ADD CONSTRAINT reactions_pkey PRIMARY KEY (message_id, user_id, emoji);
ALTER TABLE dm.reactions ADD CONSTRAINT reactions_pkey PRIMARY KEY (message_id, user_id, emoji);

SELECT chat.reconcile_reaction_counts();
SELECT dm.reconcile_reaction_counts();