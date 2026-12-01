CREATE TABLE IF NOT EXISTS exercise_favorites (
    user_id BIGINT UNSIGNED NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    exercise_id BIGINT UNSIGNED NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
    starred BOOLEAN NOT NULL,
    PRIMARY KEY (user_id, exercise_id)
);
