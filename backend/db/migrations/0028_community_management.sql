ALTER TABLE communities.memberships
  DROP CONSTRAINT IF EXISTS memberships_role_check;

UPDATE communities.memberships
SET role = 'admin'
WHERE role = 'moderator';

ALTER TABLE communities.memberships
  ADD CONSTRAINT memberships_role_check
  CHECK (role IN ('owner', 'admin', 'member'));

ALTER TABLE assets.assets
  DROP CONSTRAINT IF EXISTS assets_can_read_roles_check,
  DROP CONSTRAINT IF EXISTS assets_can_post_roles_check;

UPDATE assets.assets
SET can_read_roles = array_replace(can_read_roles, 'moderator', 'admin'),
    can_post_roles = array_replace(can_post_roles, 'moderator', 'admin'),
    can_pin_roles = array_replace(can_pin_roles, 'moderator', 'admin');

ALTER TABLE assets.assets
  ADD CONSTRAINT assets_can_read_roles_check
    CHECK (can_read_roles <@ ARRAY['owner','admin','member']::text[]),
  ADD CONSTRAINT assets_can_post_roles_check
    CHECK (can_post_roles <@ ARRAY['owner','admin','member']::text[]);

ALTER TABLE assets.assets
  ALTER COLUMN can_read_roles SET DEFAULT ARRAY['owner','admin','member'],
  ALTER COLUMN can_post_roles SET DEFAULT ARRAY['owner','admin','member'],
  ALTER COLUMN can_pin_roles SET DEFAULT ARRAY['owner','admin'];

ALTER TABLE communities.communities
  ADD COLUMN IF NOT EXISTS guidelines text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS icon_version integer NOT NULL DEFAULT 1;

UPDATE assets.assets
SET is_default = true,
    can_read_roles = ARRAY['owner','admin','member'],
    can_post_roles = ARRAY['owner','admin'],
    can_pin_roles = ARRAY['owner','admin']
WHERE catalog_key = 'support' AND deleted_at IS NULL;

INSERT INTO assets.assets (
  id,community_id,catalog_key,name,slug,kind,category,description,is_default,
  hidden_from_members,can_read_roles,can_post_roles,can_pin_roles,is_public,sort_order
)
SELECT gen_random_uuid()::text,community.id,'tickets','tickets','tickets','chat','Community',
       'Get help from community admins.',true,false,
       ARRAY['owner','admin','member'],ARRAY['owner','admin'],ARRAY['owner','admin'],true,
       COALESCE((SELECT MAX(asset.sort_order) + 1 FROM assets.assets asset WHERE asset.community_id=community.id),0)
FROM communities.communities community
WHERE community.deleted_at IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM assets.assets asset
    WHERE asset.community_id=community.id AND asset.catalog_key='tickets' AND asset.deleted_at IS NULL
  );

INSERT INTO assets.assets (
  id,community_id,catalog_key,name,slug,kind,category,description,is_default,
  hidden_from_members,can_read_roles,can_post_roles,can_pin_roles,is_public,sort_order
)
SELECT gen_random_uuid()::text,community.id,'support','support','support','chat','Community',
       'Ask questions and get help from admins.',true,false,
       ARRAY['owner','admin','member'],ARRAY['owner','admin'],ARRAY['owner','admin'],true,
       COALESCE((SELECT MAX(asset.sort_order) + 1 FROM assets.assets asset WHERE asset.community_id=community.id),0)
FROM communities.communities community
WHERE community.deleted_at IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM assets.assets asset
    WHERE asset.community_id=community.id AND asset.catalog_key='support' AND asset.deleted_at IS NULL
  );
