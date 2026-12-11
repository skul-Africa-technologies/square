-- Run 1: cluster rules, reports and moderation.
-- Additive only. Existing clusters keep working with zero rules.

ALTER TABLE communities.communities
  ADD COLUMN IF NOT EXISTS rules_required boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS rules_version integer NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS communities.rules (
  id text PRIMARY KEY,
  community_id text NOT NULL REFERENCES communities.communities(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 80),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 500),
  category text NOT NULL CHECK (category IN ('conduct','content','promotion','safety','other')),
  position integer NOT NULL DEFAULT 0 CHECK (position >= 0),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived')),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_by text REFERENCES users.profiles(id) ON DELETE SET NULL,
  updated_by text REFERENCES users.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS community_rules_list_idx
  ON communities.rules(community_id, status, position, created_at);
CREATE INDEX IF NOT EXISTS community_rules_community_idx
  ON communities.rules(community_id, id);

CREATE TABLE IF NOT EXISTS communities.rule_acknowledgements (
  community_id text NOT NULL REFERENCES communities.communities(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users.profiles(id) ON DELETE CASCADE,
  rules_version integer NOT NULL CHECK (rules_version >= 0),
  acknowledged_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (community_id, user_id)
);

CREATE INDEX IF NOT EXISTS rule_acknowledgements_user_idx
  ON communities.rule_acknowledgements(user_id, community_id);

-- Report, snapshot and consent fields on the existing report table.
ALTER TABLE moderation.reports
  ADD COLUMN IF NOT EXISTS rule_id text REFERENCES communities.rules(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS rule_version integer,
  ADD COLUMN IF NOT EXISTS snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS idempotency_key text,
  ADD COLUMN IF NOT EXISTS visible_to_owner_only boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_platform_escalation boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS handled_at timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS moderation_reports_one_per_target_idx
  ON moderation.reports(community_id, reporter_id, target_kind, target_id);
CREATE UNIQUE INDEX IF NOT EXISTS moderation_reports_idempotency_idx
  ON moderation.reports(reporter_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS moderation_reports_target_idx
  ON moderation.reports(community_id, target_kind, target_id, created_at DESC);
CREATE INDEX IF NOT EXISTS moderation_reports_snapshot_retention_idx
  ON moderation.reports(created_at);

CREATE TABLE IF NOT EXISTS moderation.actions (
  id text PRIMARY KEY,
  community_id text NOT NULL REFERENCES communities.communities(id) ON DELETE CASCADE,
  report_id text REFERENCES moderation.reports(id) ON DELETE SET NULL,
  actor_id text NOT NULL REFERENCES users.profiles(id) ON DELETE RESTRICT,
  target_user_id text REFERENCES users.profiles(id) ON DELETE SET NULL,
  action text NOT NULL CHECK (action IN ('dismiss','hide','warn','restrict','remove','ban','revoke')),
  reason text NOT NULL DEFAULT '' CHECK (length(reason) <= 500),
  rule_id text REFERENCES communities.rules(id) ON DELETE SET NULL,
  rule_version integer,
  expires_at timestamptz,
  revoked_at timestamptz,
  revoked_by text REFERENCES users.profiles(id) ON DELETE SET NULL,
  idempotency_key text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS moderation_actions_idempotency_idx
  ON moderation.actions(actor_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS moderation_actions_target_idx
  ON moderation.actions(community_id, target_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS moderation_actions_community_idx
  ON moderation.actions(community_id, created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS moderation.platform_reports (
  id text PRIMARY KEY,
  community_id text REFERENCES communities.communities(id) ON DELETE SET NULL,
  reporter_id text NOT NULL REFERENCES users.profiles(id) ON DELETE CASCADE,
  target_kind text NOT NULL CHECK (target_kind IN ('message','user','cluster')),
  target_id text,
  reason text NOT NULL CHECK (length(reason) BETWEEN 1 AND 80),
  note text NOT NULL DEFAULT '' CHECK (length(note) <= 300),
  snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  source_report_id text REFERENCES moderation.reports(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS platform_reports_created_idx
  ON moderation.platform_reports(created_at DESC, id DESC);

-- The moderation tables are one cluster's data. Keep member lookup indexed for the hot path.
CREATE INDEX IF NOT EXISTS member_restrictions_user_idx
  ON communities.member_restrictions(community_id, user_id, restriction, expires_at);

ALTER TABLE communities.member_restrictions
  ADD COLUMN IF NOT EXISTS source_action_id text REFERENCES moderation.actions(id) ON DELETE SET NULL;

-- A moderator removal keeps the original text for the cluster's admins.
ALTER TABLE chat.messages
  ADD COLUMN IF NOT EXISTS moderator_hidden boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS moderator_removed_by text REFERENCES users.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS moderator_removed_at timestamptz;

ALTER TABLE feeds.posts
  ADD COLUMN IF NOT EXISTS moderator_hidden boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS moderator_removed_by text REFERENCES users.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS moderator_removed_at timestamptz;

-- Notices reuse the existing notifications schema and respect the existing preference table.
CREATE TABLE IF NOT EXISTS notifications.notices (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users.profiles(id) ON DELETE CASCADE,
  community_id text REFERENCES communities.communities(id) ON DELETE CASCADE,
  kind text NOT NULL,
  title text NOT NULL CHECK (length(title) <= 160),
  body text NOT NULL DEFAULT '' CHECK (length(body) <= 1000),
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  dedupe_key text,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS notices_dedupe_idx
  ON notifications.notices(user_id, dedupe_key)
  WHERE dedupe_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS notices_inbox_idx
  ON notifications.notices(user_id, created_at DESC, id DESC);

-- Report snapshots are private evidence. They are kept for 90 days.
CREATE INDEX IF NOT EXISTS moderation_reports_retention_idx
  ON moderation.reports(handled_at)
  WHERE handled_at IS NOT NULL;

-- Append-only audit log. The application role can insert and read only.
CREATE OR REPLACE FUNCTION moderation.community_audit_log_is_append_only()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF EXISTS (SELECT 1 FROM communities.communities WHERE id = OLD.community_id) THEN
      RAISE EXCEPTION 'community_audit_log rows cannot be deleted';
    END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF EXISTS (SELECT 1 FROM communities.communities WHERE id = OLD.community_id) THEN
      RAISE EXCEPTION 'community_audit_log rows cannot be updated';
    END IF;
    RETURN NEW;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS community_audit_log_append_only ON moderation.community_audit_log;
CREATE TRIGGER community_audit_log_append_only
  BEFORE UPDATE OR DELETE ON moderation.community_audit_log
  FOR EACH ROW EXECUTE FUNCTION moderation.community_audit_log_is_append_only();

-- Audit rows follow the cluster's hard delete. SET NULL would UPDATE the row, so cascade.
ALTER TABLE moderation.community_audit_log
  DROP CONSTRAINT IF EXISTS community_audit_log_community_id_fkey;
ALTER TABLE moderation.community_audit_log
  ADD CONSTRAINT community_audit_log_community_id_fkey
  FOREIGN KEY (community_id) REFERENCES communities.communities(id) ON DELETE CASCADE;
