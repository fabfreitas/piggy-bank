// Editing and deleting a recorded money movement. The row itself is changed or
// removed, every balance that followed from it is worked out again, and a new
// entry says who did what. The rules that hold when money is recorded still hold.
import { brDate } from '../shared/date.ts';
import { balanceHistory } from '../shared/history.ts';
import { assertMinor, formatMoney, type Currency } from '../shared/money.ts';
import { mayCorrect, MONEY_MOVES } from '../shared/permissions.ts';
import type { LedgerKind } from '../shared/types.ts';
import { accessTo, openPiggy, openSource } from './access.ts';
import type { Context } from './commands.ts';
import { all, get, run, type DB, type Row } from './db.ts';
import { conflict, forbidden, invalid, notFound } from './errors.ts';
import * as input from './input.ts';
import type { Payload } from './input.ts';
import { append, availableTotal, localDate, piggyMovements } from './ledger.ts';

/** What the history of a source says about a balance that a spend lowered. */
export const SPEND_REDUCTION = 'Reduzido por um gasto de cofrinho';
const SOURCE_ADJUSTED = 'Saldo ajustado pela correção de um gasto de cofrinho';

const VERBS: Partial<Record<LedgerKind, string>> = {
  'piggy.allocate': 'adicionado', 'piggy.withdraw': 'retirado', 'piggy.transfer': 'transferido',
  'piggy.spend': 'gasto', 'piggy.draw': 'gasto, a repor',
};

const isSpend = (kind: string) => kind === 'piggy.spend' || kind === 'piggy.draw';

/** The entry and the piggy banks it touches, when this person may change it. */
function openEntry(ctx: Context, p: Payload) {
  const row = Number.isSafeInteger(p.seq)
    ? get(ctx.db, 'SELECT * FROM ledger WHERE seq = ?', p.seq as number)
    : undefined;
  if (!row || !MONEY_MOVES.includes(row.kind)) {
    throw notFound('Esse lançamento não foi encontrado. Ele pode ter sido apagado.');
  }
  const opened = [row.piggy_id, row.counter_piggy_id].filter(Boolean)
    .map((id) => openPiggy(ctx.db, ctx.actor.id, id, 'contribute'));
  const space = opened[0]!.space;
  const piggies = opened.map((o) => o.piggy);
  const access = piggies.map((piggy) => accessTo(ctx.db, space, piggy)!);
  if (!mayCorrect({ own: row.actor_id === ctx.actor.id, access })) {
    throw forbidden('Só quem fez o lançamento ou quem administra o cofrinho pode mudá-lo.');
  }
  const archived = piggies.find((piggy) => piggy.status !== 'active');
  if (archived) throw conflict(`${archived.name} está arquivado. Reative-o primeiro.`);
  return { row, space, piggies };
}

/**
 * The entries a spend wrote together with its own: the lower balance of the
 * source that paid and the mark that completed the goal. One request wrote them
 * one after the other, with the same moment and person.
 */
function writtenWith(db: DB, spend: Row) {
  if (!isSpend(spend.kind)) return {};
  const next = all(db, 'SELECT * FROM ledger WHERE seq IN (?, ?) AND created_at = ? AND actor_id = ?',
    spend.seq + 1, spend.seq + 2, spend.created_at, spend.actor_id);
  return {
    paid: next.find((r) => r.seq === spend.seq + 1 && r.kind === 'source.balance' && r.amount_minor === -spend.amount_minor),
    completion: next.find((r) => r.kind === 'piggy.completed' && r.piggy_id === spend.piggy_id),
  };
}

/** The source that paid, which has to be one this person may change. */
function paidSource(ctx: Context, paid: Row): Row {
  const { source } = openSource(ctx.db, ctx.actor.id, paid.source_id);
  if (source.status !== 'active') throw conflict(`${source.name} está arquivada. Reative-a primeiro.`);
  return source;
}

