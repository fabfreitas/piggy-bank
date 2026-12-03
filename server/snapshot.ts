// Everything one person may see in one space. Anything they may not open is
// left out here, on the server, so it never reaches their browser.
import { brDate, monthName } from '../shared/date.ts';
import { addDays, goalStatus, RECENT_DAYS } from '../shared/goal.ts';
import { formatMoney, sum, type Currency } from '../shared/money.ts';
import { atLeast, effectivePermissions } from '../shared/permissions.ts';
import { planState } from '../shared/plan.ts';
import type {
  LedgerEntry, Member, Notice, Piggy, PiggyMember, SpaceRef, Snapshot, Source, Summary, TrendPoint,
} from '../shared/types.ts';
import { accessTo, canManageSource, canSeeSource, spaceContext } from './access.ts';
import { readSettings } from './auth.ts';
import { isCurrencyLocked } from './commands.ts';
import { all, type DB, type Row } from './db.ts';
import { allocatedTotal, latestGlobal, localDate, sourcesTotal } from './ledger.ts';

export const HIDDEN_PIGGY = 'Um cofrinho privado';

export function listSpaces(db: DB, userId: string): SpaceRef[] {
  return all(db,
    `SELECT s.id, s.name, s.kind, s.currency, m.role FROM memberships m JOIN spaces s ON s.id = m.space_id
     WHERE m.user_id = ? ORDER BY s.kind = 'personal', s.created_at`,
    userId).map((r) => ({ id: r.id, name: r.name, kind: r.kind, currency: r.currency, role: r.role }));
}

export function listMembers(db: DB, spaceId: string): Member[] {
  return all(db,
    `SELECT m.role, m.permissions, u.id, u.name, u.email, u.active FROM memberships m
     JOIN users u ON u.id = m.user_id WHERE m.space_id = ? ORDER BY m.role <> 'owner', u.name`,
    spaceId).map((r) => ({
    userId: r.id,
    name: r.name,
    email: r.email,
    role: r.role,
    permissions: effectivePermissions(r.role, JSON.parse(r.permissions)),
    active: r.active === 1,
  }));
}

export function piggyMembers(db: DB, piggy: Row, members: Member[]): PiggyMember[] {
  if (piggy.ownership === 'personal') {
    const owner = members.find((m) => m.userId === piggy.owner_id);
    return owner ? [{ userId: owner.userId, name: owner.name, level: 'manage' }] : [];
  }
  const listed = new Map(
    all(db, 'SELECT user_id, level FROM piggy_access WHERE piggy_id = ?', piggy.id).map((r) => [r.user_id, r.level]),
  );
  return members.flatMap((m) => {
    const level = m.role === 'owner' ? 'manage' : listed.get(m.userId);
    if (!level) return [];
    return [{ userId: m.userId, name: m.name, level: m.role === 'viewer' ? 'view' : level } as PiggyMember];
  });
}

