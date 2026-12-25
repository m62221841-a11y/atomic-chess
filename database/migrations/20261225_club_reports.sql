BEGIN;

CREATE TABLE IF NOT EXISTS club_reports (
  id BIGSERIAL PRIMARY KEY,
  reporter_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  club_id BIGINT REFERENCES clubs(id) ON DELETE SET NULL,
  reason VARCHAR(100) NOT NULL,
  details TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'reviewing', 'resolved', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS club_reports_status_idx
  ON club_reports(status, created_at DESC);

COMMIT;
