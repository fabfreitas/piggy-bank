// Every change a signed-in person can make. Each command validates its input,
// checks permission and writes inside one transaction.
import { randomUUID } from 'node:crypto';
import { brDate } from '../shared/date.ts';
import { assertMinor, formatMoney, sum, type Currency } from '../shared/money.ts';
import {
  ACCESS_LEVELS, ALL_PERMISSIONS, MEMBER_ROLES, MONEY_MOVES, PERMISSIONS, ROLE_DEFAULTS, effectivePermissions, whyNotPersonal,
} from '../shared/permissions.ts';
import {
  CATEGORIES, ICON_LABELS, LOCALES, OBJECTIVES, PIGGY_ICONS, PRIORITIES, SOURCE_ALREADY_UPDATED, SOURCE_TYPES,
  type AccessLevel, type MemberRole, type Objective, type User,
} from '../shared/types.ts';
import { need, openPiggy, openSource, spaceContext, type SpaceContext } from './access.ts';
import { audit, hashPassword, readSettings, signOutOthers, verifyPassword } from './auth.ts';
import { all, get, run, transaction, type DB, type Row } from './db.ts';
import { AppError, conflict, forbidden, invalid, notFound } from './errors.ts';
import { deleteEntry, editEntry, SPEND_REDUCTION } from './corrections.ts';
import * as input from './input.ts';
import type { Payload } from './input.ts';
import {
  allocatedTotal, append, availableTotal, lastMovementDate, latestSourceBalance, localDate, markedComplete,
  piggyBalance, piggyWithdrawableOn,
} from './ledger.ts';

export interface Context {
  db: DB;
  actor: User;
  now: Date;
  sessionToken?: string;
}

export type Result = Record<string, unknown>;
type Handler = (ctx: Context, p: Payload) => Result | void;

const money = (minor: number, code: Currency) => formatMoney(minor, code);

function entry(ctx: Context, space: SpaceContext) {
  return { spaceId: space.id, currency: space.currency, actorId: ctx.actor.id, now: ctx.now };
}

function requireActive(piggy: Row): void {
  if (piggy.status !== 'active') throw conflict(`${piggy.name} está arquivado. Reative-o primeiro.`);
}

/** The day something happened: today when left out, and never in the future. */
function pastDate(ctx: Context, value: unknown): string {
  const today = localDate(ctx.now);
  if (value === undefined || value === null || value === '') return today;
  const date = input.isoDate(value, 'effectiveDate', 'a data');
  if (date > today) throw invalid('A data não pode estar no futuro.', 'effectiveDate');
  return date;
}

/** A date "as of" which a balance is recorded: not in the future, not before the previous record. */
function balanceDate(ctx: Context, value: unknown, previous: string | undefined): string {
  const date = pastDate(ctx, value);
  if (previous && date < previous) {
    throw invalid(`A data não pode ser anterior à última atualização, ${brDate(previous)}.`, 'effectiveDate');
  }
  return date;
}

/** The one way money enters a piggy bank, never more than the available balance. */
function allocate(
  ctx: Context, space: SpaceContext, piggy: Row, amountMinor: number, note: string, date = localDate(ctx.now),
) {
  const available = availableTotal(ctx.db, space.id);
  if (amountMinor > available) {
    const shortfall = assertMinor(amountMinor - available);
    throw new AppError(409, 'insufficient_available',
      `Há só ${money(Math.max(available, 0), space.currency)} disponível. Faltam ${money(shortfall, space.currency)}.`,
      'amount', { availableMinor: available, shortfallMinor: shortfall });
  }
  const balance = assertMinor(piggyBalance(ctx.db, piggy.id) + amountMinor);
  append(ctx.db, {
    ...entry(ctx, space), kind: 'piggy.allocate', piggyId: piggy.id, amountMinor, balanceMinor: balance, note,
    effectiveDate: date,
  });
}

/**
 * A change that takes money out of the sources and leaves the piggy banks
 * holding more than there is goes through only when the person confirms the
 * exact amount that will be missing.
 */
function confirmShortfall(ctx: Context, space: SpaceContext, source: Row, takenMinor: number, p: Payload) {
  if (takenMinor <= 0 || source.status !== 'active' || source.currency !== space.currency) return;
  const gap = assertMinor(takenMinor - availableTotal(ctx.db, space.id));
  if (gap <= 0 || p.acknowledgedShortfallMinor === gap) return;
  const allocated = allocatedTotal(ctx.db, space.id);
  throw new AppError(409, 'below_allocated',
    `Há ${money(allocated, space.currency)} nos cofrinhos. Com esta mudança, as fontes ficam ${money(gap, space.currency)} abaixo disso. Confira o valor e confirme.`,
    'acknowledgeShortfall', { allocatedMinor: allocated, gapMinor: gap });
}

