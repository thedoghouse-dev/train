CREATE TABLE users (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(254) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE user_settings (
    user_id BIGINT UNSIGNED PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    formula ENUM('epley','brzycki','lombardi','oconner') NOT NULL DEFAULT 'epley',
    theme ENUM('system','light','dark') NOT NULL DEFAULT 'dark'
);
CREATE TABLE sessions (
    token_hash CHAR(64) PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at BIGINT NOT NULL,
    INDEX (user_id, expires_at)
);
CREATE TABLE login_limits (
    client_key CHAR(64) PRIMARY KEY,
    attempts INT NOT NULL,
    window_end BIGINT NOT NULL,
    INDEX (window_end)
);
CREATE TABLE equipment (
    id VARCHAR(32) PRIMARY KEY,
    name VARCHAR(80) NOT NULL
);
CREATE TABLE user_equipment (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    equipment_id VARCHAR(32) NOT NULL REFERENCES equipment(id),
    label VARCHAR(80) NOT NULL,
    quantity SMALLINT UNSIGNED NOT NULL,
    weight_lb DECIMAL(8,2),
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX (user_id, equipment_id, enabled)
);
CREATE TABLE muscle_groups (
    id VARCHAR(24) PRIMARY KEY,
    name VARCHAR(80) NOT NULL
);
CREATE TABLE exercises (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    description TEXT NOT NULL,
    muscle_id VARCHAR(24) NOT NULL REFERENCES muscle_groups(id),
    instructions TEXT NOT NULL,
    tracking ENUM('reps','time','distance') NOT NULL,
    unilateral BOOLEAN NOT NULL,
    measurement ENUM('bodyweight','total','per_dumbbell') NOT NULL,
    dumbbell_count TINYINT UNSIGNED NOT NULL DEFAULT 0,
    estimate BOOLEAN NOT NULL,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    media_url VARCHAR(500) NOT NULL DEFAULT '',
    notes TEXT NOT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX (user_id, active, name)
);
CREATE TABLE exercise_muscle_groups (
    exercise_id BIGINT UNSIGNED NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
    muscle_id VARCHAR(24) NOT NULL REFERENCES muscle_groups(id),
    PRIMARY KEY (exercise_id, muscle_id)
);
CREATE TABLE exercise_equipment (
    exercise_id BIGINT UNSIGNED NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
    equipment_id VARCHAR(32) NOT NULL REFERENCES equipment(id),
    quantity SMALLINT UNSIGNED NOT NULL,
    PRIMARY KEY (exercise_id, equipment_id)
);
CREATE TABLE exercise_visibility (
    user_id BIGINT UNSIGNED NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    exercise_id BIGINT UNSIGNED NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, exercise_id)
);
CREATE TABLE workouts (
    user_id BIGINT UNSIGNED NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    id CHAR(36) NOT NULL,
    version INT UNSIGNED NOT NULL,
    payload_hash CHAR(64) NOT NULL,
    title VARCHAR(100) NOT NULL,
    status ENUM('active','paused','completed') NOT NULL,
    open_slot TINYINT GENERATED ALWAYS AS (IF(status = 'completed', NULL, 1)) PERSISTENT,
    started_at BIGINT NOT NULL,
    finished_at BIGINT,
    notes TEXT NOT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, id),
    UNIQUE (user_id, open_slot),
    INDEX (user_id, status, finished_at)
);
CREATE TABLE workout_exercises (
    user_id BIGINT UNSIGNED NOT NULL,
    workout_id CHAR(36) NOT NULL,
    id CHAR(36) NOT NULL,
    exercise_id BIGINT UNSIGNED NOT NULL REFERENCES exercises(id),
    position SMALLINT UNSIGNED NOT NULL,
    name VARCHAR(100) NOT NULL,
    muscle_id VARCHAR(24) NOT NULL REFERENCES muscle_groups(id),
    tracking ENUM('reps','time','distance') NOT NULL,
    unilateral BOOLEAN NOT NULL,
    measurement ENUM('bodyweight','total','per_dumbbell') NOT NULL,
    dumbbell_count TINYINT UNSIGNED NOT NULL,
    estimate BOOLEAN NOT NULL,
    notes TEXT NOT NULL,
    PRIMARY KEY (user_id, workout_id, id),
    FOREIGN KEY (user_id, workout_id) REFERENCES workouts(user_id, id) ON DELETE CASCADE
);
CREATE TABLE workout_sets (
    user_id BIGINT UNSIGNED NOT NULL,
    workout_id CHAR(36) NOT NULL,
    entry_id CHAR(36) NOT NULL,
    position SMALLINT UNSIGNED NOT NULL,
    side ENUM('both','left','right') NOT NULL,
    kind ENUM('warmup','working') NOT NULL,
    weight_lb DECIMAL(8,2) NOT NULL,
    reps SMALLINT UNSIGNED NOT NULL,
    seconds INT UNSIGNED NOT NULL,
    meters DECIMAL(10,2) NOT NULL,
    tested BOOLEAN NOT NULL,
    rir TINYINT UNSIGNED,
    rpe DECIMAL(3,1),
    tempo VARCHAR(7),
    PRIMARY KEY (user_id, workout_id, entry_id, position),
    FOREIGN KEY (user_id, workout_id, entry_id)
        REFERENCES workout_exercises(user_id, workout_id, id) ON DELETE CASCADE
);
CREATE TABLE personal_records (
    user_id BIGINT UNSIGNED NOT NULL,
    workout_id CHAR(36) NOT NULL,
    exercise_id BIGINT UNSIGNED NOT NULL REFERENCES exercises(id),
    category VARCHAR(24) NOT NULL,
    scope_key VARCHAR(80) NOT NULL,
    value DECIMAL(15,4) NOT NULL,
    achieved_at BIGINT NOT NULL,
    PRIMARY KEY (user_id, exercise_id, category, scope_key),
    FOREIGN KEY (user_id, workout_id) REFERENCES workouts(user_id,id) ON DELETE CASCADE,
    INDEX (user_id, achieved_at)
);
CREATE TABLE workout_templates (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    category ENUM('full','upper','lower','push','pull','custom') NOT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);
CREATE TABLE workout_template_exercises (
    template_id BIGINT UNSIGNED NOT NULL REFERENCES workout_templates(id) ON DELETE CASCADE,
    exercise_id BIGINT UNSIGNED NOT NULL REFERENCES exercises(id),
    position SMALLINT UNSIGNED NOT NULL,
    sets SMALLINT UNSIGNED NOT NULL,
    reps_min SMALLINT UNSIGNED,
    reps_max SMALLINT UNSIGNED,
    weight_lb DECIMAL(8,2),
    rest_seconds SMALLINT UNSIGNED,
    rir TINYINT UNSIGNED,
    notes TEXT,
    PRIMARY KEY (template_id, position)
);
CREATE TABLE body_measurements (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    measured_on DATE NOT NULL,
    weight_lb DECIMAL(6,2),
    waist_in DECIMAL(5,2),
    chest_in DECIMAL(5,2),
    arm_left_in DECIMAL(5,2),
    arm_right_in DECIMAL(5,2),
    thigh_left_in DECIMAL(5,2),
    thigh_right_in DECIMAL(5,2),
    photo_key VARCHAR(255),
    INDEX (user_id, measured_on)
);
CREATE TABLE recovery_logs (
    user_id BIGINT UNSIGNED NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    logged_on DATE NOT NULL,
    sleep_minutes SMALLINT UNSIGNED,
    energy TINYINT UNSIGNED,
    soreness TINYINT UNSIGNED,
    notes TEXT,
    PRIMARY KEY (user_id, logged_on)
);
