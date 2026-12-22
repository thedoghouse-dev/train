ALTER TABLE user_settings
    ADD COLUMN IF NOT EXISTS bmr_sex ENUM('male','female') NULL;
