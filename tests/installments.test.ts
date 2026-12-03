import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { all, get, openDatabase } from '../server/db.ts';
import { AppError } from '../server/errors.ts';
import { seed } from '../server/seed.ts';
import { goalStatus, type GoalInput } from '../shared/goal.ts';
import { paidHistory } from '../shared/history.ts';
import { SOURCE_ALREADY_UPDATED } from '../shared/types.ts';
import { NOW, world } from './helpers.ts';

// Today in these tests is 26/11/2026.
const refused = (code: string, field?: string) => (error: unknown) =>
  error instanceof AppError && error.code === code && (!field || error.field === field);

const BASE = { ownership: 'shared', name: 'Empréstimo', icon: 'wallet', category: 'other', priority: 'medium' };

/** A new piggy bank paying off 6,000, unless told otherwise. */
function loan(extra: Record<string, unknown> = {}) {
  const w = world();
  const { id } = w.act(w.owner, 'piggy.create', {
    spaceId: w.home, ...BASE, objective: 'installment', target: '6000', ...extra,
  }) as { id: string };
  const piggy = (piggyId = id) => w.snap().piggies.find((p) => p.id === piggyId)!;
  const add = (amount: string, more: Record<string, unknown> = {}) =>
    w.act(w.owner, 'piggy.allocate', { piggyId: id, amount, ...more });
  const pay = (amount: string, more: Record<string, unknown> = {}) => w.act(w.owner, 'piggy.spend', {
    piggyId: id, sourceId: w.source('Carteira de investimentos'), amount, note: 'Parcela', ...more,
  });
  const edit = (changes: Record<string, unknown>) => w.act(w.owner, 'piggy.update', { piggyId: id, ...BASE, ...changes });
  const spendEntry = () => w.snap().ledger.find((e) => e.piggyId === id && ['piggy.spend', 'piggy.draw'].includes(e.kind))!;
  return { w, id, piggy, add, pay, edit, spendEntry };
}

/** Turns one of the demonstration piggy banks into another objective, keeping what it has. */
function convert(w: ReturnType<typeof world>, name: string, changes: Record<string, unknown> = {}) {
  const before = w.snap().piggies.find((p) => p.name === name)!;
  w.act(w.owner, 'piggy.update', {
    piggyId: before.id, name, icon: before.icon, category: before.category, priority: before.priority,
    objective: 'installment', target: String(before.targetMinor! / 100), ...changes,
  });
  return w.snap().piggies.find((p) => p.id === before.id)!;
}

test('paying in installments needs the amount to pay off', () => {
  const w = world();
  const create = (target?: string) => () => w.act(w.owner, 'piggy.create', {
    spaceId: w.home, ...BASE, objective: 'installment', target,
  });
  for (const target of [undefined, '', '  ', '0']) assert.throws(create(target), refused('invalid', 'target'));
  const { id, edit } = loan();
  assert.ok(id);
  assert.throws(() => edit({ target: '' }), refused('invalid', 'target'));
  assert.throws(() => edit({ target: '6000', objective: 'other' }), refused('invalid', 'objective'));
});

test('a piggy bank saves money unless told otherwise, and keeps its objective when left out', () => {
  const w = world();
  assert.ok(w.snap().piggies.every((p) => p.objective === 'savings'));
  const { piggy, edit } = loan();
  edit({ target: '7000' });
  assert.equal(piggy().objective, 'installment');
  assert.equal(piggy().targetMinor, 700_000);
});

