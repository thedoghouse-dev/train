START TRANSACTION;

INSERT IGNORE INTO equipment (id,name) VALUES ('decline-bench','Decline-capable bench');

INSERT INTO exercises
    (name,description,muscle_id,instructions,tracking,unilateral,measurement,dumbbell_count,estimate,media_url,notes)
SELECT 'Dumbbell Decline Bench Press','Chest press on a decline bench with two dumbbells','chest',
    'Use a bench set to a decline and secure your legs. Lower the dumbbells beside your chest, then press them up with control.',
    'reps',0,'per_dumbbell',2,1,'https://exrx.net/WeightExercises/PectoralSternal/DBDeclineBenchPress',''
WHERE NOT EXISTS (SELECT 1 FROM exercises WHERE user_id IS NULL AND name='Dumbbell Decline Bench Press');

SET @decline_press = (SELECT MIN(id) FROM exercises WHERE user_id IS NULL AND name='Dumbbell Decline Bench Press');

INSERT IGNORE INTO exercise_equipment (exercise_id,equipment_id,quantity)
VALUES (@decline_press,'dumbbell',2),(@decline_press,'decline-bench',1);

INSERT IGNORE INTO exercise_muscle_groups (exercise_id,muscle_id)
VALUES (@decline_press,'shoulders'),(@decline_press,'triceps');

COMMIT;
