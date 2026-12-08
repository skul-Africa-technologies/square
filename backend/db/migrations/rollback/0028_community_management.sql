ALTER TABLE communities.memberships
  DROP CONSTRAINT IF EXISTS memberships_role_check;

UPDATE communities.memberships
SET role = 'moderator'
WHERE role = 'admin';

ALTER TABLE communities.memberships
  ADD CONSTRAINT memberships_role_check
  CHECK (role IN ('owner', 'moderator', 'member'));

UPDATE assets.assets
SET can_read_roles = array_replace(can_read_roles, 'admin', 'moderator'),
    can_post_roles = array_replace(can_post_roles, 'admin', 'moderator'),
    can_pin_roles = array_replace(can_pin_roles, 'admin', 'moderator');

ALTER TABLE assets.assets
  ALTER COLUMN can_read_roles SET DEFAULT ARRAY['owner','moderator','member'],
  ALTER COLUMN can_post_roles SET DEFAULT ARRAY['owner','moderator','member'],
  ALTER COLUMN can_pin_roles SET DEFAULT ARRAY['owner','moderator'];

ALTER TABLE communities.communities
  DROP COLUMN IF EXISTS guidelines,
  DROP COLUMN IF EXISTS icon_version;
