BEGIN;

CREATE TABLE IF NOT EXISTS demo_payment_transactions (
  id BIGSERIAL PRIMARY KEY,
  transaction_id VARCHAR(64) NOT NULL UNIQUE,
  tournament_id BIGINT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount NUMERIC(12,0) NOT NULL DEFAULT 0 CHECK (amount >= 0),
  status VARCHAR(10) NOT NULL CHECK (status IN ('success', 'failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS demo_payment_transactions_user_created_idx
  ON demo_payment_transactions(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS demo_payment_transactions_tournament_created_idx
  ON demo_payment_transactions(tournament_id, created_at DESC);

COMMIT;
