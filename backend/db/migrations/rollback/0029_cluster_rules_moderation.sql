DROP TRIGGER IF EXISTS community_audit_log_append_only ON moderation.community_audit_log;
DROP FUNCTION IF EXISTS moderation.community_audit_log_is_append_only();

ALTER TABLE moderation.community_audit_log
  DROP CONSTRAINT IF EXISTS community_audit_log_community_id_fkey;
ALTER TABLE moderation.community_audit_log
  ADD CONSTRAINT community_audit_log_community_id_fkey
  FOREIGN KEY (community_id) REFERENCES communities.communities(id) ON DELETE SET NULL;

DROP TABLE IF EXISTS notifications.notices;

ALTER TABLE communities.member_restrictions DROP COLUMN IF EXISTS source_action_id;

ALTER TABLE chat.messages
  DROP COLUMN IF EXISTS moderator_removed_at,
  DROP COLUMN IF EXISTS moderator_removed_by,
  DROP COLUMN IF EXISTS moderator_hidden;

ALTER TABLE feeds.posts
  DROP COLUMN IF EXISTS moderator_removed_at,
  DROP COLUMN IF EXISTS moderator_removed_by,
  DROP COLUMN IF EXISTS moderator_hidden;

DROP TABLE IF EXISTS moderation.platform_reports;
DROP TABLE IF EXISTS moderation.actions;

DROP INDEX IF EXISTS moderation_reports_retention_idx;
ALTER TABLE moderation.reports
  DROP COLUMN IF EXISTS handled_at,
  DROP COLUMN IF EXISTS is_platform_escalation,
  DROP COLUMN IF EXISTS visible_to_owner_only,
  DROP COLUMN IF EXISTS idempotency_key,
  DROP COLUMN IF EXISTS snapshot,
  DROP COLUMN IF EXISTS rule_version,
  DROP COLUMN IF EXISTS rule_id;

DROP TABLE IF EXISTS communities.rule_acknowledgements;
DROP TABLE IF EXISTS communities.rules;

ALTER TABLE communities.communities
  DROP COLUMN IF EXISTS rules_version,
  DROP COLUMN IF EXISTS rules_required;

DROP INDEX IF EXISTS member_restrictions_user_idx;
