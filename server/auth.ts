import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { Locale, SystemSettings, User } from '../shared/types.ts';
import { get, run, type DB, type Row } from './db.ts';
import { AppError } from './errors.ts';

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const key = scryptSync(password, salt, 64, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return `${salt.toString('hex')}:${key.toString('hex')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, key] = stored.split(':');
  if (!salt || !key) return false;
  const expected = Buffer.from(key, 'hex');
  const actual = scryptSync(password, Buffer.from(salt, 'hex'), expected.length, {
    N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024,
  });
  return timingSafeEqual(actual, expected);
}

export const toUser = (row: Row): User => ({
  id: row.id,
  name: row.name,
  email: row.email,
  systemRole: row.system_role,
  locale: row.locale as Locale,
  active: row.active === 1,
  createdAt: row.created_at,
});

const digest = (token: string) => createHash('sha256').update(token).digest('hex');

export function readSettings(db: DB): SystemSettings {
  const value = (key: string, fallback: string) =>
    (get(db, 'SELECT value FROM settings WHERE key = ?', key)?.value as string | undefined) ?? fallback;
  return {
    allowSupportAccess: value('allowSupportAccess', 'true') === 'true',
    staleSourceDays: Number(value('staleSourceDays', '30')),
    sessionDays: Number(value('sessionDays', '7')),
  };
}

export function audit(db: DB, actorId: string | null, action: string, detail: string, now = new Date()): void {
  run(db, 'INSERT INTO audit_log (at, actor_id, action, detail) VALUES (?, ?, ?, ?)',
    now.toISOString(), actorId, action, detail);
}

// Slows down password guessing: 8 failures per email in 10 minutes.
const failures = new Map<string, number[]>();
const WINDOW = 10 * 60 * 1000;

export function signIn(db: DB, email: string, password: string, now = new Date()): { token: string; user: User; maxAge: number } {
  const key = email.toLowerCase();
  const recent = (failures.get(key) ?? []).filter((t) => now.getTime() - t < WINDOW);
  if (recent.length >= 8) throw new AppError(429, 'rate_limited', 'Muitas tentativas. Tente de novo em alguns minutos.');

  const row = get(db, 'SELECT * FROM users WHERE email = ?', key);
  // Hash even for an unknown email so both answers take the same time.
  const ok = verifyPassword(password, row?.password_hash ?? DUMMY_HASH);
  if (!row || !ok || row.active !== 1) {
    failures.set(key, [...recent, now.getTime()]);
    audit(db, row?.id ?? null, 'auth.failed', row ? `Falha de login de ${row.name}` : 'Falha de login com um e-mail desconhecido', now);
    throw new AppError(401, 'bad_credentials', 'E-mail ou senha incorretos.');
  }
  failures.delete(key);

  const token = randomBytes(32).toString('base64url');
  const maxAge = readSettings(db).sessionDays * 86400;
  run(db, 'DELETE FROM sessions WHERE expires_at < ?', now.getTime());
  run(db, 'INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)',
    digest(token), row.id, now.getTime() + maxAge * 1000, now.toISOString());
  audit(db, row.id, 'auth.signed_in', `${row.name} entrou`, now);
  return { token, user: toUser(row), maxAge };
}

const DUMMY_HASH = hashPassword(randomBytes(16).toString('hex'));

export function userForToken(db: DB, token: string | undefined, now = new Date()): User | null {
  if (!token) return null;
  const row = get(db,
    `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1`,
    digest(token), now.getTime());
  return row ? toUser(row) : null;
}

export function signOut(db: DB, token: string | undefined): void {
  if (token) run(db, 'DELETE FROM sessions WHERE token_hash = ?', digest(token));
}

export function signOutOthers(db: DB, userId: string, keepToken?: string): void {
  run(db, 'DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?', userId, keepToken ? digest(keepToken) : '');
}
