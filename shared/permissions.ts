import type { AccessLevel, LedgerKind, MemberRole, Permission } from './types.ts';

export const PERMISSIONS: Record<Permission, string> = {
  viewSources: 'Ver as fontes financeiras compartilhadas',
  manageSources: 'Adicionar e atualizar fontes financeiras',
  createPersonal: 'Criar cofrinhos pessoais',
  createShared: 'Criar cofrinhos compartilhados',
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
  member: ['viewSources', 'manageSources', 'createPersonal', 'createShared'],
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

/** The ledger entries that move money into or out of a piggy bank. */
export const MONEY_MOVES: readonly LedgerKind[] = [
  'piggy.allocate', 'piggy.withdraw', 'piggy.transfer', 'piggy.spend', 'piggy.draw',
];

/**
 * Whether someone may edit or delete a money movement, given their access to
 * each piggy bank it touches: they have to be able to move money in all of them,
 * and the entry has to be theirs unless they manage all of them.
 */
export function mayCorrect(input: { own: boolean; access: readonly AccessLevel[] }): boolean {
  return input.access.every((level) => atLeast(level, 'contribute'))
    && (input.own || input.access.every((level) => level === 'manage'));
}

/**
 * Why a shared piggy bank cannot become personal again, or null when it can.
 * Money someone else moved is part of their history too, and making the piggy
 * bank personal would hide it from them.
 */
export function whyNotPersonal(input: { isCreator: boolean; mayCreatePersonal: boolean; movedByOthers: boolean }): string | null {
  if (!input.isCreator) return 'Só quem criou o cofrinho pode torná-lo pessoal.';
  if (!input.mayCreatePersonal) return 'Você não pode ter cofrinhos pessoais neste espaço.';
  if (input.movedByOthers) return 'Outra pessoa já movimentou dinheiro neste cofrinho, por isso ele continua compartilhado.';
  return null;
}