/** The balance each entry stored for a piggy bank: what it held once that one was recorded. */
function rebalancePiggy(db: DB, piggyId: string): void {
  let balance = 0;
  const rows = all(db,
    `SELECT seq, kind, piggy_id, amount_minor FROM ledger
     WHERE (piggy_id = ? OR counter_piggy_id = ?) AND kind IN (${MONEY_MOVES.map(() => '?').join(', ')}) ORDER BY seq`,
    piggyId, piggyId, ...MONEY_MOVES);
  for (const r of rows) {
    const from = r.piggy_id === piggyId;
    balance = assertMinor(balance + (from && r.kind !== 'piggy.allocate' ? -r.amount_minor : r.amount_minor));
    run(db, `UPDATE ledger SET ${from ? 'balance_minor' : 'counter_balance_minor'} = ? WHERE seq = ?`, balance, r.seq);
  }
}

/**
 * A source's balances after one of its spends changed. A balance that someone
 * typed in was read from the account and stays; only its difference to the one
 * before is worked out again. A balance lowered by a spend follows the change.
 */
function rebalanceSource(db: DB, source: Row, changedSeq: number): void {
  let balance = 0;
  const rows = all(db,
    `SELECT * FROM ledger WHERE source_id = ? AND kind IN ('source.created','source.balance') ORDER BY seq`,
    source.id);
  for (const r of rows) {
    const spent = r.seq === changedSeq || (JSON.parse(r.changes) as string[]).includes(SPEND_REDUCTION);
    const next = assertMinor(spent ? balance + r.amount_minor : r.balance_minor);
    if (next < 0) {
      throw invalid(
        `${source.name} ficaria com saldo negativo em ${brDate(r.effective_date)}. Atualize o saldo dela primeiro.`,
        'amount');
    }
    run(db, 'UPDATE ledger SET amount_minor = ?, balance_minor = ? WHERE seq = ?', next - balance, next, r.seq);
    balance = next;
  }
}

/** A source's balances are dated in the order they were recorded. */
function requireSourceOrder(db: DB, paid: Row, date: string): void {
  const near = (compare: '<' | '>', order: 'ASC' | 'DESC') => get(db,
    `SELECT effective_date AS date FROM ledger WHERE source_id = ? AND kind IN ('source.created','source.balance')
     AND seq ${compare} ? ORDER BY seq ${order} LIMIT 1`,
    paid.source_id, paid.seq)?.date as string | undefined;
  const before = near('<', 'DESC');
  const after = near('>', 'ASC');
  if (before && date < before) {
    throw invalid(`A data não pode ser anterior a ${brDate(before)}, a atualização anterior da fonte.`, 'effectiveDate');
  }
  if (after && date > after) {
    throw invalid(`A data não pode ser posterior a ${brDate(after)}, a atualização seguinte da fonte.`, 'effectiveDate');
  }
}

/**
 * Applies a change and keeps it only if it leaves things possible: no piggy bank
 * below zero on any day, and no more set aside beyond the sources than before.
 * The command's transaction undoes everything when this refuses.
 */
function settle(
  db: DB, spaceId: string, currency: Currency, piggies: Row[], field: string | undefined, change: () => void,
): void {
  const before = availableTotal(db, spaceId);
  change();
  for (const piggy of piggies) {
    rebalancePiggy(db, piggy.id);
    const short = balanceHistory(piggy.id, piggyMovements(db, piggy.id)).find(([, balance]) => balance < 0);
    if (short) {
      throw invalid(`Com essa mudança, ${piggy.name} ficaria com saldo negativo em ${brDate(short[0])}.`, field);
    }
  }
  const after = availableTotal(db, spaceId);
  if (after < 0 && after < before) {
    throw conflict(
      `Com essa mudança, os cofrinhos ficariam com ${formatMoney(-after, currency)} a mais do que há nas fontes. Retire esse valor de um cofrinho ou atualize uma fonte primeiro.`,
      field);
  }
}

/** The history line for a correction, plus one on the source that paid when its balance moved. */
function record(ctx: Context, row: Row, kind: LedgerKind, changes: string[], source: Row | undefined): void {
  const entry = { spaceId: row.space_id as string, currency: row.currency as Currency, actorId: ctx.actor.id, now: ctx.now };
  append(ctx.db, {
    ...entry, kind, piggyId: row.piggy_id, counterPiggyId: row.counter_piggy_id ?? undefined, changes,
  });
  // Whoever sees the source sees this entry, so it names neither the piggy bank nor the entry.
  if (source) append(ctx.db, { ...entry, kind: 'source.updated', sourceId: source.id, changes: [SOURCE_ADJUSTED] });
}

