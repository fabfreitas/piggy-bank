import assert from 'node:assert/strict';
import test from 'node:test';
import { AppError } from '../server/errors.ts';
import { balanceHistory, withdrawableOn } from '../shared/history.ts';
import { world } from './helpers.ts';

// Today in these tests is 26/11/2026.
const refused = (field: string) => (error: unknown) =>
  error instanceof AppError && error.code === 'invalid' && error.field === field;
const find = (w: ReturnType<typeof world>, name: string) => w.snap().piggies.find((p) => p.name === name)!;

/** An empty piggy bank, created today. */
function fresh(extra: Record<string, unknown> = {}) {
  const w = world();
  const { id } = w.act(w.owner, 'piggy.create', {
    spaceId: w.home, ownership: 'shared', name: 'IRS', icon: 'receipt-euro', category: 'taxes', priority: 'medium', ...extra,
  }) as { id: string };
  const add = (amount: string, effectiveDate?: unknown) => w.act(w.owner, 'piggy.allocate', { piggyId: id, amount, effectiveDate });
  const take = (amount: string, effectiveDate?: unknown) => w.act(w.owner, 'piggy.withdraw', { piggyId: id, amount, effectiveDate });
  const history = () => balanceHistory(id, w.snap().ledger);
  const piggy = () => w.snap().piggies.find((p) => p.id === id)!;
  return { w, id, add, take, history, piggy };
}

test('money added or removed without a date is dated today', () => {
  const { w, add, take } = fresh();
  add('100');
  take('10', '');
  assert.deepEqual(w.snap().ledger.slice(0, 2).map((e) => e.effectiveDate), ['2026-11-26', '2026-11-26']);
});

test('the chosen date is recorded as the date of the movement', () => {
  const { w, add, take } = fresh();
  add('100', '2026-03-10');
  take('10', '2026-04-02');
  const [taken, added] = w.snap().ledger;
  assert.deepEqual([added!.kind, added!.effectiveDate], ['piggy.allocate', '2026-03-10']);
  assert.deepEqual([taken!.kind, taken!.effectiveDate], ['piggy.withdraw', '2026-04-02']);
  // When it was recorded stays apart from when it happened.
  assert.equal(taken!.createdAt.slice(0, 10), '2026-11-26');
});

test('a future or invalid date is refused and changes nothing', () => {
  const { w, add, take } = fresh();
  add('100');
  const seq = w.snap().latestSeq;
  for (const date of ['2026-11-27', '2027-01-01', '2026-02-30', '26/11/2026', '2026-11', 'ontem', 20261101, 0]) {
    assert.throws(() => add('1', date), refused('effectiveDate'), `adding on ${date}`);
    assert.throws(() => take('1', date), refused('effectiveDate'), `removing on ${date}`);
  }
  assert.equal(w.snap().latestSeq, seq);
});

test('the history adds up by date, whatever the order of recording', () => {
  const { add, take, history, piggy } = fresh();
  add('500');
  add('200', '2026-09-01');
  take('50', '2026-10-01');
  add('30', '2026-09-01');
  assert.deepEqual(history(), [
    ['2026-09-01', 23_000],
    ['2026-10-01', 18_000],
    ['2026-11-26', 68_000],
  ]);
  assert.equal(piggy().balanceMinor, 68_000);
});

test('the history of a piggy bank counts both sides of a transfer and money spent', () => {
  const w = world();
  const car = w.piggy('Carro novo');
  const trip = w.piggy('Viagem em família');
  w.act(w.owner, 'piggy.allocate', { piggyId: car, amount: '100', effectiveDate: '2026-01-05' });
  w.act(w.owner, 'piggy.spend', { piggyId: car, amount: '1000', note: 'Pneus' });
  for (const id of [car, trip]) {
    const history = balanceHistory(id, w.snap().ledger);
    assert.equal(history.at(-1)![1], w.snap().piggies.find((p) => p.id === id)!.balanceMinor);
    assert.ok(history.every(([, balance]) => balance >= 0));
  }
  assert.deepEqual(balanceHistory(car, w.snap().ledger)[0], ['2026-01-05', 10_000]);
});