test('money put in leaves the available balance, and only payments lower what is owed', () => {
  const { w, piggy, add, pay } = loan();
  const before = w.snap().summary;
  add('1000');
  assert.equal(w.snap().summary.availableMinor, before.availableMinor - 100_000);
  assert.equal(piggy().balanceMinor, 100_000);
  assert.equal(piggy().goal.savedMinor, 0);
  assert.equal(piggy().goal.remainingMinor, 600_000);

  pay('500');
  const { summary } = w.snap();
  // The source and the piggy bank fell together.
  assert.equal(summary.availableMinor, before.availableMinor - 100_000);
  assert.equal(summary.sourcesMinor, before.sourcesMinor - 50_000);
  assert.equal(piggy().balanceMinor, 50_000);
  assert.equal(piggy().goal.savedMinor, 50_000);
  assert.equal(piggy().goal.spentMinor, 50_000);
  assert.equal(piggy().goal.remainingMinor, 550_000);
  assert.equal(piggy().goal.completed, false);
});

test('taking money out or moving it leaves what is owed alone', () => {
  const { w, id, piggy, add, pay } = loan();
  add('1000');
  pay('100');
  w.act(w.owner, 'piggy.withdraw', { piggyId: id, amount: '200' });
  w.act(w.owner, 'piggy.transfer', { fromId: id, toId: w.piggy('Carro novo'), amount: '300' });
  assert.equal(piggy().balanceMinor, 40_000);
  assert.equal(piggy().goal.remainingMinor, 590_000);
});

test('a payment cannot be larger than what the piggy bank holds, and is never to be saved again', () => {
  const { piggy, add, pay, spendEntry } = loan();
  add('300');
  assert.throws(() => pay('301'), refused('invalid', 'amount'));
  pay('100', { refill: true });
  assert.equal(spendEntry().kind, 'piggy.spend');
  assert.equal(piggy().goal.savedMinor, 10_000);
});

test('paying what is owed, or more, pays the debt off', () => {
  const { w, id, piggy, add, pay } = loan({ target: '400' });
  add('600');
  pay('450');
  assert.equal(piggy().goal.completed, true);
  assert.equal(piggy().goal.remainingMinor, 0);
  assert.equal(piggy().goal.savedMinor, 45_000);
  const notice = w.snap().notices.find((n) => n.id === `done-${id}`)!;
  assert.match(notice.title, /quitado/);
  pay('150');
  assert.ok(!w.snap().notices.some((n) => n.id.endsWith(id)));
});

test('money inside is not payment, however much there is', () => {
  const { piggy, add } = loan({ target: '400' });
  add('900');
  assert.equal(piggy().goal.completed, false);
  assert.equal(piggy().goal.remainingMinor, 40_000);
});

test('a payment can settle the debt below the target, and it can be reopened', () => {
  const { w, id, piggy, add, pay } = loan();
  add('1000');
  pay('900', { completeGoal: true });
  assert.equal(piggy().goal.completed, true);
  assert.equal(piggy().goal.remainingMinor, 0);
  w.act(w.owner, 'piggy.reopen', { piggyId: id });
  assert.equal(piggy().goal.completed, false);
  assert.equal(piggy().goal.remainingMinor, 510_000);
});

test('correcting or deleting a payment moves what is owed', () => {
  const { w, piggy, add, pay, spendEntry } = loan();
  add('1000');
  pay('500');
  const { seq, effectiveDate } = spendEntry();
  w.act(w.owner, 'entry.edit', { seq, amount: '200', effectiveDate, note: 'Parcela', refill: true });
  assert.equal(spendEntry().kind, 'piggy.spend');
  assert.equal(piggy().goal.remainingMinor, 580_000);
  const edited = w.snap().ledger.find((e) => e.kind === 'piggy.entry_edited')!;
  assert.match(edited.changes[0]!, /pago em/);
  assert.ok(!edited.changes.some((c) => c.startsWith('Progresso')));
  w.act(w.owner, 'entry.delete', { seq });
  assert.equal(piggy().goal.remainingMinor, 600_000);
  assert.equal(piggy().balanceMinor, 100_000);
});

