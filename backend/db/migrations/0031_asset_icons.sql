-- 0031_asset_icons: nullable icon on assets.assets (Lucide allow-list key or
-- single emoji grapheme, validated by the shared zod schema server-side).
-- Default assets get their effective icon from the slug at read time, so no
-- backfill is needed. Also refreshes stored default descriptions to the
-- current cluster wording ("moderators" -> "admins", "community" -> "cluster").

ALTER TABLE assets.assets ADD COLUMN IF NOT EXISTS icon text;

UPDATE assets.assets
SET description = CASE catalog_key
  WHEN 'announcements' THEN 'Official updates from the owners and admins.'
  WHEN 'guidelines' THEN 'The rules and expectations for this cluster.'
  WHEN 'general' THEN 'The main conversation for everyone in the cluster.'
  WHEN 'tickets' THEN 'Get help from cluster admins.'
  ELSE description
END
WHERE is_default = true AND deleted_at IS NULL;
