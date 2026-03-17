import { pool } from './db.js'

const createUsersTableQuery = `
  CREATE TABLE IF NOT EXISTS items (
    id SERIAL PRIMARY KEY,
    pair TEXT NOT NULL,
    link TEXT NOT NULL,
    exchange TEXT NOT NULL,
    list_type TEXT NOT NULL DEFAULT 'crypto',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
`

const addListTypeColumnQuery = `
  ALTER TABLE items
  ADD COLUMN IF NOT EXISTS list_type TEXT NOT NULL DEFAULT 'crypto';
`

const dropLegacyUniqueIndexQuery = `
  DROP INDEX IF EXISTS items_pair_link_unique_idx;
`

const createItemsListUniqueIndexQuery = `
  CREATE UNIQUE INDEX IF NOT EXISTS items_list_pair_link_unique_idx
  ON items (list_type, pair, link);
`

const createListTypeCheckQuery = `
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
`

async function initDb() {
  try {
    await pool.query(createUsersTableQuery)
    await pool.query(addListTypeColumnQuery)
    await pool.query(dropLegacyUniqueIndexQuery)
    await pool.query(createItemsListUniqueIndexQuery)
    await pool.query(createListTypeCheckQuery)
    console.log('Database initialized: items table is ready.')
  } catch (error) {
    console.error('Failed to initialize database:', error)
    process.exitCode = 1
  } finally {
    await pool.end()
  }
}

initDb()
