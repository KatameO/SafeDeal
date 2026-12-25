CREATE TABLE profiles (
 address text PRIMARY KEY, name text NOT NULL CHECK (length(name) BETWEEN 1 AND 50),
 updated timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE challenges (nonce text PRIMARY KEY, address text NOT NULL, expires bigint NOT NULL);
CREATE TABLE sessions (digest bytea PRIMARY KEY, address text NOT NULL, expires bigint NOT NULL);
CREATE INDEX session_expiry ON sessions(expires);
CREATE INDEX challenge_expiry ON challenges(expires);
