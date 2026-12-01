UPDATE exercises
SET media_url = CASE name
    WHEN 'Close-grip push-up' THEN 'https://www.muscleandfitness.com/exercise/workouts/chest-exercises/close-hands-pushup/'
    WHEN 'Seated dumbbell shoulder press' THEN 'https://www.muscleandfitness.com/workouts/workout-tips/back-2-basics-seated-dumbbell-press/'
    WHEN 'One-arm dumbbell row' THEN 'https://www.acefitness.org/resources/everyone/exercise-library/126/single-arm-row/'
END
WHERE user_id IS NULL AND (
    (name = 'Close-grip push-up' AND media_url = 'https://www.muscleandstrength.com/exercises/close-grip-push-up.html')
    OR (name = 'Seated dumbbell shoulder press' AND media_url = 'https://www.muscleandstrength.com/exercises/seated-dumbbell-press.html')
    OR (name = 'One-arm dumbbell row' AND media_url = 'https://www.muscleandstrength.com/exercises/one-arm-dumbbell-row.html')
);
