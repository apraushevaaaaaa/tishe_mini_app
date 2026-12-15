-- Additive, safe to apply to an existing installation. Keep old submissions and observations.
CREATE TABLE IF NOT EXISTS places (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, address TEXT NOT NULL, city TEXT NOT NULL,
  category TEXT NOT NULL, latitude REAL CHECK(latitude BETWEEN -85 AND 85),
  longitude REAL CHECK(longitude BETWEEN -180 AND 180), external_place_id TEXT,
  source TEXT NOT NULL CHECK(source IN ('catalog','legacy','community')),
  match_key TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('published','pending','hidden')),
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS place_match ON places(match_key);
CREATE UNIQUE INDEX IF NOT EXISTS community_match ON places(match_key) WHERE source='community';
CREATE TABLE IF NOT EXISTS sensory_reports (
  id TEXT PRIMARY KEY, place_id TEXT NOT NULL REFERENCES places(id),
  author_id TEXT NOT NULL, noise_level TEXT NOT NULL, lighting TEXT NOT NULL,
  crowd_level TEXT NOT NULL, features TEXT NOT NULL, comment TEXT NOT NULL DEFAULT '',
  observed_at INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
  moderation_status TEXT NOT NULL CHECK(moderation_status IN ('published','pending','hidden')),
  request_key TEXT NOT NULL, digest TEXT NOT NULL, created_place INTEGER NOT NULL DEFAULT 0,
  UNIQUE(author_id,request_key)
);
CREATE INDEX IF NOT EXISTS reports_by_place ON sensory_reports(place_id,moderation_status);
CREATE INDEX IF NOT EXISTS reports_by_owner ON sensory_reports(author_id,created_at);
