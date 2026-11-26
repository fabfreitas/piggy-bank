import type { AccessLevel, MemberRole, Permission } from './types.ts';

export const PERMISSIONS: Record<Permission, string> = {
  viewSources: 'Ver as fontes financeiras compartilhadas',
  manageSources: 'Adicionar e atualizar fontes financeiras',
  createPersonal: 'Criar cofrinhos pessoais',
  createShared: 'Criar cofrinhos compartilhados',
  updateGlobal: 'Atualizar o saldo global',
  manageMembers: 'Gerenciar membros e permissões',
};
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

export const MEMBER_ROLES: Record<MemberRole, string> = {
  owner: 'Proprietário',
  member: 'Membro',
  viewer: 'Leitor',
};

export const ROLE_DEFAULTS: Record<MemberRole, Permission[]> = {
  owner: ALL_PERMISSIONS,
  member: ['viewSources', 'manageSources', 'createPersonal', 'createShared', 'updateGlobal'],
  viewer: ['viewSources'],
};

/** A viewer only ever reads; an owner always holds everything. */
export function effectivePermissions(role: MemberRole, chosen: readonly string[]): Permission[] {
  if (role === 'owner') return [...ALL_PERMISSIONS];
  const allowed = ALL_PERMISSIONS.filter((p) => chosen.includes(p) && p !== 'manageMembers');
  if (role === 'viewer') return allowed.filter((p) => p === 'viewSources');
  return allowed;
}

const RANK: Record<AccessLevel, number> = { view: 1, contribute: 2, manage: 3 };
export const ACCESS_LEVELS: Record<AccessLevel, string> = {
  view: 'Pode ver',
  contribute: 'Pode adicionar e retirar dinheiro',
  manage: 'Pode gerenciar',
};

export function atLeast(have: AccessLevel | null, need: AccessLevel): boolean {
  return have !== null && RANK[have] >= RANK[need];
}

/**
 * Who may do what with a piggy bank. A personal one is its owner's alone. A
 * shared one follows its member list; the space owner can always manage it.
 */
export function piggyAccess(input: {
  ownership: 'personal' | 'shared';
  ownerId: string;
  userId: string;
  spaceRole: MemberRole;
  listed: AccessLevel | null;
}): AccessLevel | null {
  const { ownership, ownerId, userId, spaceRole, listed } = input;
  let level: AccessLevel | null;
  if (ownership === 'personal') level = ownerId === userId ? 'manage' : null;
  else level = spaceRole === 'owner' ? 'manage' : listed;
  if (level && spaceRole === 'viewer') return 'view';
  return level;
}
