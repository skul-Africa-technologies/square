CREATE TABLE IF NOT EXISTS users.feedback (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users.profiles(id) ON DELETE CASCADE,
  category text NOT NULL CHECK (category IN ('bug','idea','other')),
  message text NOT NULL,
  screenshot_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE SCHEMA IF NOT EXISTS notifications;
CREATE TABLE IF NOT EXISTS notifications.community_preferences (
  community_id text NOT NULL REFERENCES communities.communities(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users.profiles(id) ON DELETE CASCADE,
  value text NOT NULL CHECK (value IN ('all','mentions','muted')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (community_id,user_id)
);
