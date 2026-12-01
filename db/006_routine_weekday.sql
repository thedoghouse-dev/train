-- The temporary default identifies pre-migration routines, including on a retry.
ALTER TABLE workout_templates ADD COLUMN IF NOT EXISTS weekday TINYINT NULL DEFAULT -1;

UPDATE workout_templates AS t
LEFT JOIN (
    SELECT user_id, category,
        COALESCE(MIN(CASE WHEN (category='upper' AND BINARY name='Thursday Upper Body')
                                OR (category='lower' AND BINARY name='Friday Lower Body') THEN id END),
                 CASE WHEN COUNT(*)=1 THEN MIN(id) END) AS chosen
    FROM workout_templates
    WHERE category IN ('upper','lower')
    GROUP BY user_id,category
) AS prev ON t.id=prev.chosen
SET t.weekday=CASE WHEN prev.category='upper' THEN 4 WHEN prev.category='lower' THEN 5 ELSE NULL END
WHERE t.weekday=-1;

ALTER TABLE workout_templates ALTER COLUMN weekday SET DEFAULT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS routine_home_day ON workout_templates(user_id,weekday);
