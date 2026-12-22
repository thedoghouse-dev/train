ALTER TABLE user_settings
    ADD COLUMN IF NOT EXISTS baseline_activity ENUM('easy','active','vigorous') NOT NULL DEFAULT 'easy';
