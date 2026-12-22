CREATE TABLE IF NOT EXISTS nutrition_items (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind ENUM('food','recipe') NOT NULL,
    name VARCHAR(120) NOT NULL,
    serving VARCHAR(100) NOT NULL,
    yield_servings DECIMAL(8,2) NOT NULL,
    protein DECIMAL(20,8) NOT NULL,
    carbs DECIMAL(20,8) NOT NULL,
    fat DECIMAL(20,8) NOT NULL,
    INDEX (user_id, name)
);

CREATE TABLE IF NOT EXISTS nutrition_ingredients (
    recipe_id BIGINT UNSIGNED NOT NULL REFERENCES nutrition_items(id) ON DELETE CASCADE,
    position SMALLINT UNSIGNED NOT NULL,
    food_id BIGINT UNSIGNED NOT NULL REFERENCES nutrition_items(id) ON DELETE CASCADE,
    servings DECIMAL(8,2) NOT NULL,
    PRIMARY KEY (recipe_id, position)
);

CREATE TABLE IF NOT EXISTS nutrition_entries (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    logged_on DATE NOT NULL,
    item_id BIGINT UNSIGNED REFERENCES nutrition_items(id) ON DELETE SET NULL,
    name VARCHAR(120) NOT NULL,
    servings DECIMAL(8,2) NOT NULL,
    protein DECIMAL(20,2) NOT NULL,
    carbs DECIMAL(20,2) NOT NULL,
    fat DECIMAL(20,2) NOT NULL,
    INDEX (user_id, logged_on)
);