/** The fields of a piggy bank being created, or edited when it `previous`ly had values. */
function piggyFields(ctx: Context, p: Payload, currency: Currency, previous?: Row) {
  const previousDate: string | null = previous?.target_date ?? null;
  const previousPlan: number | null = previous?.monthly_plan_minor ?? null;
  // Left out of a request, the objective stays as it is.
  const objective: Objective = p.objective === undefined ? (previous?.objective ?? 'savings')
    : input.choice<Objective>(p, 'objective', 'um objetivo', Object.keys(OBJECTIVES) as Objective[]);
  const targetRaw = typeof p.target === 'string' ? p.target.trim() : '';
  const target = targetRaw ? input.amount(p, 'target', 'a meta', currency, { positive: true }) : null;
  if (objective === 'installment' && target === null) {
    throw invalid('Informe a meta: o total a quitar.', 'target');
  }
  const targetDate = p.targetDate ? input.isoDate(p.targetDate, 'targetDate', 'a data da meta') : null;
  if (targetDate && targetDate !== previousDate && targetDate < localDate(ctx.now)) {
    throw invalid('Escolha uma data de meta a partir de hoje.', 'targetDate');
  }
  // Left out of a request, the monthly plan stays as it is; sent empty, it is removed.
  const planRaw = typeof p.monthlyPlan === 'string' ? p.monthlyPlan.trim() : '';
  const monthlyPlan = p.monthlyPlan === undefined ? previousPlan
    : planRaw ? input.amount(p, 'monthlyPlan', 'a contribuição mensal', currency, { positive: true }) : null;
  // Only a debt in installments has a payment day. Left out of a request it stays; sent empty it is removed.
  const dayRaw = typeof p.paymentDay === 'string' || typeof p.paymentDay === 'number' ? String(p.paymentDay).trim() : '';
  const previousDay: number | null = previous?.payment_day ?? null;
  let paymentDay: number | null = p.paymentDay === undefined ? previousDay : null;
  if (p.paymentDay !== undefined && dayRaw) {
    paymentDay = Number(dayRaw);
    if (!/^\d{1,2}$/.test(dayRaw) || paymentDay < 1 || paymentDay > 31) {
      throw invalid('Informe o dia do pagamento, de 1 a 31.', 'paymentDay');
    }
  }
  if (objective !== 'installment') paymentDay = null;
  // Installments due before the day was set were never agreed to, so they cannot be late.
  const paymentDayFrom = paymentDay === null ? null
    : paymentDay === previousDay ? (previous?.payment_day_from ?? null) : localDate(ctx.now);
  return {
    paymentDay,
    paymentDayFrom,
    name: input.text(p, 'name', 'o nome', 60),
    description: input.optionalText(p, 'description', 'a descrição', 300),
    icon: input.choice(p, 'icon', 'um ícone', PIGGY_ICONS),
    category: input.choice(p, 'category', 'uma categoria', Object.keys(CATEGORIES)),
    priority: input.choice(p, 'priority', 'uma prioridade', Object.keys(PRIORITIES)),
    objective,
    target,
    targetDate,
    monthlyPlan,
  };
}

/** A shared piggy bank goes back to being its creator's alone only when nobody else loses a record of theirs. */
function requirePersonalAgain(ctx: Context, space: SpaceContext, piggy: Row, p: Payload): void {
  const movedByOthers = get(ctx.db,
    `SELECT 1 FROM ledger WHERE (piggy_id = ? OR counter_piggy_id = ?) AND actor_id <> ?
     AND kind IN (${MONEY_MOVES.map(() => '?').join(', ')}) LIMIT 1`,
    piggy.id, piggy.id, piggy.owner_id, ...MONEY_MOVES) !== undefined;
  const reason = whyNotPersonal({
    isCreator: piggy.owner_id === ctx.actor.id,
    mayCreatePersonal: space.permissions.includes('createPersonal'),
    movedByOthers,
  });
  if (reason) throw invalid(reason, 'ownership');
  if (!input.flag(p, 'acknowledgePrivate')) {
    throw invalid('Confirme que os outros membros deixam de ver este cofrinho.', 'acknowledgePrivate');
  }
}

/** A personal piggy bank has no member list. Returns who lost access, for the history. */
function clearAccess(db: DB, piggy: Row): string[] {
  const removed = all(db,
    `SELECT u.name FROM piggy_access a JOIN users u ON u.id = a.user_id
     WHERE a.piggy_id = ? AND a.user_id <> ? ORDER BY u.name`,
    piggy.id, piggy.owner_id);
  run(db, 'DELETE FROM piggy_access WHERE piggy_id = ?', piggy.id);
  return removed.map((r) => `${r.name}: acesso removido`);
}

/** Replaces the member list of a shared piggy bank. Its creator always keeps full access. */
export function setAccess(db: DB, piggy: Row, list: unknown): string[] {
  if (!Array.isArray(list)) throw invalid('A lista de membros não é válida.', 'access');
  const next = new Map<string, AccessLevel>();
  for (const item of list as Payload[]) {
    const level = input.choice<AccessLevel>(item ?? {}, 'level', 'um nível de acesso', ['view', 'contribute', 'manage']);
    const member = get(db,
      `SELECT u.id FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.space_id = ? AND m.user_id = ?`,
      piggy.space_id, String(item.userId));
    if (!member) throw invalid('Só membros deste espaço podem ser adicionados.', 'access');
    next.set(member.id as string, level);
  }
  next.set(piggy.owner_id, 'manage');

  const before = new Map(
    all(db, 'SELECT user_id, level FROM piggy_access WHERE piggy_id = ?', piggy.id)
      .map((r) => [r.user_id as string, r.level as AccessLevel]),
  );
  const changes: string[] = [];
  for (const userId of new Set([...before.keys(), ...next.keys()])) {
    if (before.get(userId) === next.get(userId)) continue;
    const name = get(db, 'SELECT name FROM users WHERE id = ?', userId)!.name as string;
    const level = next.get(userId);
    changes.push(level ? `${name}: ${ACCESS_LEVELS[level].toLowerCase()}` : `${name}: acesso removido`);
  }
  run(db, 'DELETE FROM piggy_access WHERE piggy_id = ?', piggy.id);
  for (const [userId, level] of next) {
    run(db, 'INSERT INTO piggy_access (piggy_id, user_id, level) VALUES (?, ?, ?)', piggy.id, userId, level);
  }
  return changes;
}

function ownerCount(db: DB, spaceId: string): number {
  return get(db,
    `SELECT COUNT(*) AS n FROM memberships m JOIN users u ON u.id = m.user_id
     WHERE m.space_id = ? AND m.role = 'owner' AND u.active = 1`,
    spaceId)!.n as number;
}

