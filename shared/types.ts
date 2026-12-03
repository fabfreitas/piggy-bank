import type { Goal } from './goal.ts';
import type { Currency } from './money.ts';
import type { PlanState } from './plan.ts';

export const SOURCE_TYPES = {
  bank: 'Conta bancária',
  digital_bank: 'Banco digital',
  cash: 'Dinheiro em espécie',
  crypto: 'Criptomoeda',
  investment: 'Investimento',
  savings: 'Poupança',
  other: 'Outro',
} as const;
export type SourceType = keyof typeof SOURCE_TYPES;

export const CATEGORIES = {
  emergency: 'Emergência',
  transport: 'Transporte',
  travel: 'Viagem',
  home: 'Casa',
  education: 'Educação',
  retirement: 'Aposentadoria',
  seasonal: 'Datas especiais',
  taxes: 'Impostos',
  general: 'Reserva geral',
  other: 'Outra',
} as const;
export type Category = keyof typeof CATEGORIES;

export const PIGGY_ICONS = [
  'piggy-bank', 'shield', 'car', 'plane', 'house', 'graduation-cap', 'armchair',
  'gift', 'hammer', 'heart-pulse', 'bike', 'laptop', 'paw-print', 'baby', 'umbrella', 'wallet', 'receipt-euro',
] as const;
export type PiggyIcon = (typeof PIGGY_ICONS)[number];
export const ICON_LABELS: Record<PiggyIcon, string> = {
  'piggy-bank': 'Cofrinho', shield: 'Escudo', car: 'Carro', plane: 'Avião', house: 'Casa', 'graduation-cap': 'Formatura',
  armchair: 'Poltrona', gift: 'Presente', hammer: 'Martelo', 'heart-pulse': 'Saúde', bike: 'Bicicleta', laptop: 'Computador',
  'paw-print': 'Animal de estimação', baby: 'Bebê', umbrella: 'Guarda-chuva', wallet: 'Carteira',
  'receipt-euro': 'Recibo de impostos',
};

export const PRIORITIES = { high: 'Alta', medium: 'Média', low: 'Baixa' } as const;
export type Priority = keyof typeof PRIORITIES;

/** What a piggy bank's target stands for: an amount to save, or a debt to pay off in installments. */
export const OBJECTIVES = { savings: 'Juntar dinheiro', installment: 'Pagamento parcelado' } as const;
export type Objective = keyof typeof OBJECTIVES;

export const LOCALES = {
  'pt-BR': 'Brasil: € 1.234,50',
  'pt-PT': 'Portugal: 1 234,50 €',
} as const;
export type Locale = keyof typeof LOCALES;

export type SystemRole = 'user' | 'admin';
export type SpaceKind = 'personal' | 'household';
export type MemberRole = 'owner' | 'member' | 'viewer';
export type Ownership = 'personal' | 'shared';
export type AccessLevel = 'view' | 'contribute' | 'manage';
export type Status = 'active' | 'archived';

export interface User {
  id: string;
  name: string;
  email: string;
  systemRole: SystemRole;
  locale: Locale;
  active: boolean;
  createdAt: string;
}

export interface SpaceRef {
  id: string;
  name: string;
  kind: SpaceKind;
  currency: Currency;
  role: MemberRole;
}

export interface Member {
  userId: string;
  name: string;
  email: string;
  role: MemberRole;
  permissions: Permission[];
  active: boolean;
}

export type Permission =
  | 'viewSources'
  | 'manageSources'
  | 'createPersonal'
  | 'createShared'
  | 'manageMembers';

export interface PiggyMember {
  userId: string;
  name: string;
  level: AccessLevel;
}

export interface Piggy {
  id: string;
  name: string;
  description: string;
  icon: PiggyIcon;
  category: Category;
  priority: Priority;
  ownership: Ownership;
  ownerId: string;
  ownerName: string;
  objective: Objective;
  targetMinor: number | null;
  targetDate: string | null;
  /** Day of the month an installment falls due; only for a debt paid in installments. */
  paymentDay: number | null;
  status: Status;
  createdAt: string;
  lastActivityAt: string;
  balanceMinor: number;
  myAccess: AccessLevel;
  members: PiggyMember[];
  goal: Goal;
  plan: PlanState;
}

export interface BalancePoint {
  date: string;
  balanceMinor: number;
}

export interface Source {
  id: string;
  name: string;
  institution: string;
  type: SourceType;
  currency: Currency;
  description: string;
  notes: string;
  status: Status;
  visibility: Ownership;
  ownerId: string;
  ownerName: string;
  balanceMinor: number;
  updatedOn: string;
  canManage: boolean;
  history: BalancePoint[];
}

