CREATE TABLE IF NOT EXISTS routine_days (
    user_id BIGINT UNSIGNED NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    weekday TINYINT UNSIGNED NOT NULL CHECK (weekday <= 6),
    template_id BIGINT UNSIGNED NOT NULL REFERENCES workout_templates(id) ON DELETE CASCADE,
    PRIMARY KEY (user_id,weekday),
    INDEX (template_id)
);

START TRANSACTION;
INSERT IGNORE INTO routine_days (user_id,weekday,template_id)
SELECT user_id,weekday,id FROM workout_templates WHERE weekday BETWEEN 0 AND 6;
UPDATE workout_templates SET weekday=NULL WHERE weekday IS NOT NULL;
COMMIT;
