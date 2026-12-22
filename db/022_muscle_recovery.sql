ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS profile_age TINYINT UNSIGNED NULL;

CREATE TABLE IF NOT EXISTS muscle_soreness_flags (
    user_id BIGINT UNSIGNED NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    logged_on DATE NOT NULL,
    muscle_id VARCHAR(24) NOT NULL REFERENCES muscle_groups(id),
    PRIMARY KEY (user_id, logged_on, muscle_id)
);
