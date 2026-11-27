// Administration. Administrators manage accounts and access; nothing here
// returns an amount, and nothing lets them give access to themselves.
import type { AccessLevel, AdminOverview, SupportGrant, SystemRole, User } from '../shared/types.ts';
import { audit, readSettings, toUser } from './auth.ts';
import { changeMember, setAccess, type Context, type Result } from './commands.ts';
import { all, get, run, transaction, type DB } from './db.ts';
import { conflict, forbidden, invalid, notFound } from './errors.ts';
import * as input from './input.ts';
import type { Payload } from './input.ts';
import { append } from './ledger.ts';
import { buildSnapshot, listMembers, piggyMembers } from './snapshot.ts';
import { createUser } from './users.ts';

export function requireAdmin(actor: User): void {
  if (actor.systemRole !== 'admin') throw forbidden('Só administradores podem abrir isto.');
}

export function activeGrants(db: DB, now: Date, userId?: string): SupportGrant[] {
  return all(db,
    `SELECT g.id, g.space_id, g.expires_at, s.name AS space_name, u.name AS user_name, g.user_id
     FROM support_grants g JOIN spaces s ON s.id = g.space_id JOIN users u ON u.id = g.user_id
     JOIN memberships m ON m.space_id = g.space_id AND m.user_id = g.user_id AND m.role = 'owner'
     WHERE g.revoked_at IS NULL AND g.expires_at > ? ORDER BY g.created_at DESC`,
    now.toISOString())
    .filter((r) => !userId || r.user_id === userId)
    .map((r) => ({ id: r.id, spaceId: r.space_id, spaceName: r.space_name, grantedBy: r.user_name, expiresAt: r.expires_at }));
}

export function overview(db: DB, actor: User, now = new Date()): AdminOverview {
  requireAdmin(actor);
  const count = (sql: string) => get(db, sql)!.n as number;
  const users = all(db,
    `SELECT u.*, (SELECT COUNT(*) FROM memberships m WHERE m.user_id = u.id) AS space_count,
       (SELECT MAX(at) FROM audit_log a WHERE a.actor_id = u.id AND a.action = 'auth.signed_in') AS last_sign_in
     FROM users u ORDER BY u.active DESC, u.name`,
  ).map((r) => ({ ...toUser(r), spaceCount: r.space_count as number, lastSignIn: r.last_sign_in as string | null }));

  // Household spaces only: a personal space has nothing for anyone else to manage.
  const spaces = all(db, `SELECT * FROM spaces WHERE kind = 'household' ORDER BY name`)
    .map((s) => ({ id: s.id, name: s.name, kind: s.kind, currency: s.currency, members: listMembers(db, s.id) }));

  const sharedPiggies = all(db,
    `SELECT p.*, s.name AS space_name FROM piggies p JOIN spaces s ON s.id = p.space_id
     WHERE p.ownership = 'shared' ORDER BY s.name, p.name`,
  ).map((p) => ({
    id: p.id, name: p.name, spaceId: p.space_id, spaceName: p.space_name, status: p.status,
    members: piggyMembers(db, p, listMembers(db, p.space_id)),
  }));

  return {
    users,
    spaces,
    sharedPiggies,
    totals: {
      users: count('SELECT COUNT(*) AS n FROM users'),
      activeUsers: count('SELECT COUNT(*) AS n FROM users WHERE active = 1'),
      spaces: count('SELECT COUNT(*) AS n FROM spaces'),
      piggies: count('SELECT COUNT(*) AS n FROM piggies'),
      sources: count('SELECT COUNT(*) AS n FROM sources'),
      ledgerEntries: count('SELECT COUNT(*) AS n FROM ledger'),
    },
    audit: all(db,
      `SELECT a.*, u.name AS actor_name FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id
       ORDER BY a.seq DESC LIMIT 200`,
    ).map((r) => ({ seq: r.seq, at: r.at, actorName: r.actor_name ?? 'Sem login', action: r.action, detail: r.detail })),
    settings: readSettings(db),
    grants: activeGrants(db, now),
  };
}

/** The space as the owner who opened it sees it, read-only. */
function grantedSnapshot(db: DB, grant: SupportGrant, now: Date) {
  const owner = get(db, 'SELECT user_id FROM support_grants WHERE id = ?', grant.id)!.user_id as string;
  return buildSnapshot(db, owner, grant.spaceId, now, true);
}

/** The support screens opened since the server started, each as one login and one permission. */
const openScreens = new WeakMap<DB, Set<string>>();

