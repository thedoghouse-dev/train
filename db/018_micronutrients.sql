ALTER TABLE nutrition_items ADD COLUMN IF NOT EXISTS micronutrients TEXT NULL;
ALTER TABLE nutrition_entries ADD COLUMN IF NOT EXISTS micronutrients TEXT NULL;
