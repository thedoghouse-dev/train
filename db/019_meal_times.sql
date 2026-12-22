ALTER TABLE nutrition_entries ADD COLUMN IF NOT EXISTS eaten_at TIME NULL;
ALTER TABLE nutrition_meal_drafts ADD COLUMN IF NOT EXISTS eaten_at TIME NULL;