function holdsPersonalMoney(db: DB, spaceId: string, userId: string): boolean {
  return all(db, `SELECT id FROM piggies WHERE space_id = ? AND owner_id = ? AND ownership = 'personal'`, spaceId, userId)
    .some((p) => piggyBalance(db, p.id) > 0);
}

/** Changes an existing member's role and permissions. Shared with the administrator's screen. */
export function changeMember(db: DB, spaceId: string, userId: string, p: Payload): string[] {
  const member = get(db,
    `SELECT m.*, u.name, s.kind FROM memberships m JOIN users u ON u.id = m.user_id
     JOIN spaces s ON s.id = m.space_id WHERE m.space_id = ? AND m.user_id = ?`,
    spaceId, userId);
  if (!member) throw notFound('Esse membro não foi encontrado.');
  if (member.kind === 'personal') throw conflict('Um espaço pessoal tem só o dono.');
  const role = input.choice<MemberRole>(p, 'role', 'um papel', ['owner', 'member', 'viewer']);
  const chosen = Array.isArray(p.permissions)
    ? (p.permissions as unknown[]).filter((x): x is string => typeof x === 'string')
    : ROLE_DEFAULTS[role];
  const permissions = effectivePermissions(role, chosen);
  if (member.role === 'owner' && role !== 'owner' && ownerCount(db, spaceId) <= 1) {
    throw conflict('Um espaço precisa de pelo menos um proprietário.', 'role');
  }
  if (role === 'viewer' && holdsPersonalMoney(db, spaceId, userId)) {
    throw conflict(`${member.name} ainda tem dinheiro em cofrinhos pessoais aqui. É preciso liberá-lo antes.`, 'role');
  }
  const before = effectivePermissions(member.role, JSON.parse(member.permissions));
  run(db, 'UPDATE memberships SET role = ?, permissions = ? WHERE space_id = ? AND user_id = ?',
    role, JSON.stringify(permissions), spaceId, userId);

  const changes: string[] = [];
  if (member.role !== role) changes.push(`${member.name}: agora é ${MEMBER_ROLES[role].toLowerCase()}`);
  for (const perm of ALL_PERMISSIONS) {
    const had = before.includes(perm);
    const has = permissions.includes(perm);
    if (had !== has) changes.push(`${member.name}: ${has ? 'agora pode' : 'não pode mais'} ${PERMISSIONS[perm].toLowerCase()}`);
  }
  return changes;
}

/** The source a spend comes out of: one this person may change, in this space, holding enough. */
function payingSource(ctx: Context, space: SpaceContext, sourceId: string, value: number) {
  const { source } = openSource(ctx.db, ctx.actor.id, sourceId);
  if (source.space_id !== space.id) throw invalid('Escolha uma fonte deste espaço.', 'sourceId');
  if (source.status !== 'active') throw conflict(`${source.name} está arquivada. Reative-a primeiro.`, 'sourceId');
  if (source.currency !== space.currency) {
    throw invalid(`Escolha uma fonte em ${space.currency}. Não há conversão de moeda.`, 'sourceId');
  }
  const last = latestSourceBalance(ctx.db, source.id);
  if (value > last.balance_minor) {
    throw invalid(`${source.name} tem ${money(last.balance_minor, space.currency)}. Atualize o saldo dela primeiro.`, 'sourceId');
  }
  return { source, last };
}

const SOURCE_FIELDS = {
  name: 'Nome', institution: 'Instituição', type: 'Tipo', description: 'Descrição', notes: 'Anotações',
  visibility: 'Quem vê',
};

function sourceText(field: keyof typeof SOURCE_FIELDS, value: string): string {
  if (field === 'type') return SOURCE_TYPES[value as keyof typeof SOURCE_TYPES];
  if (field === 'visibility') return value === 'shared' ? 'membros' : 'só quem adicionou';
  return value || 'vazio';
}

