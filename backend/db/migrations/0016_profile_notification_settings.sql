ALTER TABLE users.profiles
  ADD COLUMN IF NOT EXISTS skills jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS links jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS notification_settings jsonb NOT NULL DEFAULT '{
    "directMessages": true,
    "mentions": true,
    "replies": true,
    "eventReminders": true,
    "communityAnnouncements": true,
    "birthdays": false,
    "reactions": false,
    "inApp": true,
    "email": true
  }'::jsonb;