/**
 * Read-only view of a space an owner chose to open to administrators. Every
 * opening is logged. A screen that stays open reads again as the space changes
 * (`refresh`), which belongs to the visit already logged for that login.
 */
export function supportSnapshot(
  db: DB, actor: User, grantId: string, now = new Date(), screen?: { login: string; refresh: boolean },
) {
  requireAdmin(actor);
  if (!readSettings(db).allowSupportAccess) {
    const off = 'O acesso de suporte está desativado neste sistema.';
    // An open screen asking again is no new attempt, so it does not go to the log as a refusal.
    throw screen?.refresh ? notFound(off) : forbidden(off);
  }
  const grant = activeGrants(db, now).find((g) => g.id === grantId);
  if (!grant) throw notFound('Esse acesso não foi encontrado.');
  const opened = openScreens.get(db) ?? new Set<string>();
  openScreens.set(db, opened);
  const key = screen && `${screen.login} ${grantId}`;
  // A refresh of a screen never logged, as after a restart, counts as an opening.
  if (!(screen?.refresh && opened.has(key!))) {
    audit(db, actor.id, 'support.viewed', `${actor.name} leu ${grant.spaceName}, liberado por ${grant.grantedBy}`, now);
  }
  if (key) opened.add(key);
  return grantedSnapshot(db, grant, now);
}

/** What support screens would show, only to tell whether it changed. Reading it is no visit: nothing is sent. */
export function supportState(db: DB, now = new Date()) {
  if (!readSettings(db).allowSupportAccess) return [];
  return activeGrants(db, now).map((grant) => ({ ...grantedSnapshot(db, grant, now), latestSeq: 0 }));
}

type Handler = (ctx: Context, p: Payload) => Result | void;

function otherAdmins(db: DB, userId: string): number {
  return get(db, `SELECT COUNT(*) AS n FROM users WHERE system_role = 'admin' AND active = 1 AND id <> ?`, userId)!.n as number;
}

function findUser(db: DB, id: unknown) {
  const row = typeof id === 'string' ? get(db, 'SELECT * FROM users WHERE id = ?', id) : undefined;
  if (!row) throw notFound('Essa conta não foi encontrada.');
  return row;
}

