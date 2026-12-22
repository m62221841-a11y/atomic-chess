BEGIN;
ALTER TABLE tournaments
 ADD COLUMN IF NOT EXISTS category VARCHAR(16) NOT NULL DEFAULT 'league',
 ADD COLUMN IF NOT EXISTS entry_amount NUMERIC(12,0) NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS prize_amount NUMERIC(12,0) NOT NULL DEFAULT 0;
DO $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='tournaments_category_check' AND conrelid='tournaments'::regclass) THEN
  ALTER TABLE tournaments ADD CONSTRAINT tournaments_category_check CHECK (category IN ('league','competition'));
 END IF;
END $$;
UPDATE tournaments SET category='league',entry_amount=0,prize_amount=0 WHERE category IS NULL OR category NOT IN ('league','competition');
COMMIT;