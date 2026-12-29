import "server-only";
import { requestScope } from "./background";
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";

/** Tagged-template SQL; values are always sent as parameters. Returns rows. */
export type Sql = <T = Record<string, unknown>>(strings: TemplateStringsArray, ...values: unknown[]) => Promise<T[]>;

declare global {
  var __sql: NeonQueryFunction<false, false> | undefined;
  var __schemaReady: Promise<void> | undefined;
}

function client(): NeonQueryFunction<false, false> {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not set");
  }
  // Neon's HTTPS driver: no connection pool to manage, works anywhere fetch does.
  globalThis.__sql ??= neon(process.env.DATABASE_URL);
  return globalThis.__sql;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS employees (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  pin_hash TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS time_entries (
  id SERIAL PRIMARY KEY,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  clock_in TIMESTAMPTZ NOT NULL,
  clock_out TIMESTAMPTZ,
  CHECK (clock_out IS NULL OR clock_out >= clock_in)
);
CREATE UNIQUE INDEX IF NOT EXISTS time_entries_one_open
  ON time_entries (employee_id) WHERE clock_out IS NULL;
CREATE INDEX IF NOT EXISTS time_entries_clock_in ON time_entries (clock_in);
ALTER TABLE time_entries ADD COLUMN IF NOT EXISTS end_kind TEXT;
CREATE TABLE IF NOT EXISTS availability (
  id SERIAL PRIMARY KEY,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  available BOOLEAN NOT NULL,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (ends_at > starts_at)
);
CREATE INDEX IF NOT EXISTS availability_range ON availability (starts_at, ends_at);
CREATE TABLE IF NOT EXISTS item_photos (
  item_key TEXT PRIMARY KEY,
  url TEXT,
  checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS user_prefs (
  user_key TEXT PRIMARY KEY,
  people TEXT[] NOT NULL DEFAULT '{}',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS absences (
  id SERIAL PRIMARY KEY,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  kind TEXT NOT NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (employee_id, date)
);
CREATE TABLE IF NOT EXISTS alert_log (
  item_key TEXT NOT NULL,
  kind TEXT NOT NULL,
  first_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sent TEXT[] NOT NULL DEFAULT '{}',
  PRIMARY KEY (item_key, kind)
);
CREATE TABLE IF NOT EXISTS sourcing (
  item_key TEXT PRIMARY KEY,
  decision TEXT,
  assignee TEXT,
  note TEXT,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE sourcing DROP CONSTRAINT IF EXISTS sourcing_decision_check;
ALTER TABLE sourcing ADD CONSTRAINT sourcing_decision_check CHECK (decision IN ('buy', 'bid', 'waiting', 'cancel'));
`;

/** Returns the SQL client, creating tables on first use. */
export async function db(): Promise<Sql> {
  await requestScope(); // database reads happen per request, never at build time
  const sql = client();
  if (!globalThis.__schemaReady) {
    const statements = SCHEMA.split(";").map((q) => q.trim()).filter(Boolean);
    globalThis.__schemaReady = (async () => {
      for (const q of statements) await sql.query(q);
    })();
    globalThis.__schemaReady.catch(() => {
      globalThis.__schemaReady = undefined;
    });
  }
  await globalThis.__schemaReady;
  return sql as unknown as Sql;
}
