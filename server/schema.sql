CREATE TABLE IF NOT EXISTS items (
  id SERIAL PRIMARY KEY,
  pair TEXT NOT NULL,
  link TEXT NOT NULL,
  exchange TEXT NOT NULL,
  list_type TEXT NOT NULL DEFAULT 'crypto',
  is_actual BOOLEAN NOT NULL DEFAULT FALSE,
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

CREATE TABLE IF NOT EXISTS page_contents (
  page_key TEXT PRIMARY KEY,
  body TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO page_contents (page_key, body) VALUES ('prompt', ''), ('strategy', '')
ON CONFLICT (page_key) DO NOTHING;
