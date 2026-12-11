-- Run 2: appeals, automatic rules, escalation ladders and dashboard counters.
-- Additive only. Existing clusters keep working with the default ladder and no automatic rules.

ALTER TABLE communities.rules
  ADD COLUMN IF NOT EXISTS severity text NOT NULL DEFAULT 'low'
    CHECK (severity IN ('low','medium','high')),
  ADD COLUMN IF NOT EXISTS enforcement_type text NOT NULL DEFAULT 'manual'
    CHECK (enforcement_type IN ('manual','rate','repeat','links','mentions')),
  ADD COLUMN IF NOT EXISTS enforcement_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS action_mode text NOT NULL DEFAULT 'flag'
    CHECK (action_mode IN ('block','flag','auto')),
  ADD COLUMN IF NOT EXISTS ladder_steps jsonb,
  ADD COLUMN IF NOT EXISTS ladder_window_days integer
    CHECK (ladder_window_days IS NULL OR ladder_window_days BETWEEN 7 AND 90),
  ADD COLUMN IF NOT EXISTS severity_jump_step integer
    CHECK (severity_jump_step IS NULL OR severity_jump_step BETWEEN 1 AND 5);

CREATE TABLE IF NOT EXISTS communities.escalation_ladders (
  community_id text PRIMARY KEY REFERENCES communities.communities(id) ON DELETE CASCADE,
  window_days integer NOT NULL DEFAULT 30 CHECK (window_days BETWEEN 7 AND 90),
  steps jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_by text REFERENCES users.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS moderation.violations (
  id text PRIMARY KEY,
  community_id text NOT NULL REFERENCES communities.communities(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users.profiles(id) ON DELETE CASCADE,
  rule_id text REFERENCES communities.rules(id) ON DELETE SET NULL,
  rule_version integer,
  activity_kind text NOT NULL CHECK (activity_kind IN ('message','member')),
  activity_ref text,
  message_kind text CHECK (message_kind IN ('chat','feed')),
  evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  detection_method text NOT NULL CHECK (detection_method IN ('manual','automatic')),
  status text NOT NULL DEFAULT 'suspected'
    CHECK (status IN ('suspected','reported','confirmed','dismissed','reversed')),
  report_id text REFERENCES moderation.reports(id) ON DELETE SET NULL,
  action_id text REFERENCES moderation.actions(id) ON DELETE SET NULL,
  reviewer_id text REFERENCES users.profiles(id) ON DELETE SET NULL,
  dedupe_key text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS moderation_violations_dedupe_idx
  ON moderation.violations(community_id, dedupe_key)
  WHERE dedupe_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS moderation_violations_member_idx
  ON moderation.violations(community_id, user_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS moderation_violations_queue_idx
  ON moderation.violations(community_id, status, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS moderation_violations_rule_idx
  ON moderation.violations(community_id, rule_id, created_at DESC);

CREATE TABLE IF NOT EXISTS moderation.appeals (
  id text PRIMARY KEY,
  community_id text NOT NULL REFERENCES communities.communities(id) ON DELETE CASCADE,
  action_id text NOT NULL REFERENCES moderation.actions(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users.profiles(id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 500),
  supporting_text text NOT NULL DEFAULT '' CHECK (length(supporting_text) <= 2000),
  status text NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted','under_review','accepted','rejected','withdrawn')),
  reviewer_id text REFERENCES users.profiles(id) ON DELETE SET NULL,
  decision_explanation text NOT NULL DEFAULT '' CHECK (length(decision_explanation) <= 300),
  decided_at timestamptz,
  idempotency_key text,
  decision_key text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS moderation_appeals_one_per_action_idx
  ON moderation.appeals(action_id);
CREATE UNIQUE INDEX IF NOT EXISTS moderation_appeals_idempotency_idx
  ON moderation.appeals(user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS moderation_appeals_decision_key_idx
  ON moderation.appeals(decision_key)
  WHERE decision_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS moderation_appeals_queue_idx
  ON moderation.appeals(community_id, status, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS moderation_appeals_member_idx
  ON moderation.appeals(user_id, created_at DESC);

-- Default ladder for every existing cluster. New clusters get it on first read.
INSERT INTO communities.escalation_ladders (community_id, window_days, steps)
SELECT community.id, 30, '[
  {"count":1,"action":"warning","message":"This is a reminder of the cluster rules."},
  {"count":2,"action":"restrict","durationHours":24,"message":"Posting is paused for 24 hours."},
  {"count":3,"action":"restrict","durationHours":168,"message":"Posting is paused for 7 days."},
  {"count":4,"action":"flag","message":"A moderator will review your next step."}
]'::jsonb
FROM communities.communities community
WHERE community.deleted_at IS NULL
ON CONFLICT (community_id) DO NOTHING;
