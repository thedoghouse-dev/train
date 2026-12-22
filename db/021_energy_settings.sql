ALTER TABLE user_settings
    ADD COLUMN IF NOT EXISTS basal_kcal SMALLINT UNSIGNED NULL,
    ADD COLUMN IF NOT EXISTS activity_level ENUM('easy','active','vigorous') NOT NULL DEFAULT 'easy';
