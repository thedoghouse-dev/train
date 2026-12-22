ALTER TABLE nutrition_items ADD COLUMN IF NOT EXISTS serving_grams DECIMAL(9,2) NULL;
ALTER TABLE nutrition_entries
    MODIFY servings DECIMAL(16,8) NOT NULL,
    ADD COLUMN IF NOT EXISTS eaten_grams DECIMAL(9,2) NULL,
    ADD COLUMN IF NOT EXISTS serving_grams DECIMAL(9,2) NULL;

CREATE TABLE IF NOT EXISTS nutrition_meal_receipts (
    user_id BIGINT UNSIGNED NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    request_id CHAR(36) NOT NULL,
    request_hash CHAR(64) NOT NULL,
    PRIMARY KEY (user_id, request_id)
);
