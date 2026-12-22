CREATE TABLE IF NOT EXISTS nutrition_packages (
    item_id BIGINT UNSIGNED PRIMARY KEY REFERENCES nutrition_items(id) ON DELETE CASCADE,
    user_id BIGINT UNSIGNED NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    request_id CHAR(36) NOT NULL,
    request_hash CHAR(64) NOT NULL,
    photos MEDIUMTEXT NOT NULL,
    ingredient_text TEXT NOT NULL,
    label_calories SMALLINT UNSIGNED NULL,
    servings_per_package VARCHAR(60) NOT NULL,
    UNIQUE (user_id, request_id)
);
