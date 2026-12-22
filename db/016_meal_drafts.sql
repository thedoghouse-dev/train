CREATE TABLE IF NOT EXISTS nutrition_meal_drafts (
    user_id BIGINT UNSIGNED NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    id CHAR(36) NOT NULL,
    logged_on DATE NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    image MEDIUMTEXT NOT NULL,
    revision INT UNSIGNED NOT NULL DEFAULT 1,
    details TEXT NOT NULL,
    PRIMARY KEY (user_id,id),
    INDEX (user_id,created_at)
);
