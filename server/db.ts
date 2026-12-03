import { existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export type DB = DatabaseSync;
export type Row = Record<string, any>;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  system_role TEXT NOT NULL CHECK (system_role IN ('user','admin')),
  locale TEXT NOT NULL DEFAULT 'pt-BR',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  expires_at INTEGER NOT NULL,
  created_at TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS spaces (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('personal','household')),
  currency TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS memberships (
  space_id TEXT NOT NULL REFERENCES spaces(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  role TEXT NOT NULL CHECK (role IN ('owner','member','viewer')),
  permissions TEXT NOT NULL,
  seen_seq INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (space_id, user_id)
) STRICT;

CREATE TABLE IF NOT EXISTS piggies (
  id TEXT PRIMARY KEY,
  space_id TEXT NOT NULL REFERENCES spaces(id),
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  icon TEXT NOT NULL,
  category TEXT NOT NULL,
  priority TEXT NOT NULL CHECK (priority IN ('low','medium','high')),
  ownership TEXT NOT NULL CHECK (ownership IN ('personal','shared')),
  owner_id TEXT NOT NULL REFERENCES users(id),
  target_minor INTEGER CHECK (target_minor IS NULL OR target_minor > 0),
  target_date TEXT,
  monthly_plan_minor INTEGER CHECK (monthly_plan_minor IS NULL OR monthly_plan_minor > 0),
  objective TEXT NOT NULL DEFAULT 'savings' CHECK (objective IN ('savings','installment')),
  payment_day INTEGER CHECK (payment_day IS NULL OR payment_day BETWEEN 1 AND 31),
  payment_day_from TEXT,
  status TEXT NOT NULL CHECK (status IN ('active','archived')),
  created_at TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS piggy_access (
  piggy_id TEXT NOT NULL REFERENCES piggies(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  level TEXT NOT NULL CHECK (level IN ('view','contribute','manage')),
  PRIMARY KEY (piggy_id, user_id)
) STRICT;

CREATE TABLE IF NOT EXISTS sources (
  id TEXT PRIMARY KEY,
  space_id TEXT NOT NULL REFERENCES spaces(id),
  name TEXT NOT NULL,
  institution TEXT NOT NULL,
  type TEXT NOT NULL,
  currency TEXT NOT NULL,
  description TEXT NOT NULL,
  notes TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active','archived')),
  visibility TEXT NOT NULL CHECK (visibility IN ('personal','shared')),
  owner_id TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
) STRICT;

-- The ledger is the only place money lives. Balances are always derived from it.
CREATE TABLE IF NOT EXISTS ledger (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  space_id TEXT NOT NULL REFERENCES spaces(id),
  kind TEXT NOT NULL,
  piggy_id TEXT REFERENCES piggies(id),
  counter_piggy_id TEXT REFERENCES piggies(id),
  source_id TEXT REFERENCES sources(id),
  amount_minor INTEGER,
  balance_minor INTEGER,
  counter_balance_minor INTEGER,
  currency TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  effective_date TEXT NOT NULL,
  actor_id TEXT NOT NULL REFERENCES users(id),
  changes TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS ledger_space ON ledger(space_id, seq);
CREATE INDEX IF NOT EXISTS ledger_piggy ON ledger(piggy_id);
CREATE INDEX IF NOT EXISTS ledger_counter ON ledger(counter_piggy_id);
CREATE INDEX IF NOT EXISTS ledger_source ON ledger(source_id);

CREATE TABLE IF NOT EXISTS audit_log (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  actor_id TEXT,
  action TEXT NOT NULL,
  detail TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS support_grants (
  id TEXT PRIMARY KEY,
  space_id TEXT NOT NULL REFERENCES spaces(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;

-- Makes a repeated submission of the same request do nothing the second time.
CREATE TABLE IF NOT EXISTS operations (
  id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  result TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, id)
) STRICT;

CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit entries cannot be changed'); END;
CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit entries cannot be deleted'); END;
`;

const VERSION = 4;

/** Brings a database made by an earlier version up to date, after copying it aside. */
function migrate(db: DB, path: string): void {
  const version = db.prepare('PRAGMA user_version').get()!.user_version as number;
  if (version >= VERSION) return;
  const used = db.prepare('SELECT 1 FROM users LIMIT 1').get() !== undefined;
  const backup = `${path}.antes-da-versao-${VERSION}.bak`;
  if (used && path !== ':memory:' && !existsSync(backup)) db.prepare('VACUUM INTO ?').run(backup);
  const addColumn = (name: string, definition: string) => {
    const columns = db.prepare('PRAGMA table_info(piggies)').all().map((c) => c.name);
    if (!columns.includes(name)) db.exec(`ALTER TABLE piggies ADD COLUMN ${name} ${definition}`);
  };
  transaction(db, () => {
    if (version < 1) {
      // Version 1: monthly plans, and the app in Portuguese.
      addColumn('monthly_plan_minor', 'INTEGER CHECK (monthly_plan_minor IS NULL OR monthly_plan_minor > 0)');
      db.exec("UPDATE users SET locale = 'pt-BR' WHERE locale NOT IN ('pt-BR', 'pt-PT')");
      db.exec("UPDATE spaces SET name = 'Pessoal' WHERE kind = 'personal' AND name = 'Personal'");
    }
    // Version 2: money movements can be corrected.
    if (version < 2) db.exec('DROP TRIGGER IF EXISTS ledger_no_update; DROP TRIGGER IF EXISTS ledger_no_delete');
    // Version 3: piggy banks that pay something off in installments.
    addColumn('objective', "TEXT NOT NULL DEFAULT 'savings' CHECK (objective IN ('savings','installment'))");
    // Version 4: the day of the month an installment falls due.
    addColumn('payment_day', 'INTEGER CHECK (payment_day IS NULL OR payment_day BETWEEN 1 AND 31)');
    addColumn('payment_day_from', 'TEXT');
    db.exec(`PRAGMA user_version = ${VERSION}`);
  });
}

export function openDatabase(path: string): DB {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 3000;');
  db.exec(SCHEMA);
  migrate(db, path);
  return db;
}

export const all = (db: DB, sql: string, ...params: any[]): Row[] => db.prepare(sql).all(...params) as Row[];
export const get = (db: DB, sql: string, ...params: any[]): Row | undefined =>
  db.prepare(sql).get(...params) as Row | undefined;
export const run = (db: DB, sql: string, ...params: any[]) => db.prepare(sql).run(...params);

/** One write at a time: checks and inserts happen under the same lock. */
export function transaction<T>(db: DB, work: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