const handlers: Record<string, Handler> = {
  'user.create'(ctx, p) {
    const user = {
      name: input.text(p, 'name', 'o nome', 60),
      email: input.email(p),
      password: input.password(p),
      systemRole: input.choice<SystemRole>(p, 'systemRole', 'um perfil', ['user', 'admin']),
    };
    const id = createUser(ctx.db, user, ctx.now);
    audit(ctx.db, ctx.actor.id, 'user.created', `${ctx.actor.name} criou a conta de ${user.name}`, ctx.now);
    return { id };
  },

  'user.update'(ctx, p) {
    const user = findUser(ctx.db, p.userId);
    const name = input.text(p, 'name', 'o nome', 60);
    const address = input.email(p);
    const role = input.choice<SystemRole>(p, 'systemRole', 'um perfil', ['user', 'admin']);
    if (role !== user.system_role && user.id === ctx.actor.id) throw conflict('Você não pode mudar o seu próprio perfil.', 'systemRole');
    if (user.system_role === 'admin' && role !== 'admin' && otherAdmins(ctx.db, user.id) === 0) {
      throw conflict('O sistema precisa de pelo menos um administrador.', 'systemRole');
    }
    if (get(ctx.db, 'SELECT 1 FROM users WHERE email = ? AND id <> ?', address, user.id)) {
      throw conflict('Já existe uma conta com esse e-mail.', 'email');
    }
    run(ctx.db, 'UPDATE users SET name = ?, email = ?, system_role = ? WHERE id = ?', name, address, role, user.id);
    const changed = [name !== user.name && 'nome', address !== user.email && 'e-mail', role !== user.system_role && `perfil para ${role === 'admin' ? 'administrador' : 'usuário comum'}`]
      .filter(Boolean).join(', ');
    if (changed) audit(ctx.db, ctx.actor.id, 'user.updated', `${ctx.actor.name} alterou a conta de ${name}: ${changed}`, ctx.now);
  },

  'user.setActive'(ctx, p) {
    const user = findUser(ctx.db, p.userId);
    const active = input.flag(p, 'active');
    if (!active && user.id === ctx.actor.id) throw conflict('Você não pode desativar a sua própria conta.');
    if (!active && user.system_role === 'admin' && otherAdmins(ctx.db, user.id) === 0) {
      throw conflict('O sistema precisa de pelo menos um administrador.');
    }
    run(ctx.db, 'UPDATE users SET active = ? WHERE id = ?', active ? 1 : 0, user.id);
    if (!active) run(ctx.db, 'DELETE FROM sessions WHERE user_id = ?', user.id);
    audit(ctx.db, ctx.actor.id, active ? 'user.reactivated' : 'user.deactivated',
      `${ctx.actor.name} ${active ? 'reativou' : 'desativou'} a conta de ${user.name}`, ctx.now);
  },

  'member.update'(ctx, p) {
    if (p.userId === ctx.actor.id) throw forbidden('Você não pode mudar as suas próprias permissões.');
    const space = get(ctx.db, 'SELECT * FROM spaces WHERE id = ?', String(p.spaceId));
    if (!space) throw notFound('Esse espaço não foi encontrado.');
    const changes = changeMember(ctx.db, space.id, String(p.userId), p);
    if (!changes.length) return;
    // Members see the change in their own history, with the administrator's name.
    append(ctx.db, {
      spaceId: space.id, kind: 'member.updated', currency: space.currency, actorId: ctx.actor.id, now: ctx.now, changes,
    });
    audit(ctx.db, ctx.actor.id, 'member.updated', `${ctx.actor.name} alterou permissões em ${space.name}`, ctx.now);
  },

  'piggy.access'(ctx, p) {
    if (p.userId === ctx.actor.id) throw forbidden('Você não pode dar acesso a si mesmo.');
    const piggy = get(ctx.db, `SELECT * FROM piggies WHERE id = ? AND ownership = 'shared'`, String(p.piggyId));
    if (!piggy) throw notFound('Esse cofrinho compartilhado não foi encontrado.');
    if (p.userId === piggy.owner_id) throw conflict('Quem criou o cofrinho mantém o acesso total.');
    const level = input.choice<AccessLevel | 'none'>(p, 'level', 'um nível de acesso', ['none', 'view', 'contribute', 'manage']);
    const list = all(ctx.db, 'SELECT user_id AS userId, level FROM piggy_access WHERE piggy_id = ? AND user_id <> ?',
      piggy.id, String(p.userId));
    if (level !== 'none') list.push({ userId: p.userId, level });
    const changes = setAccess(ctx.db, piggy, list);
    if (!changes.length) return;
    const space = get(ctx.db, 'SELECT * FROM spaces WHERE id = ?', piggy.space_id)!;
    append(ctx.db, {
      spaceId: space.id, kind: 'piggy.access', piggyId: piggy.id, currency: space.currency,
      actorId: ctx.actor.id, now: ctx.now, changes,
    });
    audit(ctx.db, ctx.actor.id, 'piggy.access', `${ctx.actor.name} alterou quem pode abrir ${piggy.name} em ${space.name}`, ctx.now);
  },

  'settings.update'(ctx, p) {
    const staleSourceDays = Number(p.staleSourceDays);
    const sessionDays = Number(p.sessionDays);
    if (!Number.isInteger(staleSourceDays) || staleSourceDays < 1 || staleSourceDays > 365) {
      throw invalid('Informe um número de dias de 1 a 365.', 'staleSourceDays');
    }
    if (!Number.isInteger(sessionDays) || sessionDays < 1 || sessionDays > 30) {
      throw invalid('Informe um número de dias de 1 a 30.', 'sessionDays');
    }
    const next = { allowSupportAccess: input.flag(p, 'allowSupportAccess'), staleSourceDays, sessionDays };
    for (const [key, value] of Object.entries(next)) {
      run(ctx.db, 'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
        key, String(value));
    }
    audit(ctx.db, ctx.actor.id, 'settings.updated',
      `${ctx.actor.name} salvou as configurações: acesso de suporte ${next.allowSupportAccess ? 'ligado' : 'desligado'}, saldo antigo após ${staleSourceDays} dias, login dura ${sessionDays} dias`,
      ctx.now);
  },
};

export function executeAdmin(ctx: Context, type: unknown, payload: Payload): Result {
  requireAdmin(ctx.actor);
  const handler = typeof type === 'string' && Object.hasOwn(handlers, type) ? handlers[type] : undefined;
  if (!handler) throw invalid('Comando desconhecido.');
  return transaction(ctx.db, () => handler(ctx, payload) ?? {});
}
