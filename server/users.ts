import { randomUUID } from 'node:crypto';
import { DEFAULT_CURRENCY } from '../shared/money.ts';
import { ALL_PERMISSIONS } from '../shared/permissions.ts';
import type { SystemRole } from '../shared/types.ts';
import { hashPassword } from './auth.ts';
import { get, run, type DB } from './db.ts';
import { conflict } from './errors.ts';
import { append } from './ledger.ts';

/** Creates an account together with its private personal space. Call inside a transaction. */
export function createUser(
  db: DB,
  input: { name: string; email: string; password: string; systemRole: SystemRole },
  now = new Date(),
): string {
  if (get(db, 'SELECT 1 FROM users WHERE email = ?', input.email)) {
    throw conflict('Já existe uma conta com esse e-mail.', 'email');
  }
  const id = randomUUID();
  run(db,
    `INSERT INTO users (id, name, email, password_hash, system_role, locale, created_at)
     VALUES (?, ?, ?, ?, ?, 'pt-BR', ?)`,
    id, input.name, input.email, hashPassword(input.password), input.systemRole, now.toISOString());

  const spaceId = randomUUID();
  run(db, 'INSERT INTO spaces (id, name, kind, currency, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    spaceId, 'Pessoal', 'personal', DEFAULT_CURRENCY, id, now.toISOString());
  run(db, 'INSERT INTO memberships (space_id, user_id, role, permissions) VALUES (?, ?, ?, ?)',
    spaceId, id, 'owner', JSON.stringify(ALL_PERMISSIONS));
  append(db, { spaceId, kind: 'space.created', currency: DEFAULT_CURRENCY, actorId: id, now });
  return id;
}
