-- Rollback 010_asset_usage_type.sql
ALTER TABLE `assets`
  DROP COLUMN IF EXISTS `usage_type`;