test('the date and pace of a debt follow what has been paid', () => {
  const { piggy, add, pay } = loan({ targetDate: '2027-11-30' });
  add('1500', { effectiveDate: '2026-09-01' });
  // Saved but not paid: twelve months to pay the whole amount.
  assert.equal(piggy().goal.monthlyNeededMinor, 50_000);
  assert.equal(piggy().goal.recentMonthlyMinor, 0);
  assert.equal(piggy().goal.pace, 'behind');
  pay('1500', { sourceId: SOURCE_ALREADY_UPDATED, effectiveDate: '2026-09-02' });
  assert.equal(piggy().goal.monthlyNeededMinor, 37_500);
  assert.ok(piggy().goal.recentMonthlyMinor >= 37_500);
  assert.equal(piggy().goal.pace, 'on-track');
});

test('the monthly plan asks only for what still has to be put in', () => {
  const { piggy, add, pay } = loan({ target: '600', monthlyPlan: '500' });
  assert.equal(piggy().plan.dueMinor, 50_000);
  add('200', { effectiveDate: '2026-10-01' });
  pay('100');
  // 500 owed, 100 of it already inside.
  assert.equal(piggy().plan.dueMinor, 40_000);
  add('400', { effectiveDate: '2026-10-02' });
  assert.equal(piggy().plan.dueMinor, 0);
});

test('a notice about a debt says what is still to be paid', () => {
  const { w, id } = loan({ targetDate: '2026-12-20' });
  const notice = w.snap().notices.find((n) => n.id === `soon-${id}`)!;
  assert.match(notice.detail, /^Falta pagar/);
});

test('converting counts every earlier spend as paid, those to be saved again included', () => {
  const w = world();
  const id = w.piggy('Reserva de emergência');
  const spend = (amount: string, refill: boolean) => w.act(w.owner, 'piggy.spend', {
    piggyId: id, sourceId: SOURCE_ALREADY_UPDATED, amount, note: 'x', refill,
  });
  spend('1000', false);
  spend('500', true);
  const before = w.snap();
  const converted = convert(w, 'Reserva de emergência');
  assert.equal(converted.objective, 'installment');
  assert.equal(converted.goal.savedMinor, 150_000);
  assert.equal(converted.goal.remainingMinor, converted.targetMinor! - 150_000);
  assert.equal(w.snap().summary.availableMinor, before.summary.availableMinor);
  const log = w.snap().ledger.find((e) => e.kind === 'piggy.updated')!;
  assert.ok(log.changes.includes('Objetivo: de juntar dinheiro para pagamento parcelado'));

  // Converting back loses nothing: each spend means again what it meant.
  const back = convert(w, 'Reserva de emergência', { objective: 'savings' });
  assert.equal(back.goal.savedMinor, back.balanceMinor + 100_000);
});

test('converting a piggy bank without a target asks for one', () => {
  const w = world();
  const { id } = w.act(w.owner, 'piggy.create', { spaceId: w.home, ...BASE }) as { id: string };
  const update = (target?: string) => () => w.act(w.owner, 'piggy.update', {
    piggyId: id, ...BASE, objective: 'installment', target,
  });
  assert.throws(update(), refused('invalid', 'target'));
  update('900')();
  assert.equal(w.snap().piggies.find((p) => p.id === id)!.goal.remainingMinor, 90_000);
});

test('converting reopens a goal that had been marked completed', () => {
  const w = world();
  w.act(w.owner, 'piggy.spend', {
    piggyId: w.piggy('Carro novo'), sourceId: SOURCE_ALREADY_UPDATED, amount: '100', note: 'x', completeGoal: true,
  });
  const converted = convert(w, 'Carro novo');
  assert.equal(converted.goal.markedComplete, false);
  assert.equal(converted.goal.completed, false);
  assert.equal(w.snap().ledger[0]!.kind, 'piggy.reopened');
});

test('converting needs permission to manage the piggy bank', () => {
  const { w, id } = loan({ objective: 'savings', access: [] });
  assert.throws(() => w.act(w.viewer, 'piggy.update', { piggyId: id, ...BASE, objective: 'installment', target: '1' }),
    (error: unknown) => error instanceof AppError);
});

