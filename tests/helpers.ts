import type { User } from '../shared/types.ts';
import { toUser } from '../server/auth.ts';
import { execute } from '../server/commands.ts';
import { get, openDatabase } from '../server/db.ts';
import { seed, type DemoRole } from '../server/seed.ts';
import { buildSnapshot, listSpaces } from '../server/snapshot.ts';

export const NOW = new Date(2026, 10, 26, 15, 0);

export function world() {
  const db = openDatabase(':memory:');
  const logins = seed(db, NOW);
  const user = (role: DemoRole): User => toUser(get(db, 'SELECT * FROM users WHERE email = ?', logins.emails[role])!);
  const users = { owner: user('owner'), member: user('member'), viewer: user('viewer'), admin: user('admin') };
  const home = listSpaces(db, users.owner.id).find((s) => s.kind === 'household')!.id;
  const snap = (who: User = users.owner, space = home) => buildSnapshot(db, who.id, space, NOW);
  const piggy = (name: string) => get(db, 'SELECT id FROM piggies WHERE name = ?', name)!.id as string;
  const source = (name: string) => get(db, 'SELECT id FROM sources WHERE name = ?', name)!.id as string;
  const act = (who: User, type: string, payload: Record<string, unknown>, operationId?: string) =>
    execute({ db, actor: who, now: NOW }, type, payload, operationId);
  return { db, ...users, logins, home, snap, piggy, source, act };
}
