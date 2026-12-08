CREATE TABLE IF NOT EXISTS items (
  id SERIAL PRIMARY KEY,
  pair TEXT NOT NULL,
  link TEXT NOT NULL,
  exchange TEXT NOT NULL,
  list_type TEXT NOT NULL DEFAULT 'crypto',
  is_actual BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE items ADD COLUMN IF NOT EXISTS refreshed_at TIMESTAMPTZ NULL;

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

CREATE TABLE IF NOT EXISTS knowledge_sections (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS knowledge_articles (
  id SERIAL PRIMARY KEY,
  section_id INT NOT NULL REFERENCES knowledge_sections(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS knowledge_articles_section_id_idx ON knowledge_articles(section_id);

CREATE TABLE IF NOT EXISTS knowledge_topics (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS knowledge_topics_updated_at_idx ON knowledge_topics (updated_at DESC);

CREATE TABLE IF NOT EXISTS emotion_diary_entries (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  mood TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS emotion_diary_entries_updated_at_idx
ON emotion_diary_entries (updated_at DESC);

CREATE TABLE IF NOT EXISTS emotion_ai_context (
  id SMALLINT PRIMARY KEY CHECK (id = 1),
  context_text TEXT NOT NULL DEFAULT '',
  last_analysis TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO emotion_ai_context (id, context_text, last_analysis)
VALUES (1, '', '')
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS financial_goals (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  target_amount NUMERIC(16, 2) NOT NULL CHECK (target_amount > 0),
  current_amount NUMERIC(16, 2) NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS financial_goals_updated_at_idx ON financial_goals (updated_at DESC);