export type LedgerKind =
  /** The hand-typed global balance of earlier versions. Kept as history; nothing writes it any more. */
  | 'global.set'
  | 'piggy.created'
  | 'piggy.updated'
  | 'piggy.access'
  | 'piggy.archived'
  | 'piggy.restored'
  | 'piggy.allocate'
  | 'piggy.withdraw'
  | 'piggy.transfer'
  /** Money that left the accounts and counts toward the goal. */
  | 'piggy.spend'
  /** Money that left the accounts and has to be saved again. */
  | 'piggy.draw'
  | 'piggy.completed'
  | 'piggy.reopened'
  /** A money movement was changed or removed afterwards. These say what it was. */
  | 'piggy.entry_edited'
  | 'piggy.entry_deleted'
  | 'source.created'
  | 'source.updated'
  | 'source.balance'
  | 'source.archived'
  | 'source.restored'
  | 'space.created'
  | 'space.updated'
  | 'member.added'
  | 'member.updated'
  | 'member.removed';

export interface LedgerEntry {
  seq: number;
  kind: LedgerKind;
  piggyId: string | null;
  piggyName: string | null;
  counterPiggyId: string | null;
  counterPiggyName: string | null;
  sourceId: string | null;
  sourceName: string | null;
  amountMinor: number | null;
  balanceMinor: number | null;
  counterBalanceMinor: number | null;
  currency: Currency;
  note: string;
  effectiveDate: string;
  createdAt: string;
  actorId: string;
  actorName: string;
  /** Field changes, as "field: old to new". */
  changes: string[];
}

export interface Notice {
  id: string;
  tone: 'critical' | 'warning' | 'good' | 'info';
  title: string;
  detail: string;
  href: string;
}

/** In place of a source, when spending money whose source already has its new balance. */
export const SOURCE_ALREADY_UPDATED = 'updated';

export interface Summary {
  /** Every active source in the space currency, those this viewer may not open included. */
  sourcesMinor: number;
  /** Part of "sources" that sits in sources this viewer may not open. */
  hiddenSourcesMinor: number;
  /** Whether any source counts toward the total. */
  hasSources: boolean;
  allocatedMinor: number;
  /** Part of "allocated" that sits in piggy banks this viewer may not open. */
  hiddenAllocatedMinor: number;
  /** Sources less allocated. */
  availableMinor: number;
  /** Visible, active sources in other currencies. They are not part of any total above. */
  otherCurrencies: { currency: Currency; totalMinor: number; count: number }[];
  /** The last global balance typed in an earlier version, if there was one. It counts for nothing. */
  previousGlobal: { balanceMinor: number; date: string } | null;
}

export interface TrendPoint {
  date: string;
  sourcesMinor: number;
  allocatedMinor: number;
}

export interface Snapshot {
  space: { id: string; name: string; kind: SpaceKind; currency: Currency; currencyLocked: boolean };
  me: { userId: string; role: MemberRole; permissions: Permission[]; readOnly: boolean; today: string };
  summary: Summary;
  members: Member[];
  piggies: Piggy[];
  sources: Source[];
  ledger: LedgerEntry[];
  trend: TrendPoint[];
  notices: Notice[];
  unreadCount: number;
  latestSeq: number;
}

export interface SupportGrant {
  id: string;
  spaceId: string;
  spaceName: string;
  grantedBy: string;
  expiresAt: string;
}

export interface Session {
  needsSetup: boolean;
  user: User | null;
  spaces: SpaceRef[];
  grants: SupportGrant[];
  settings: SystemSettings;
}

export interface SystemSettings {
  allowSupportAccess: boolean;
  staleSourceDays: number;
  sessionDays: number;
}

export interface AuditEntry {
  seq: number;
  at: string;
  actorName: string;
  action: string;
  detail: string;
}

export interface AdminOverview {
  users: (User & { spaceCount: number; lastSignIn: string | null })[];
  spaces: { id: string; name: string; kind: SpaceKind; currency: Currency; members: Member[] }[];
  sharedPiggies: {
    id: string;
    name: string;
    spaceId: string;
    spaceName: string;
    status: Status;
    members: PiggyMember[];
  }[];
  totals: { users: number; activeUsers: number; spaces: number; piggies: number; sources: number; ledgerEntries: number };
  audit: AuditEntry[];
  settings: SystemSettings;
  grants: SupportGrant[];
}