test('payments add up by date', () => {
  const { w, id, add, pay } = loan();
  add('1000', { effectiveDate: '2026-08-01' });
  pay('100', { sourceId: SOURCE_ALREADY_UPDATED, effectiveDate: '2026-09-10' });
  pay('50', { sourceId: SOURCE_ALREADY_UPDATED, effectiveDate: '2026-09-10' });
  pay('25', { sourceId: SOURCE_ALREADY_UPDATED, effectiveDate: '2026-10-10' });
  assert.deepEqual(paidHistory(id, w.snap().ledger), [['2026-09-10', 15_000], ['2026-10-10', 17_500]]);
});

test('a database without objectives gets them, keeping a copy', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'piggy-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const path = join(folder, 'old.db');
  const first = openDatabase(path);
  seed(first, NOW);
  const ledger = get(first, 'SELECT COUNT(*) AS n FROM ledger')!.n;
  first.exec('ALTER TABLE piggies DROP COLUMN objective; PRAGMA user_version = 2');
  first.close();

  const db = openDatabase(path);
  assert.equal(get(db, 'PRAGMA user_version')!.user_version, 4);
  assert.deepEqual(all(db, 'SELECT DISTINCT objective FROM piggies').map((r) => r.objective), ['savings']);
  assert.equal(get(db, 'SELECT COUNT(*) AS n FROM ledger')!.n, ledger);
  db.close();
  assert.ok(existsSync(`${path}.antes-da-versao-4.bak`));
});

// ---- payment day ----

const payInput = (more: Partial<GoalInput> = {}): GoalInput => ({
  objective: 'installment', targetMinor: 600_000, targetDate: '2027-11-15', active: true, balanceMinor: 0, spentMinor: 0,
  recentMinor: 0, markedComplete: false, paymentDay: 10, paymentDayFrom: null, paidThisMonth: false,
  startedOn: '2026-01-01', today: '2026-11-26', ...more,
});

test('with a payment day, an unpaid month is late only once the day has passed', () => {
  const late = goalStatus(payInput());
  assert.equal(late.pace, 'behind');
  assert.deepEqual(late.payment, { day: 10, dueOn: '2026-11-10', paid: false, late: true });
  // The day itself is still in time, and so is a day yet to come.
  assert.equal(goalStatus(payInput({ today: '2026-11-10' })).pace, 'on-track');
  assert.equal(goalStatus(payInput({ paymentDay: 28 })).pace, 'on-track');
  // Paid this month, whenever: nothing is late, whatever the 90-day average says.
  const paid = goalStatus(payInput({ paidThisMonth: true }));
  assert.deepEqual([paid.pace, paid.payment!.late], ['on-track', false]);
});

test('without a payment day the pace still follows the recent average', () => {
  const g = goalStatus(payInput({ paymentDay: null }));
  assert.equal(g.payment, null);
  assert.equal(g.pace, 'behind');
  assert.equal(goalStatus(payInput({ paymentDay: null, recentMinor: 600_000 })).pace, 'on-track');
});

test('a payment day in a short month falls on its last day', () => {
  assert.equal(goalStatus(payInput({ paymentDay: 31, today: '2027-02-27' })).payment!.dueOn, '2027-02-28');
  assert.equal(goalStatus(payInput({ paymentDay: 31, today: '2027-02-27' })).pace, 'on-track');
  assert.equal(goalStatus(payInput({ paymentDay: 31, today: '2028-02-29' })).payment!.dueOn, '2028-02-29');
  assert.equal(goalStatus(payInput({ paymentDay: 31, today: '2026-11-30' })).pace, 'on-track');
});

