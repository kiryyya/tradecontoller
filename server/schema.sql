CREATE TABLE IF NOT EXISTS items (
  id SERIAL PRIMARY KEY,
  pair TEXT NOT NULL,
  link TEXT NOT NULL,
  exchange TEXT NOT NULL,
  list_type TEXT NOT NULL DEFAULT 'crypto',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS items_list_pair_link_unique_idx
ON items (list_type, pair, link);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'items_list_type_check'
  ) THEN
    ALTER TABLE items
    ADD CONSTRAINT items_list_type_check CHECK (list_type IN ('crypto', 'fonda'));
  END IF;
END
$$;
