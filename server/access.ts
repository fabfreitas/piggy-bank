// Every permission decision about a space, piggy bank or source is made here.
import type { Currency } from '../shared/money.ts';
import { atLeast, effectivePermissions, piggyAccess } from '../shared/permissions.ts';
import type { AccessLevel, MemberRole, Permission, SpaceKind } from '../shared/types.ts';
import { get, type DB, type Row } from './db.ts';
import { forbidden, notFound } from './errors.ts';

export interface SpaceContext {
  id: string;
  name: string;
  kind: SpaceKind;
  currency: Currency;
  userId: string;
  role: MemberRole;
  permissions: Permission[];
  seenSeq: number;
}

export function spaceContext(db: DB, spaceId: unknown, userId: string): SpaceContext {
  const row = typeof spaceId === 'string'
    ? get(db,
      `SELECT s.*, m.role, m.permissions, m.seen_seq FROM spaces s
       JOIN memberships m ON m.space_id = s.id AND m.user_id = ? WHERE s.id = ?`,
      userId, spaceId)
    : undefined;
  if (!row) throw notFound('Esse espaço não foi encontrado.');
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    currency: row.currency,
    userId,
    role: row.role,
    permissions: effectivePermissions(row.role, JSON.parse(row.permissions)),
    seenSeq: row.seen_seq,
  };
}

export function need(space: SpaceContext, permission: Permission): void {
  if (!space.permissions.includes(permission)) throw forbidden();
}

export function accessTo(db: DB, space: SpaceContext, piggy: Row): AccessLevel | null {
  const listed = get(db, 'SELECT level FROM piggy_access WHERE piggy_id = ? AND user_id = ?', piggy.id, space.userId);
  return piggyAccess({
    ownership: piggy.ownership,
    ownerId: piggy.owner_id,
    userId: space.userId,
    spaceRole: space.role,
    listed: (listed?.level as AccessLevel | undefined) ?? null,
  });
}

/** Finds a piggy bank the user may use at the given level, through their own membership. */
export function openPiggy(db: DB, userId: string, piggyId: unknown, level: AccessLevel) {
  const piggy = typeof piggyId === 'string' ? get(db, 'SELECT * FROM piggies WHERE id = ?', piggyId) : undefined;
  if (!piggy) throw notFound('Esse cofrinho não foi encontrado.');
  let space: SpaceContext;
  try {
    space = spaceContext(db, piggy.space_id, userId);
  } catch {
    throw notFound('Esse cofrinho não foi encontrado.');
  }
  const mine = accessTo(db, space, piggy);
  if (!mine) throw notFound('Esse cofrinho não foi encontrado.');
  if (!atLeast(mine, level)) throw forbidden('Seu acesso a este cofrinho não permite isso.');
  return { piggy, space };
}

export function canSeeSource(space: SpaceContext, source: Row): boolean {
  if (source.owner_id === space.userId) return true;
  return source.visibility === 'shared' && space.permissions.includes('viewSources');
}

export function canManageSource(space: SpaceContext, source: Row): boolean {
  return space.permissions.includes('manageSources') && canSeeSource(space, source);
}

export function openSource(db: DB, userId: string, sourceId: unknown) {
  const source = typeof sourceId === 'string' ? get(db, 'SELECT * FROM sources WHERE id = ?', sourceId) : undefined;
  if (!source) throw notFound('Essa fonte financeira não foi encontrada.');
  let space: SpaceContext;
  try {
    space = spaceContext(db, source.space_id, userId);
  } catch {
    throw notFound('Essa fonte financeira não foi encontrada.');
  }
  if (!canSeeSource(space, source)) throw notFound('Essa fonte financeira não foi encontrada.');
  if (!canManageSource(space, source)) throw forbidden('Você não pode alterar esta fonte financeira.');
  return { source, space };
}
