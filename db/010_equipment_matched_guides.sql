UPDATE exercises
SET media_url = CASE name
    WHEN 'Dumbbell triceps kickback' THEN 'https://www.acefitness.org/resources/everyone/exercise-library/55/triceps-kickback/'
    WHEN 'Standing calf raise' THEN 'https://www.acefitness.org/resources/everyone/exercise-library/73/standing-calf-raises-wall/'
END
WHERE user_id IS NULL AND (
    (name = 'Dumbbell triceps kickback' AND media_url = 'https://www.muscleandstrength.com/exercises/tricep-kickback.html')
    OR (name = 'Standing calf raise' AND media_url = 'https://www.acefitness.org/resources/everyone/exercise-library/51/calf-raises/')
);
