DROP INDEX IF EXISTS moderation_appeals_member_idx;
DROP INDEX IF EXISTS moderation_appeals_queue_idx;
DROP INDEX IF EXISTS moderation_appeals_decision_key_idx;
DROP INDEX IF EXISTS moderation_appeals_idempotency_idx;
DROP INDEX IF EXISTS moderation_appeals_one_per_action_idx;
DROP TABLE IF EXISTS moderation.appeals;

DROP INDEX IF EXISTS moderation_violations_rule_idx;
DROP INDEX IF EXISTS moderation_violations_queue_idx;
DROP INDEX IF EXISTS moderation_violations_member_idx;
DROP INDEX IF EXISTS moderation_violations_dedupe_idx;
DROP TABLE IF EXISTS moderation.violations;

DROP TABLE IF EXISTS communities.escalation_ladders;

ALTER TABLE communities.rules
  DROP COLUMN IF EXISTS severity_jump_step,
  DROP COLUMN IF EXISTS ladder_window_days,
  DROP COLUMN IF EXISTS ladder_steps,
  DROP COLUMN IF EXISTS action_mode,
  DROP COLUMN IF EXISTS enforcement_config,
  DROP COLUMN IF EXISTS enforcement_type,
  DROP COLUMN IF EXISTS severity;