const handlers: Record<string, Handler> = {
  'piggy.create'(ctx, p) {
    const space = spaceContext(ctx.db, p.spaceId, ctx.actor.id);
    const ownership = input.choice<'personal' | 'shared'>(p, 'ownership', 'um tipo', ['personal', 'shared']);
    if (ownership === 'shared' && space.kind === 'personal') {
      throw invalid('Cofrinhos compartilhados ficam em um espaço familiar.', 'ownership');
    }
    need(space, ownership === 'shared' ? 'createShared' : 'createPersonal');
    const f = piggyFields(ctx, p, space.currency);
    const id = randomUUID();
    run(ctx.db,
      `INSERT INTO piggies (id, space_id, name, description, icon, category, priority, ownership, owner_id,
         objective, target_minor, target_date, monthly_plan_minor, payment_day, payment_day_from, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`,
      id, space.id, f.name, f.description, f.icon, f.category, f.priority, ownership, ctx.actor.id,
      f.objective, f.target, f.targetDate, f.monthlyPlan, f.paymentDay, f.paymentDayFrom, ctx.now.toISOString());
    const piggy = get(ctx.db, 'SELECT * FROM piggies WHERE id = ?', id)!;
    const changes = ownership === 'shared' ? setAccess(ctx.db, piggy, p.access ?? []) : [];
    append(ctx.db, { ...entry(ctx, space), kind: 'piggy.created', piggyId: id, balanceMinor: 0, changes });
    if (typeof p.initialAmount === 'string' && p.initialAmount.trim()) {
      const initial = input.amount(p, 'initialAmount', 'o primeiro valor', space.currency);
      if (initial > 0) {
        try {
          allocate(ctx, space, piggy, initial, 'Primeira alocação');
        } catch (error) {
          if (error instanceof AppError && error.field === 'amount') error.field = 'initialAmount';
          throw error;
        }
      }
    }
    return { id };
  },

  'piggy.update'(ctx, p) {
    const { piggy, space } = openPiggy(ctx.db, ctx.actor.id, p.piggyId, 'manage');
    const f = piggyFields(ctx, p, space.currency, piggy);
    let ownership: string = piggy.ownership;
    if (p.ownership && p.ownership !== ownership) {
      const next = input.choice<'personal' | 'shared'>(p, 'ownership', 'um tipo', ['personal', 'shared']);
      if (space.kind === 'personal') throw invalid('Cofrinhos compartilhados ficam em um espaço familiar.', 'ownership');
      if (next === 'shared') need(space, 'createShared');
      else requirePersonalAgain(ctx, space, piggy, p);
      ownership = next;
    }
    const amountText = (v: number | null) => (v === null ? 'nada' : money(v, space.currency));
    const dayText = (v: number | null) => (v === null ? 'nenhum' : `dia ${v}`);
    const dateText = (v: string | null) => (v === null ? 'nenhuma' : brDate(v));
    const label = <T extends string>(map: Record<T, string>, key: string) => map[key as T];
    const types = { personal: 'pessoal', shared: 'compartilhado' };
    const rows: [string, string, string][] = [
      ['Nome', piggy.name, f.name],
      ['Descrição', piggy.description, f.description],
      ['Ícone', label(ICON_LABELS, piggy.icon), label(ICON_LABELS, f.icon)],
      ['Categoria', label(CATEGORIES, piggy.category), label(CATEGORIES, f.category)],
      ['Prioridade', label(PRIORITIES, piggy.priority), label(PRIORITIES, f.priority)],
      ['Tipo', label(types, piggy.ownership), label(types, ownership)],
      ['Objetivo', label(OBJECTIVES, piggy.objective).toLowerCase(), label(OBJECTIVES, f.objective).toLowerCase()],
      ['Meta', amountText(piggy.target_minor), amountText(f.target)],
      ['Data da meta', dateText(piggy.target_date), dateText(f.targetDate)],
      ['Contribuição mensal', amountText(piggy.monthly_plan_minor), amountText(f.monthlyPlan)],
      ['Dia do pagamento', dayText(piggy.payment_day), dayText(f.paymentDay)],
    ];
    const changes = rows.filter(([, a, b]) => a !== b)
      .map(([name, a, b]) => `${name}: de ${a || 'vazio'} para ${b || 'vazio'}`);
    if (changes.length === 0) return;
    run(ctx.db,
      `UPDATE piggies SET name = ?, description = ?, icon = ?, category = ?, priority = ?, ownership = ?,
         objective = ?, target_minor = ?, target_date = ?, monthly_plan_minor = ?,
         payment_day = ?, payment_day_from = ? WHERE id = ?`,
      f.name, f.description, f.icon, f.category, f.priority, ownership, f.objective, f.target, f.targetDate, f.monthlyPlan,
      f.paymentDay, f.paymentDayFrom, piggy.id);
    if (ownership === 'shared' && piggy.ownership === 'personal') {
      changes.push(...setAccess(ctx.db, { ...piggy, ownership }, []));
    }
    if (ownership === 'personal' && piggy.ownership === 'shared') changes.push(...clearAccess(ctx.db, piggy));
    append(ctx.db, { ...entry(ctx, space), kind: 'piggy.updated', piggyId: piggy.id, changes });
    // "Completed" meant something else under the other objective.
    if (f.objective !== piggy.objective && markedComplete(ctx.db, piggy.id)) {
      append(ctx.db, { ...entry(ctx, space), kind: 'piggy.reopened', piggyId: piggy.id });
    }
  },

  'piggy.access'(ctx, p) {
    const { piggy, space } = openPiggy(ctx.db, ctx.actor.id, p.piggyId, 'manage');
    if (piggy.ownership !== 'shared') throw conflict('Um cofrinho pessoal não tem lista de membros.');
    const changes = setAccess(ctx.db, piggy, p.access);
    if (changes.length) append(ctx.db, { ...entry(ctx, space), kind: 'piggy.access', piggyId: piggy.id, changes });
  },

  'piggy.allocate'(ctx, p) {
    const { piggy, space } = openPiggy(ctx.db, ctx.actor.id, p.piggyId, 'contribute');
    requireActive(piggy);
    const value = input.amount(p, 'amount', 'o valor', space.currency, { positive: true });
    const date = pastDate(ctx, p.effectiveDate);
    allocate(ctx, space, piggy, value, input.optionalText(p, 'note', 'a observação', 300), date);
  },

  'piggy.withdraw'(ctx, p) {
    const { piggy, space } = openPiggy(ctx.db, ctx.actor.id, p.piggyId, 'contribute');
    requireActive(piggy);
    const value = input.amount(p, 'amount', 'o valor', space.currency, { positive: true });
    const balance = piggyBalance(ctx.db, piggy.id);
    if (value > balance) throw invalid(`${piggy.name} tem ${money(balance, space.currency)}.`, 'amount');
    const date = pastDate(ctx, p.effectiveDate);
    const limit = piggyWithdrawableOn(ctx.db, piggy.id, date);
    if (value > limit) {
      throw invalid(
        `Com a data de ${brDate(date)}, dá para retirar no máximo ${money(limit, space.currency)} de ${piggy.name}.`,
        'effectiveDate');
    }
    append(ctx.db, {
      ...entry(ctx, space), kind: 'piggy.withdraw', piggyId: piggy.id, amountMinor: value,
      balanceMinor: balance - value, note: input.optionalText(p, 'note', 'a observação', 300), effectiveDate: date,
    });
  },

  'piggy.transfer'(ctx, p) {
    const from = openPiggy(ctx.db, ctx.actor.id, p.fromId, 'contribute');
    const to = openPiggy(ctx.db, ctx.actor.id, p.toId, 'contribute');
    if (from.piggy.id === to.piggy.id) throw invalid('Escolha dois cofrinhos diferentes.', 'toId');
    if (from.space.id !== to.space.id) throw invalid('Os dois cofrinhos precisam estar no mesmo espaço.', 'toId');
    requireActive(from.piggy);
    requireActive(to.piggy);
    const space = from.space;
    const value = input.amount(p, 'amount', 'o valor', space.currency, { positive: true });
    const source = piggyBalance(ctx.db, from.piggy.id);
    if (value > source) throw invalid(`${from.piggy.name} tem ${money(source, space.currency)}.`, 'amount');
    append(ctx.db, {
      ...entry(ctx, space), kind: 'piggy.transfer', piggyId: from.piggy.id, counterPiggyId: to.piggy.id,
      amountMinor: value, balanceMinor: source - value,
      counterBalanceMinor: assertMinor(piggyBalance(ctx.db, to.piggy.id) + value),
      note: input.optionalText(p, 'note', 'a observação', 300),
    });
  },

  /**
   * Money leaves the accounts: the piggy bank and the source that paid fall by
   * the same amount in one step, so the available balance does not move. When
   * the source already has its new balance, only the piggy bank falls.
   */
  'piggy.spend'(ctx, p) {
    const { piggy, space } = openPiggy(ctx.db, ctx.actor.id, p.piggyId, 'contribute');
    requireActive(piggy);
    const value = input.amount(p, 'amount', 'o valor', space.currency, { positive: true });
    const paying = piggy.objective === 'installment';
    const balance = piggyBalance(ctx.db, piggy.id);
    if (value > balance) {
      const bigger = paying ? 'um pagamento' : 'um gasto';
      throw invalid(`${piggy.name} tem ${money(balance, space.currency)}. Adicione dinheiro antes para registrar ${bigger} maior.`, 'amount');
    }
    const chosen = input.text(p, 'sourceId', 'de que fonte saiu o dinheiro', 80);
    const paid = chosen === SOURCE_ALREADY_UPDATED ? null : payingSource(ctx, space, chosen, value);
    // An installment paid is never to be saved again.
    const refill = !paying && input.flag(p, 'refill');
    const complete = input.flag(p, 'completeGoal');
    if (refill && complete) throw invalid('Uma meta que precisa ser reposta não está concluída.', 'completeGoal');
    const previous = [paid?.last.effective_date as string | undefined, lastMovementDate(ctx.db, piggy.id)]
      .filter((d): d is string => Boolean(d)).sort().at(-1);
    const date = balanceDate(ctx, p.effectiveDate, previous);
    const note = input.text(p, 'note', paying ? 'a descrição do pagamento' : 'em que o dinheiro foi gasto', 300);

    append(ctx.db, {
      ...entry(ctx, space), kind: refill ? 'piggy.draw' : 'piggy.spend', piggyId: piggy.id, amountMinor: value,
      balanceMinor: balance - value, note, effectiveDate: date,
    });
    // Whoever sees the source sees this entry, so it names neither the piggy bank nor the reason.
    if (paid) {
      append(ctx.db, {
        ...entry(ctx, space), kind: 'source.balance', sourceId: paid.source.id, amountMinor: -value,
        balanceMinor: assertMinor(paid.last.balance_minor - value), effectiveDate: date,
        changes: [SPEND_REDUCTION],
      });
    }
    if (complete && !markedComplete(ctx.db, piggy.id)) {
      append(ctx.db, { ...entry(ctx, space), kind: 'piggy.completed', piggyId: piggy.id, effectiveDate: date });
    }
  },

  'entry.edit': editEntry,

  'entry.delete': deleteEntry,

  'piggy.reopen'(ctx, p) {
    const { piggy, space } = openPiggy(ctx.db, ctx.actor.id, p.piggyId, 'manage');
    requireActive(piggy);
    if (!markedComplete(ctx.db, piggy.id)) {
      throw conflict(`${piggy.name} não foi marcado como ${piggy.objective === 'installment' ? 'quitado' : 'concluído'}.`);
    }
    append(ctx.db, { ...entry(ctx, space), kind: 'piggy.reopened', piggyId: piggy.id });
  },

  'piggy.archive'(ctx, p) {
    const { piggy, space } = openPiggy(ctx.db, ctx.actor.id, p.piggyId, 'manage');
    requireActive(piggy);
    const balance = piggyBalance(ctx.db, piggy.id);
    if (balance > 0) {
      if (!input.flag(p, 'releaseFunds')) {
        throw new AppError(409, 'has_funds',
          `Confirme que ${money(balance, space.currency)} volta para o saldo disponível.`, 'releaseFunds');
      }
      append(ctx.db, {
        ...entry(ctx, space), kind: 'piggy.withdraw', piggyId: piggy.id, amountMinor: balance,
        balanceMinor: 0, note: 'Liberado ao arquivar',
      });
    }
    run(ctx.db, `UPDATE piggies SET status = 'archived' WHERE id = ?`, piggy.id);
    append(ctx.db, { ...entry(ctx, space), kind: 'piggy.archived', piggyId: piggy.id });
  },

  'piggy.restore'(ctx, p) {
    const { piggy, space } = openPiggy(ctx.db, ctx.actor.id, p.piggyId, 'manage');
    if (piggy.status !== 'archived') throw conflict(`${piggy.name} já está ativo.`);
    run(ctx.db, `UPDATE piggies SET status = 'active' WHERE id = ?`, piggy.id);
    append(ctx.db, { ...entry(ctx, space), kind: 'piggy.restored', piggyId: piggy.id });
  },

  /** Applies a confirmed distribution of the monthly plan, all of it or none. */
  'plan.apply'(ctx, p) {
    const space = spaceContext(ctx.db, p.spaceId, ctx.actor.id);
    const items = p.items;
    if (!Array.isArray(items) || items.length === 0 || items.length > 100) {
      throw invalid('Escolha pelo menos um cofrinho.', 'items');
    }
    const seen = new Set<string>();
    const chosen = (items as Payload[]).map((item) => {
      const found = openPiggy(ctx.db, ctx.actor.id, item?.piggyId, 'contribute');
      const { piggy } = found;
      if (found.space.id !== space.id || seen.has(piggy.id)) throw invalid('A lista de cofrinhos não é válida.', 'items');
      seen.add(piggy.id);
      requireActive(piggy);
      const field = `amount_${piggy.id}`;
      return { piggy, value: input.amount({ [field]: item.amount }, field, 'o valor', space.currency, { positive: true }) };
    });
    const total = sum(chosen.map((c) => c.value));
    const available = availableTotal(ctx.db, space.id);
    if (total > available) {
      throw new AppError(409, 'insufficient_available',
        `Há ${money(Math.max(available, 0), space.currency)} disponível e a distribuição soma ${money(total, space.currency)}.`, 'items');
    }
    for (const { piggy, value } of chosen) allocate(ctx, space, piggy, value, 'Plano mensal');
  },

  'source.create'(ctx, p) {
    const space = spaceContext(ctx.db, p.spaceId, ctx.actor.id);
    need(space, 'manageSources');
    const visibility = space.kind === 'personal'
      ? 'personal'
      : input.choice(p, 'visibility', 'quem pode ver', ['personal', 'shared']);
    if (visibility === 'shared') need(space, 'viewSources');
    const code = input.currency(p);
    const balance = input.amount(p, 'balance', 'o saldo atual', code);
    const date = balanceDate(ctx, p.effectiveDate, undefined);
    const id = randomUUID();
    run(ctx.db,
      `INSERT INTO sources (id, space_id, name, institution, type, currency, description, notes, status,
         visibility, owner_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
      id, space.id, input.text(p, 'name', 'o nome', 60), input.optionalText(p, 'institution', 'a instituição', 60),
      input.choice(p, 'type', 'um tipo de fonte', Object.keys(SOURCE_TYPES)), code,
      input.optionalText(p, 'description', 'a descrição', 300), input.optionalText(p, 'notes', 'as anotações', 1000),
      visibility, ctx.actor.id, ctx.now.toISOString());
    append(ctx.db, {
      ...entry(ctx, space), currency: code, kind: 'source.created', sourceId: id, amountMinor: balance,
      balanceMinor: balance, effectiveDate: date,
    });
    return { id };
  },

  'source.update'(ctx, p) {
    const { source, space } = openSource(ctx.db, ctx.actor.id, p.sourceId);
    const next = {
      name: input.text(p, 'name', 'o nome', 60),
      institution: input.optionalText(p, 'institution', 'a instituição', 60),
      type: input.choice(p, 'type', 'um tipo de fonte', Object.keys(SOURCE_TYPES)),
      description: input.optionalText(p, 'description', 'a descrição', 300),
      notes: input.optionalText(p, 'notes', 'as anotações', 1000),
      visibility: source.visibility as string,
    };
    if (p.visibility && p.visibility !== source.visibility) {
      if (source.owner_id !== ctx.actor.id) throw forbidden('Só quem adicionou pode mudar quem vê.');
      if (space.kind === 'personal') throw invalid('Um espaço pessoal não tem com quem compartilhar.', 'visibility');
      next.visibility = input.choice(p, 'visibility', 'quem pode ver', ['personal', 'shared']);
    }
    const changes = (Object.keys(next) as (keyof typeof next)[])
      .filter((key) => next[key] !== source[key])
      .map((key) => `${SOURCE_FIELDS[key]}: de ${sourceText(key, source[key])} para ${sourceText(key, next[key])}`);
    if (changes.length === 0) return;
    run(ctx.db,
      'UPDATE sources SET name = ?, institution = ?, type = ?, description = ?, notes = ?, visibility = ? WHERE id = ?',
      next.name, next.institution, next.type, next.description, next.notes, next.visibility, source.id);
    append(ctx.db, { ...entry(ctx, space), currency: source.currency, kind: 'source.updated', sourceId: source.id, changes });
  },

  'source.balance'(ctx, p) {
    const { source, space } = openSource(ctx.db, ctx.actor.id, p.sourceId);
    if (source.status !== 'active') throw conflict(`${source.name} está arquivada. Reative-a primeiro.`);
    const last = latestSourceBalance(ctx.db, source.id);
    const balance = input.amount(p, 'balance', 'o novo saldo', source.currency);
    const effectiveDate = balanceDate(ctx, p.effectiveDate, last.effective_date);
    const note = input.optionalText(p, 'note', 'a observação', 300);
    confirmShortfall(ctx, space, source, last.balance_minor - balance, p);
    append(ctx.db, {
      ...entry(ctx, space), currency: source.currency, kind: 'source.balance', sourceId: source.id,
      amountMinor: balance - last.balance_minor, balanceMinor: balance, effectiveDate, note,
    });
  },

  'source.archive'(ctx, p) {
    const { source, space } = openSource(ctx.db, ctx.actor.id, p.sourceId);
    if (source.status === 'archived') throw conflict(`${source.name} já está arquivada.`);
    const note = input.optionalText(p, 'note', 'a observação', 300);
    confirmShortfall(ctx, space, source, latestSourceBalance(ctx.db, source.id).balance_minor, p);
    run(ctx.db, `UPDATE sources SET status = 'archived' WHERE id = ?`, source.id);
    append(ctx.db, { ...entry(ctx, space), currency: source.currency, kind: 'source.archived', sourceId: source.id, note });
  },

  'source.restore'(ctx, p) {
    const { source, space } = openSource(ctx.db, ctx.actor.id, p.sourceId);
    if (source.status === 'active') throw conflict(`${source.name} já está ativa.`);
    run(ctx.db, `UPDATE sources SET status = 'active' WHERE id = ?`, source.id);
    append(ctx.db, { ...entry(ctx, space), currency: source.currency, kind: 'source.restored', sourceId: source.id });
  },

  'space.create'(ctx, p) {
    const name = input.text(p, 'name', 'o nome', 60);
    const code = input.currency(p);
    const id = randomUUID();
    run(ctx.db, 'INSERT INTO spaces (id, name, kind, currency, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      id, name, 'household', code, ctx.actor.id, ctx.now.toISOString());
    run(ctx.db, 'INSERT INTO memberships (space_id, user_id, role, permissions) VALUES (?, ?, ?, ?)',
      id, ctx.actor.id, 'owner', JSON.stringify(ALL_PERMISSIONS));
    append(ctx.db, { spaceId: id, kind: 'space.created', currency: code, actorId: ctx.actor.id, now: ctx.now });
    audit(ctx.db, ctx.actor.id, 'space.created', `${ctx.actor.name} criou o espaço ${name}`, ctx.now);
    return { id };
  },

  'space.update'(ctx, p) {
    const space = spaceContext(ctx.db, p.spaceId, ctx.actor.id);
    need(space, 'manageMembers');
    const name = input.text(p, 'name', 'o nome', 60);
    const code = input.currency(p);
    const changes: string[] = [];
    if (code !== space.currency) {
      if (isCurrencyLocked(ctx.db, space.id)) {
        throw conflict('A moeda fica fixa depois que há valores registrados.', 'currency');
      }
      changes.push(`Moeda: de ${space.currency} para ${code}`);
    }
    if (name !== space.name) changes.push(`Nome: de ${space.name} para ${name}`);
    if (!changes.length) return;
    run(ctx.db, 'UPDATE spaces SET name = ?, currency = ? WHERE id = ?', name, code, space.id);
    append(ctx.db, { ...entry(ctx, space), currency: code, kind: 'space.updated', changes });
  },

  'member.add'(ctx, p) {
    const space = spaceContext(ctx.db, p.spaceId, ctx.actor.id);
    need(space, 'manageMembers');
    if (space.kind === 'personal') throw conflict('Um espaço pessoal tem só o dono. Crie um espaço familiar para compartilhar.');
    const address = input.email(p);
    const role = input.choice<MemberRole>(p, 'role', 'um papel', ['owner', 'member', 'viewer']);
    const user = get(ctx.db, 'SELECT id, name FROM users WHERE email = ? AND active = 1', address);
    if (!user) throw invalid('Nenhuma conta ativa usa esse e-mail. Um administrador pode criar uma.', 'email');
    if (get(ctx.db, 'SELECT 1 FROM memberships WHERE space_id = ? AND user_id = ?', space.id, user.id)) {
      throw conflict(`${user.name} já faz parte do espaço.`, 'email');
    }
    run(ctx.db, 'INSERT INTO memberships (space_id, user_id, role, permissions) VALUES (?, ?, ?, ?)',
      space.id, user.id, role, JSON.stringify(ROLE_DEFAULTS[role]));
    append(ctx.db, {
      ...entry(ctx, space), kind: 'member.added',
      changes: [`${user.name}: entrou como ${MEMBER_ROLES[role].toLowerCase()}`],
    });
    audit(ctx.db, ctx.actor.id, 'member.added', `${ctx.actor.name} adicionou ${user.name} a ${space.name}`, ctx.now);
  },

  'member.update'(ctx, p) {
    const space = spaceContext(ctx.db, p.spaceId, ctx.actor.id);
    need(space, 'manageMembers');
    const changes = changeMember(ctx.db, space.id, String(p.userId), p);
    if (!changes.length) return;
    append(ctx.db, { ...entry(ctx, space), kind: 'member.updated', changes });
    audit(ctx.db, ctx.actor.id, 'member.updated', `${ctx.actor.name} alterou permissões em ${space.name}`, ctx.now);
  },

  'member.remove'(ctx, p) {
    const space = spaceContext(ctx.db, p.spaceId, ctx.actor.id);
    const userId = String(p.userId);
    if (userId !== ctx.actor.id) need(space, 'manageMembers');
    if (space.kind === 'personal') throw conflict('Um espaço pessoal mantém o dono.');
    const member = get(ctx.db,
      'SELECT m.role, u.name FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.space_id = ? AND m.user_id = ?',
      space.id, userId);
    if (!member) throw notFound('Esse membro não foi encontrado.');
    if (member.role === 'owner' && ownerCount(ctx.db, space.id) <= 1) throw conflict('Um espaço precisa de pelo menos um proprietário.');
    if (holdsPersonalMoney(ctx.db, space.id, userId)) {
      throw conflict(`${member.name} ainda tem dinheiro em cofrinhos pessoais aqui. É preciso liberá-lo antes.`);
    }
    append(ctx.db, { ...entry(ctx, space), kind: 'member.removed', changes: [`${member.name}: acesso ao espaço encerrado`] });
    run(ctx.db, 'DELETE FROM piggy_access WHERE user_id = ? AND piggy_id IN (SELECT id FROM piggies WHERE space_id = ?)',
      userId, space.id);
    run(ctx.db, 'UPDATE support_grants SET revoked_at = ? WHERE space_id = ? AND user_id = ? AND revoked_at IS NULL',
      ctx.now.toISOString(), space.id, userId);
    run(ctx.db, 'DELETE FROM memberships WHERE space_id = ? AND user_id = ?', space.id, userId);
    audit(ctx.db, ctx.actor.id, 'member.removed', `${ctx.actor.name} removeu ${member.name} de ${space.name}`, ctx.now);
  },

  'profile.update'(ctx, p) {
    const name = input.text(p, 'name', 'o seu nome', 60);
    const address = input.email(p);
    const locale = input.choice(p, 'locale', 'um formato de números', Object.keys(LOCALES));
    if (address !== ctx.actor.email.toLowerCase()) {
      const row = get(ctx.db, 'SELECT password_hash FROM users WHERE id = ?', ctx.actor.id)!;
      if (typeof p.currentPassword !== 'string' || !verifyPassword(p.currentPassword, row.password_hash)) {
        throw invalid('Informe a senha atual para mudar o e-mail.', 'currentPassword');
      }
      if (get(ctx.db, 'SELECT 1 FROM users WHERE email = ? AND id <> ?', address, ctx.actor.id)) {
        throw conflict('Já existe uma conta com esse e-mail.', 'email');
      }
    }
    run(ctx.db, 'UPDATE users SET name = ?, email = ?, locale = ? WHERE id = ?', name, address, locale, ctx.actor.id);
  },

  'profile.password'(ctx, p) {
    const row = get(ctx.db, 'SELECT password_hash FROM users WHERE id = ?', ctx.actor.id)!;
    if (typeof p.currentPassword !== 'string' || !verifyPassword(p.currentPassword, row.password_hash)) {
      throw invalid('A senha atual não confere.', 'currentPassword');
    }
    const next = input.password(p, 'newPassword');
    run(ctx.db, 'UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(next), ctx.actor.id);
    signOutOthers(ctx.db, ctx.actor.id, ctx.sessionToken);
    audit(ctx.db, ctx.actor.id, 'auth.password_changed', `${ctx.actor.name} trocou a própria senha`, ctx.now);
  },

  'support.grant'(ctx, p) {
    const space = spaceContext(ctx.db, p.spaceId, ctx.actor.id);
    need(space, 'manageMembers');
    if (!readSettings(ctx.db).allowSupportAccess) throw forbidden('O acesso de suporte está desativado neste sistema.');
    const days = Number(p.days);
    if (![1, 7, 30].includes(days)) throw invalid('Escolha por quanto tempo o acesso vale.', 'days');
    run(ctx.db, 'UPDATE support_grants SET revoked_at = ? WHERE space_id = ? AND user_id = ? AND revoked_at IS NULL',
      ctx.now.toISOString(), space.id, ctx.actor.id);
    const expires = new Date(ctx.now.getTime() + days * 86400_000).toISOString();
    run(ctx.db, 'INSERT INTO support_grants (id, space_id, user_id, expires_at, created_at) VALUES (?, ?, ?, ?, ?)',
      randomUUID(), space.id, ctx.actor.id, expires, ctx.now.toISOString());
    audit(ctx.db, ctx.actor.id, 'support.granted',
      `${ctx.actor.name} liberou a leitura de ${space.name} para administradores por ${days} dia(s)`, ctx.now);
  },

  'support.revoke'(ctx, p) {
    const grant = get(ctx.db, 'SELECT * FROM support_grants WHERE id = ? AND user_id = ? AND revoked_at IS NULL',
      String(p.grantId), ctx.actor.id);
    if (!grant) throw notFound('Esse acesso não foi encontrado.');
    run(ctx.db, 'UPDATE support_grants SET revoked_at = ? WHERE id = ?', ctx.now.toISOString(), grant.id);
    audit(ctx.db, ctx.actor.id, 'support.revoked', `${ctx.actor.name} encerrou o acesso de administradores`, ctx.now);
  },

  'notices.seen'(ctx, p) {
    const space = spaceContext(ctx.db, p.spaceId, ctx.actor.id);
    const latest = get(ctx.db, 'SELECT COALESCE(MAX(seq), 0) AS seq FROM ledger WHERE space_id = ?', space.id)!.seq;
    run(ctx.db, 'UPDATE memberships SET seen_seq = ? WHERE space_id = ? AND user_id = ?', latest, space.id, ctx.actor.id);
  },
};

export function isCurrencyLocked(db: DB, spaceId: string): boolean {
  return Boolean(get(db,
    `SELECT 1 FROM ledger WHERE space_id = ? AND (kind = 'global.set' OR kind LIKE 'piggy.%') LIMIT 1`, spaceId));
}

export function execute(ctx: Context, type: unknown, payload: Payload, operationId?: unknown): Result {
  const handler = typeof type === 'string' && Object.hasOwn(handlers, type) ? handlers[type] : undefined;
  if (!handler) throw invalid('Comando desconhecido.');
  const op = typeof operationId === 'string' && operationId.length <= 80 ? operationId : null;
  return transaction(ctx.db, () => {
    if (op) {
      const done = get(ctx.db, 'SELECT result FROM operations WHERE user_id = ? AND id = ?', ctx.actor.id, op);
      if (done) return JSON.parse(done.result) as Result;
    }
    const result = handler(ctx, payload) ?? {};
    if (op) {
      run(ctx.db, 'INSERT INTO operations (id, user_id, result, created_at) VALUES (?, ?, ?, ?)',
        op, ctx.actor.id, JSON.stringify(result), ctx.now.toISOString());
    }
    return result;
  });
}
