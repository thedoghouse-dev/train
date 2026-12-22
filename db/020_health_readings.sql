ALTER TABLE body_measurements
    ADD COLUMN IF NOT EXISTS height_in DECIMAL(5,2) NULL,
    ADD COLUMN IF NOT EXISTS body_fat_pct DECIMAL(5,2) NULL,
    ADD COLUMN IF NOT EXISTS muscle_mass_lb DECIMAL(6,2) NULL,
    ADD COLUMN IF NOT EXISTS muscle_pct DECIMAL(5,2) NULL,
    ADD COLUMN IF NOT EXISTS skeletal_muscle_pct DECIMAL(5,2) NULL;
CREATE TABLE IF NOT EXISTS health_readings (
    user_id BIGINT UNSIGNED NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    id CHAR(36) NOT NULL,
    measured_on DATE NOT NULL,
    measured_at TIME NOT NULL,
    device ENUM('cuff','oximeter') NOT NULL,
    systolic SMALLINT UNSIGNED NULL,
    diastolic SMALLINT UNSIGNED NULL,
    spo2 TINYINT UNSIGNED NULL,
    pulse SMALLINT UNSIGNED NULL,
    PRIMARY KEY(user_id,id),
    INDEX(user_id,measured_on,measured_at)
);
