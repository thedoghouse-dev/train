UPDATE exercises
SET media_url = 'https://www.acefitness.org/resources/everyone/exercise-library/101/side-plank-with-straight-leg/'
WHERE user_id IS NULL
  AND name = 'Side plank'
  AND media_url = 'https://www.muscleandstrength.com/exercises/side-hover.html';
