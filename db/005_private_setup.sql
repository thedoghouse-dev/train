CREATE TABLE IF NOT EXISTS setup_invites (
    token_hash CHAR(64) PRIMARY KEY,
    expires_at BIGINT NOT NULL
);
