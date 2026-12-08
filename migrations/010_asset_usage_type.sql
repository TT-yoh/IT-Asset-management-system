-- ============================================================================
-- OmniAsset Migration: 010_asset_usage_type.sql
-- Description: How a device that is not with one person is used.
--   SHARED  = used by a department, or by the whole branch when department_id
--             is NULL (a shared printer, a switch, a reception PC).
--   STORAGE = a spare kept in storage.
--   NULL    = with a person (assigned_to_user_id is set), or not yet known.
-- Before this, "whole branch" and "in storage" were saved identically (no
-- person, no department), so the app could not tell them apart.
-- Additive only. Existing unassigned devices are classified from what they
-- already record. A device returned by a person keeps that person's
-- department, so a department alone does not mean "shared":
--   SHARED  when it has a department AND (a location in the branch was
--           recorded, or it was never checked out to anyone);
--   STORAGE otherwise.
-- ============================================================================

ALTER TABLE `assets`
  ADD COLUMN IF NOT EXISTS `usage_type` ENUM('SHARED', 'STORAGE') DEFAULT NULL AFTER `department_name`;

UPDATE `assets` a
SET a.`usage_type` = CASE
  WHEN a.`department_id` IS NOT NULL AND a.`department_id` <> ''
   AND (
     (a.`location_detail` IS NOT NULL AND a.`location_detail` <> '')
     OR NOT EXISTS (SELECT 1 FROM `checkouts` c WHERE c.`asset_id` = a.`id`)
   )
  THEN 'SHARED'
  ELSE 'STORAGE'
END
WHERE (a.`assigned_to_user_id` IS NULL OR a.`assigned_to_user_id` = '')
  AND a.`usage_type` IS NULL;