test('an installment due before the day was set is not judged', () => {
  assert.equal(goalStatus(payInput({ paymentDayFrom: '2026-11-20' })).pace, 'on-track');
  assert.equal(goalStatus(payInput({ paymentDayFrom: '2026-11-09' })).pace, 'behind');
});

test('a paid-off, archived or marked debt has no installment to be late on', () => {
  for (const more of [{ spentMinor: 600_000 }, { markedComplete: true }, { active: false }]) {
    const g = goalStatus(payInput(more));
    assert.deepEqual([g.pace, g.payment], [null, null]);
  }
});

test('a payment day works without a target date, and a past target date still means behind', () => {
  assert.equal(goalStatus(payInput({ targetDate: null, paidThisMonth: true })).pace, 'on-track');
  assert.equal(goalStatus(payInput({ targetDate: '2026-11-01', paidThisMonth: true })).pace, 'behind');
});

test('a payment day is asked for, validated, remembered and kept only for installments', () => {
  const { w, id, piggy, edit: change, pay, add } = loan({ paymentDay: '10' });
  const edit = (c: Record<string, unknown>) => change({ target: '6000', ...c });
  assert.equal(piggy().paymentDay, 10);
  // Today is the 26th and the day was set today: this month's installment is not late yet.
  assert.deepEqual([piggy().goal.pace, piggy().goal.payment!.late], ['on-track', false]);
  for (const bad of ['0', '32', '1.5', 'dez', '-1']) assert.throws(() => edit({ paymentDay: bad }), refused('invalid', 'paymentDay'));
  edit({ paymentDay: '15' });
  assert.equal(piggy().paymentDay, 15);
  assert.ok(w.snap().ledger.some((e) => e.piggyId === id && e.changes.some((c) => c.includes('Dia do pagamento: de dia 10 para dia 15'))));
  // Left out, it stays; sent empty, it goes.
  edit({});
  assert.equal(piggy().paymentDay, 15);
  edit({ paymentDay: '' });
  assert.equal(piggy().paymentDay, null);
  assert.equal(piggy().goal.payment, null);
  edit({ paymentDay: '5' });
  // Paying counts, and becoming savings again drops the day.
  add('500');
  pay('500');
  assert.equal(piggy().goal.payment!.paid, true);
  edit({ objective: 'savings' });
  assert.equal(piggy().paymentDay, null);
});

test('a debt that has a payment day past due turns late until something is paid', () => {
  const { w, id } = loan();
  // Back-date the day the payment day was set, as if it had been agreed long ago.
  w.act(w.owner, 'piggy.update', { piggyId: id, ...BASE, objective: 'installment', target: '6000', paymentDay: '10' });
  w.db.prepare('UPDATE piggies SET payment_day_from = ? WHERE id = ?').run('2026-01-01', id);
  const now = () => w.snap().piggies.find((p) => p.id === id)!.goal;
  assert.equal(now().pace, 'behind');
  w.act(w.owner, 'piggy.allocate', { piggyId: id, amount: '100' });
  w.act(w.owner, 'piggy.spend', { piggyId: id, sourceId: w.source('Carteira de investimentos'), amount: '100', note: 'Parcela' });
  assert.equal(now().pace, 'on-track');
});

test('the database gains the payment day columns when upgraded from version 3', () => {
  const dir = mkdtempSync(join(tmpdir(), 'piggy-'));
  try {
    const path = join(dir, 'old.db');
    const db = openDatabase(path);
    seed(db, NOW);
    db.exec('ALTER TABLE piggies DROP COLUMN payment_day; ALTER TABLE piggies DROP COLUMN payment_day_from; PRAGMA user_version = 3');
    db.close();
    const upgraded = openDatabase(path);
    assert.deepEqual(Object.keys(get(upgraded, 'SELECT payment_day, payment_day_from FROM piggies LIMIT 1')!), ['payment_day', 'payment_day_from']);
    assert.ok(existsSync(`${path}.antes-da-versao-4.bak`));
    upgraded.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
