ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS rest_seconds SMALLINT UNSIGNED NOT NULL DEFAULT 90;

ALTER TABLE workout_exercises
    ADD COLUMN IF NOT EXISTS target_sets SMALLINT UNSIGNED,
    ADD COLUMN IF NOT EXISTS target_reps_min SMALLINT UNSIGNED,
    ADD COLUMN IF NOT EXISTS target_reps_max SMALLINT UNSIGNED,
    ADD COLUMN IF NOT EXISTS target_weight_lb DECIMAL(8,2),
    ADD COLUMN IF NOT EXISTS target_rest_seconds SMALLINT UNSIGNED,
    ADD COLUMN IF NOT EXISTS target_rir TINYINT UNSIGNED;

START TRANSACTION;

INSERT INTO exercises
    (name,description,muscle_id,instructions,tracking,unilateral,measurement,dumbbell_count,estimate,notes)
SELECT 'Incline dumbbell press','Upper-chest press with two dumbbells','chest',
    'Set an adjustable bench to a low incline. With your feet planted, lower the dumbbells beside your upper chest, then press up with control.',
    'reps',0,'per_dumbbell',2,1,''
WHERE NOT EXISTS (SELECT 1 FROM exercises WHERE user_id IS NULL AND name='Incline dumbbell press');

SET @incline_press = (SELECT MIN(id) FROM exercises WHERE user_id IS NULL AND name='Incline dumbbell press');

INSERT IGNORE INTO exercise_equipment (exercise_id,equipment_id,quantity)
VALUES (@incline_press,'dumbbell',2),(@incline_press,'adjustable-bench',1);

INSERT IGNORE INTO exercise_muscle_groups (exercise_id,muscle_id)
VALUES (@incline_press,'shoulders'),(@incline_press,'triceps');

COMMIT;
