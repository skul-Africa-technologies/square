-- Revert 0031_asset_icons: drop the nullable icon column (additive, reversible).
-- Stored default descriptions are left as-is; they are display text, not data.

ALTER TABLE assets.assets DROP COLUMN IF EXISTS icon;