test('money cannot be removed with a date on which it was not there yet', () => {
  const { w, id, add, take, history } = fresh();
  add('100', '2026-10-10');
  add('400');
  const seq = w.snap().latestSeq;
  assert.throws(() => take('1', '2026-10-09'), refused('effectiveDate'));
  assert.throws(() => take('100.01', '2026-10-10'), refused('effectiveDate'));
  assert.equal(w.snap().latestSeq, seq);
  assert.equal(withdrawableOn(id, w.snap().ledger, '2026-10-09'), 0);
  assert.equal(withdrawableOn(id, w.snap().ledger, '2026-10-10'), 10_000);
  assert.equal(withdrawableOn(id, w.snap().ledger, '2026-11-26'), 50_000);
  // The same day the money arrived is accepted.
  take('100', '2026-10-10');
  assert.deepEqual(history(), [['2026-10-10', 0], ['2026-11-26', 40_000]]);
});

test('a removal cannot leave a later date below zero', () => {
  const { w, id, add, take } = fresh();
  add('300', '2026-06-01');
  take('250', '2026-08-01');
  add('500');
  // 300 were there in July, but 250 of them left in August.
  assert.equal(withdrawableOn(id, w.snap().ledger, '2026-07-01'), 5_000);
  assert.throws(() => take('50.01', '2026-07-01'),
    (error: unknown) => error instanceof AppError && /01\/07\/2026/.test(error.message) && /50,00/.test(error.message));
  take('50', '2026-07-01');
});

test('the monthly plan counts money in the month of its date', () => {
  const { add, take, piggy } = fresh({ monthlyPlan: '100' });
  add('80', '2026-10-31');
  assert.equal(piggy().plan.dueMinor, 10_000);
  add('60', '2026-11-01');
  assert.equal(piggy().plan.dueMinor, 4_000);
  take('20', '2026-10-31');
  assert.equal(piggy().plan.dueMinor, 4_000);
  take('20', '2026-11-02');
  assert.equal(piggy().plan.dueMinor, 6_000);
});

test('the pace counts from the first movement when it is dated before the creation', () => {
  const { add, piggy } = fresh({ target: '1200', targetDate: '2027-11-15' });
  assert.equal(piggy().goal.pace, 'new');
  // Ninety days of history, so the money is spread over three months rather than one.
  add('150', '2026-08-28');
  add('150', '2026-10-01');
  assert.equal(piggy().goal.recentMonthlyMinor, 10_000);
  assert.equal(piggy().goal.pace, 'on-track');
});

test('money dated before the last 90 days adds to the goal but not to the recent pace', () => {
  const w = world();
  const before = find(w, 'Carro novo').goal;
  w.act(w.owner, 'piggy.allocate', { piggyId: w.piggy('Carro novo'), amount: '1000', effectiveDate: '2026-01-01' });
  const after = find(w, 'Carro novo').goal;
  assert.equal(after.savedMinor, before.savedMinor + 100_000);
  assert.equal(after.recentMonthlyMinor, before.recentMonthlyMinor);
});

test('the trend places a backdated movement on its date', () => {
  const w = world();
  const at = (date: string) => w.snap().trend.filter((p) => p.date <= date).at(-1)!.allocatedMinor;
  const [july, today] = [at('2026-07-01'), at('2026-11-26')];
  w.act(w.owner, 'piggy.allocate', { piggyId: w.piggy('Carro novo'), amount: '100', effectiveDate: '2026-07-01' });
  assert.equal(at('2026-07-01'), july + 10_000);
  assert.equal(at('2026-11-26'), today + 10_000);
  const dates = w.snap().trend.map((p) => p.date);
  assert.deepEqual(dates, [...dates].sort());
});

test('a global adjustment made with a backdated addition is dated today', () => {
  const w = world();
  w.act(w.owner, 'piggy.allocate', {
    piggyId: w.piggy('Carro novo'), amount: '17000', effectiveDate: '2026-11-01',
    adjustGlobal: { shortfallMinor: 100_000, reason: 'Dinheiro que faltava registrar' },
  });
  const [added, global] = w.snap().ledger;
  assert.equal(added!.effectiveDate, '2026-11-01');
  assert.deepEqual([global!.kind, global!.effectiveDate], ['global.set', '2026-11-26']);
});