export function buildSnapshot(db: DB, userId: string, spaceId: string, now = new Date(), readOnly = false): Snapshot {
  const space = spaceContext(db, spaceId, userId);
  const today = localDate(now);
  const members = listMembers(db, spaceId);
  const names = new Map(all(db, 'SELECT id, name FROM users').map((r) => [r.id as string, r.name as string]));
  const rows = all(db, 'SELECT * FROM ledger WHERE space_id = ? ORDER BY seq', spaceId);
  const piggyRows = all(db, 'SELECT * FROM piggies WHERE space_id = ? ORDER BY created_at', spaceId);
  const inInstallments = new Set(piggyRows.filter((p) => p.objective === 'installment').map((p) => p.id as string));

  // Derive every balance in one pass over the ledger.
  const piggyBalances = new Map<string, number>();
  const lastActivity = new Map<string, string>();
  const firstMovement = new Map<string, string>();
  const history = new Map<string, { date: string; balanceMinor: number }[]>();
  const spent = new Map<string, number>();
  const recent = new Map<string, number>();
  const marked = new Set<string>();
  const addedThisMonth = new Map<string, number>();
  const paidThisMonth = new Set<string>();
  const month = today.slice(0, 7);
  const recentFrom = addDays(today, -RECENT_DAYS);
  const bump = (map: Map<string, number>, id: string, delta: number) => map.set(id, (map.get(id) ?? 0) + delta);
  for (const r of rows) {
    /**
     * Money in or out. `saved` is what it does to progress toward the target: what is
     * spent on the goal still counts as saved. In installments only payments move it.
     */
    const move = (id: string, delta: number, saved = delta, paid = 0) => {
      bump(piggyBalances, id, delta);
      if (!firstMovement.has(id) || r.effective_date < firstMovement.get(id)!) firstMovement.set(id, r.effective_date);
      if (r.effective_date >= recentFrom) bump(recent, id, inInstallments.has(id) ? paid : saved);
      // The monthly plan counts money added and taken back, not money paid out.
      if (r.effective_date.startsWith(month) && ['piggy.allocate', 'piggy.withdraw', 'piggy.transfer'].includes(r.kind)) {
        bump(addedThisMonth, id, delta);
      }
    };
    if (r.kind === 'piggy.allocate') move(r.piggy_id, r.amount_minor);
    if (r.kind === 'piggy.withdraw') move(r.piggy_id, -r.amount_minor);
    if (r.kind === 'piggy.spend' || r.kind === 'piggy.draw') {
      const toSaveAgain = r.kind === 'piggy.draw';
      move(r.piggy_id, -r.amount_minor, toSaveAgain ? -r.amount_minor : 0, r.amount_minor);
      // Every spend is an installment paid, those once marked to be saved again included.
      if (!toSaveAgain || inInstallments.has(r.piggy_id)) bump(spent, r.piggy_id, r.amount_minor);
      if (r.effective_date.startsWith(month)) paidThisMonth.add(r.piggy_id);
    }
    if (r.kind === 'piggy.transfer') {
      move(r.piggy_id, -r.amount_minor);
      move(r.counter_piggy_id, r.amount_minor);
    }
    if (r.kind === 'piggy.completed') marked.add(r.piggy_id);
    if (r.kind === 'piggy.reopened') marked.delete(r.piggy_id);
    if (r.piggy_id) lastActivity.set(r.piggy_id, r.created_at);
    if (r.counter_piggy_id) lastActivity.set(r.counter_piggy_id, r.created_at);
    if (r.kind === 'source.created' || r.kind === 'source.balance') {
      const points = history.get(r.source_id) ?? [];
      points.push({ date: r.effective_date, balanceMinor: r.balance_minor });
      history.set(r.source_id, points);
    }
  }

  const piggyNames = new Map<string, string>();
  const piggies: Piggy[] = [];
  for (const p of piggyRows) {
    const mine = accessTo(db, space, p);
    if (!mine) continue;
    piggyNames.set(p.id, p.name);
    const createdOn = localDate(new Date(p.created_at));
    const movedOn = firstMovement.get(p.id) ?? createdOn;
    const goal = goalStatus({
      objective: p.objective,
      targetMinor: p.target_minor,
      targetDate: p.target_date,
      active: p.status === 'active',
      balanceMinor: piggyBalances.get(p.id) ?? 0,
      spentMinor: spent.get(p.id) ?? 0,
      recentMinor: recent.get(p.id) ?? 0,
      markedComplete: marked.has(p.id),
      paymentDay: p.payment_day,
      paymentDayFrom: p.payment_day_from,
      paidThisMonth: paidThisMonth.has(p.id),
      startedOn: movedOn < createdOn ? movedOn : createdOn,
      today,
    });
    piggies.push({
      id: p.id,
      name: p.name,
      description: p.description,
      icon: p.icon,
      category: p.category,
      priority: p.priority,
      ownership: p.ownership,
      ownerId: p.owner_id,
      ownerName: names.get(p.owner_id) ?? '',
      objective: p.objective,
      targetMinor: p.target_minor,
      targetDate: p.target_date,
      paymentDay: p.payment_day,
      status: p.status,
      createdAt: p.created_at,
      lastActivityAt: lastActivity.get(p.id) ?? p.created_at,
      balanceMinor: piggyBalances.get(p.id) ?? 0,
      myAccess: readOnly ? 'view' : mine,
      members: piggyMembers(db, p, members),
      goal,
      plan: planState({
        monthlyMinor: p.monthly_plan_minor,
        addedMinor: addedThisMonth.get(p.id) ?? 0,
        // What is still to be put in. In installments, the money already inside is there to pay with.
        remainingMinor: goal.remainingMinor === null ? null
          : Math.max(goal.remainingMinor - (inInstallments.has(p.id) ? (piggyBalances.get(p.id) ?? 0) : 0), 0),
        open: p.status === 'active' && !goal.completed,
      }),
    });
  }

  const sourceRows = all(db, 'SELECT * FROM sources WHERE space_id = ? ORDER BY created_at', spaceId);
  const sourceNames = new Map<string, string>();
  const sources: Source[] = [];
  for (const s of sourceRows) {
    if (!canSeeSource(space, s)) continue;
    sourceNames.set(s.id, s.name);
    const points = history.get(s.id) ?? [];
    const latest = points[points.length - 1]!;
    sources.push({
      id: s.id,
      name: s.name,
      institution: s.institution,
      type: s.type,
      currency: s.currency,
      description: s.description,
      notes: s.notes,
      status: s.status,
      visibility: s.visibility,
      ownerId: s.owner_id,
      ownerName: names.get(s.owner_id) ?? '',
      balanceMinor: latest.balanceMinor,
      updatedOn: latest.date,
      canManage: !readOnly && canManageSource(space, s),
      history: points,
    });
  }

  const ledger: LedgerEntry[] = [];
  for (const r of rows) {
    const seesPiggy = r.piggy_id ? piggyNames.has(r.piggy_id) : false;
    const seesCounter = r.counter_piggy_id ? piggyNames.has(r.counter_piggy_id) : false;
    if (r.piggy_id && !seesPiggy && !seesCounter) continue;
    if (r.source_id && !sourceNames.has(r.source_id)) continue;
    // A transfer, or its correction, with one side the viewer cannot open keeps only the side they can.
    const partial = r.counter_piggy_id !== null && !(seesPiggy && seesCounter);
    ledger.push({
      seq: r.seq,
      kind: r.kind,
      piggyId: seesPiggy ? r.piggy_id : null,
      piggyName: r.piggy_id ? (piggyNames.get(r.piggy_id) ?? HIDDEN_PIGGY) : null,
      counterPiggyId: seesCounter ? r.counter_piggy_id : null,
      counterPiggyName: r.counter_piggy_id ? (piggyNames.get(r.counter_piggy_id) ?? HIDDEN_PIGGY) : null,
      sourceId: r.source_id,
      sourceName: r.source_id ? sourceNames.get(r.source_id)! : null,
      amountMinor: r.amount_minor,
      balanceMinor: partial && !seesPiggy ? null : r.balance_minor,
      counterBalanceMinor: partial && !seesCounter ? null : r.counter_balance_minor,
      currency: r.currency,
      note: partial ? '' : r.note,
      effectiveDate: r.effective_date,
      createdAt: r.created_at,
      actorId: r.actor_id,
      actorName: names.get(r.actor_id) ?? 'Desconhecido',
      changes: partial ? [] : JSON.parse(r.changes),
    });
  }

  const allocated = allocatedTotal(db, spaceId);
  const total = sourcesTotal(db, spaceId);
  const counted = sources.filter((s) => s.status === 'active');
  const own = counted.filter((s) => s.currency === space.currency);
  const others = new Map<Currency, number[]>();
  for (const s of counted) {
    if (s.currency !== space.currency) others.set(s.currency, [...(others.get(s.currency) ?? []), s.balanceMinor]);
  }
  // The sources in the space currency, seen or not: only these count.
  const inCurrency = sourceRows.filter((s) => s.currency === space.currency);
  const behind = new Set(inCurrency.map((s) => s.id as string));
  const global = latestGlobal(db, spaceId);
  const summary: Summary = {
    sourcesMinor: total,
    hiddenSourcesMinor: total - sum(own.map((s) => s.balanceMinor)),
    hasSources: inCurrency.some((s) => s.status === 'active'),
    allocatedMinor: allocated,
    hiddenAllocatedMinor: allocated - sum(piggies.map((p) => p.balanceMinor)),
    availableMinor: total - allocated,
    otherCurrencies: [...others].map(([currency, values]) => ({ currency, totalMinor: sum(values), count: values.length })),
    previousGlobal: global ? { balanceMinor: global.balance_minor, date: global.effective_date } : null,
  };

  // Sources and allocated at the end of each day that changed either. Totals only.
  const events = rows
    .filter((r) => (r.source_id
      ? behind.has(r.source_id) && ['source.created', 'source.balance', 'source.archived', 'source.restored'].includes(r.kind)
      : ['piggy.allocate', 'piggy.withdraw', 'piggy.spend', 'piggy.draw'].includes(r.kind)))
    .sort((a, b) => a.effective_date.localeCompare(b.effective_date) || a.seq - b.seq);
  const trend: TrendPoint[] = [];
  const held = new Map<string, number>();
  const archived = new Set<string>();
  let runningAllocated = 0;
  for (const e of events) {
    if (e.kind === 'source.created' || e.kind === 'source.balance') held.set(e.source_id, e.balance_minor);
    else if (e.kind === 'source.archived') archived.add(e.source_id);
    else if (e.kind === 'source.restored') archived.delete(e.source_id);
    else runningAllocated += e.kind === 'piggy.allocate' ? e.amount_minor : -e.amount_minor;
    const point = {
      date: e.effective_date,
      sourcesMinor: sum([...held].filter(([id]) => !archived.has(id)).map(([, value]) => value)),
      allocatedMinor: runningAllocated,
    };
    if (trend[trend.length - 1]?.date === point.date) trend[trend.length - 1] = point;
    else trend.push(point);
  }

  const money = (v: number, c: Currency = space.currency) => formatMoney(v, c);
  const notices: Notice[] = [];
  if (summary.availableMinor < 0) {
    notices.push({
      id: 'over', tone: 'critical', title: 'O separado passa do total nas fontes',
      detail: `Retire ${money(-summary.availableMinor)} dos cofrinhos ou atualize as fontes.`, href: '/piggy-banks',
    });
  } else if (!summary.hasSources) {
    const canAdd = !readOnly && space.permissions.includes('manageSources');
    notices.push({
      id: 'no-sources', tone: 'info', title: canAdd ? 'Adicione a primeira fonte' : 'Ainda não há fontes',
      detail: 'O disponível é a soma das fontes menos o que está nos cofrinhos.', href: '/sources',
    });
  }
  const pending = readOnly ? [] : piggies.filter((p) => p.plan.dueMinor > 0 && atLeast(p.myAccess, 'contribute'));
  if (pending.length) {
    notices.push({
      id: `plan-${month}`, tone: 'warning',
      title: `Plano de ${monthName(today)}: faltam ${money(sum(pending.map((p) => p.plan.dueMinor)))}`,
      detail: pending.length === 1
        ? `${pending[0]!.name} ainda não recebeu o valor do mês.`
        : `${pending.length} cofrinhos ainda não receberam o valor do mês.`,
      href: '/plan',
    });
  }
  for (const p of piggies) {
    if (p.status !== 'active' || p.targetMinor === null) continue;
    const href = `/piggy-banks/${p.id}`;
    const paying = p.objective === 'installment';
    const toGo = `${paying ? 'Falta pagar' : 'Faltam'} ${money(p.goal.remainingMinor!)}.`;
    if (p.goal.completed) {
      if (paying && p.balanceMinor > 0) {
        // Paid off, with money still inside that has nothing left to wait for.
        notices.push({ id: `done-${p.id}`, tone: 'good', title: `${p.name} foi quitado`, detail: `Ainda há ${money(p.balanceMinor)} no cofrinho.`, href });
      } else if (!paying && p.goal.spentMinor === 0 && p.balanceMinor >= p.targetMinor) {
        // Once the money has been spent there is nothing left to point out.
        notices.push({ id: `done-${p.id}`, tone: 'good', title: `${p.name} atingiu a meta`, detail: `${money(p.balanceMinor)} alocado.`, href });
      }
    } else if (p.goal.overdue) {
      notices.push({ id: `late-${p.id}`, tone: 'warning', title: `${p.name} passou da data da meta`, detail: toGo, href });
    } else if (p.targetDate && p.targetDate <= addDays(today, 60)) {
      notices.push({ id: `soon-${p.id}`, tone: 'warning', title: `${p.name} vence em até 60 dias`, detail: toGo, href });
    }
  }
  const staleBefore = addDays(today, -readSettings(db).staleSourceDays);
  for (const s of counted) {
    if (s.updatedOn < staleBefore) {
      notices.push({ id: `stale-${s.id}`, tone: 'warning', title: `O saldo de ${s.name} está antigo`, detail: `Última atualização em ${brDate(s.updatedOn)}.`, href: `/sources/${s.id}` });
    }
  }

  return {
    space: { id: space.id, name: space.name, kind: space.kind, currency: space.currency, currencyLocked: isCurrencyLocked(db, spaceId) },
    me: { userId, role: space.role, permissions: readOnly ? space.permissions.filter((p) => p === 'viewSources') : space.permissions, readOnly, today },
    summary,
    members,
    piggies,
    sources,
    ledger: ledger.reverse(),
    trend,
    notices,
    unreadCount: ledger.filter((e) => e.seq > space.seenSeq && e.actorId !== userId).length,
    latestSeq: rows[rows.length - 1]?.seq ?? 0,
  };
}