const summary = (row: Row, paying: boolean) => {
  const verb = paying && isSpend(row.kind) ? 'pago' : VERBS[row.kind as LedgerKind];
  return `${formatMoney(row.amount_minor, row.currency)} ${verb} em ${brDate(row.effective_date)}`;
};

/** Whether the entry is an installment paid: a spend of a piggy bank that pays something off. */
const isPayment = (row: Row, piggies: Row[]) => isSpend(row.kind) && piggies[0]!.objective === 'installment';

export function editEntry(ctx: Context, p: Payload): void {
  const { row, space, piggies } = openEntry(ctx, p);
  const currency = row.currency as Currency;
  const spend = isSpend(row.kind);
  const paying = isPayment(row, piggies);
  const amount = input.amount(p, 'amount', 'o valor', currency, { positive: true });
  const date = input.isoDate(p.effectiveDate, 'effectiveDate', 'a data');
  if (date > localDate(ctx.now)) throw invalid('A data não pode estar no futuro.', 'effectiveDate');
  const note = spend
    ? input.text(p, 'note', paying ? 'a descrição do pagamento' : 'em que o dinheiro foi gasto', 300)
    : input.optionalText(p, 'note', 'a observação', 300);
  // An installment keeps the kind it was recorded with: either way it counts as paid.
  const refill = spend && !paying && p.refill !== undefined ? input.flag(p, 'refill') : row.kind === 'piggy.draw';
  const kind: LedgerKind = spend ? (refill ? 'piggy.draw' : 'piggy.spend') : row.kind;

  const text = (value: string) => (value ? `“${value}”` : 'vazia');
  const progress = (value: string) => (value === 'piggy.draw' ? 'a repor' : 'conta para a meta');
  const changes = ([
    ['Valor', formatMoney(row.amount_minor, currency), formatMoney(amount, currency)],
    ['Data', brDate(row.effective_date), brDate(date)],
    ['Observação', text(row.note), text(note)],
    ...(spend && !paying ? [['Progresso', progress(row.kind), progress(kind)]] : []),
  ] as [string, string, string][])
    .filter(([, a, b]) => a !== b)
    .map(([name, a, b]) => `${name}: de ${a} para ${b}`);
  if (changes.length === 0) return;

  const { paid, completion } = writtenWith(ctx.db, row);
  // A new note or a different effect on the goal leaves the source as it is.
  const moved = amount !== row.amount_minor || date !== row.effective_date;
  const source = paid && moved ? paidSource(ctx, paid) : undefined;
  if (source && date !== row.effective_date) requireSourceOrder(ctx.db, paid!, date);

  settle(ctx.db, space.id, space.currency, piggies, amount !== row.amount_minor ? 'amount' : 'effectiveDate', () => {
    run(ctx.db, 'UPDATE ledger SET kind = ?, amount_minor = ?, effective_date = ?, note = ? WHERE seq = ?',
      kind, amount, date, note, row.seq);
    if (completion && kind === 'piggy.draw') run(ctx.db, 'DELETE FROM ledger WHERE seq = ?', completion.seq);
    else if (completion) run(ctx.db, 'UPDATE ledger SET effective_date = ? WHERE seq = ?', date, completion.seq);
    if (source) {
      run(ctx.db, 'UPDATE ledger SET amount_minor = ?, effective_date = ? WHERE seq = ?', -amount, date, paid!.seq);
      rebalanceSource(ctx.db, source, paid!.seq);
    }
  });
  record(ctx, row, 'piggy.entry_edited', [`Lançamento: ${summary(row, paying)}`, ...changes], source);
}

export function deleteEntry(ctx: Context, p: Payload): void {
  const { row, space, piggies } = openEntry(ctx, p);
  const { paid, completion } = writtenWith(ctx.db, row);
  const source = paid ? paidSource(ctx, paid) : undefined;

  settle(ctx.db, space.id, space.currency, piggies, undefined, () => {
    for (const entry of [row, paid, completion]) {
      if (entry) run(ctx.db, 'DELETE FROM ledger WHERE seq = ?', entry.seq);
    }
    if (source) rebalanceSource(ctx.db, source, paid!.seq);
  });
  record(ctx, row, 'piggy.entry_deleted',
    [`Lançamento: ${summary(row, isPayment(row, piggies))}`, ...(row.note ? [`Observação: “${row.note}”`] : [])], source);
}
