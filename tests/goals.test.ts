import assert from 'node:assert/strict';
import test from 'node:test';
import { AppError } from '../server/errors.ts';
import { goalStatus, type GoalInput } from '../shared/goal.ts';
import { SOURCE_ALREADY_UPDATED } from '../shared/types.ts';
import { world } from './helpers.ts';

const code = (expected: string) => (error: unknown) => error instanceof AppError && error.code === expected;
const find = (w: ReturnType<typeof world>, name: string) => w.snap().piggies.find((p) => p.name === name)!;

test('spending lowers the piggy bank and the source that paid together', () => {
  const w = world();
  const before = find(w, 'Carro novo').goal;
  const sourceId = w.source('Carteira de investimentos');
  w.act(w.owner, 'piggy.spend', { piggyId: w.piggy('Carro novo'), sourceId, amount: '5000', note: 'Deposit on the car' });
  const { summary, ledger, sources } = w.snap();
  const car = find(w, 'Carro novo');
  assert.equal(car.balanceMinor, 700_000);
  assert.equal(sources.find((s) => s.id === sourceId)!.balanceMinor, 1_000_000);
  assert.equal(summary.sourcesMinor, 4_500_000);
  assert.equal(summary.allocatedMinor, 2_900_000);
  assert.equal(summary.availableMinor, 1_600_000);
  assert.equal(summary.hiddenAllocatedMinor, 0);
  // Progress and pace do not move: the money went where it was meant to go.
  assert.equal(car.goal.savedMinor, before.savedMinor);
  assert.equal(car.goal.spentMinor, 500_000);
  assert.equal(car.goal.recentMonthlyMinor, before.recentMonthlyMinor);
  assert.deepEqual(ledger.slice(0, 2).map((e) => [e.kind, e.amountMinor]),
    [['source.balance', -500_000], ['piggy.spend', 500_000]]);
  assert.deepEqual([ledger[0]!.note, ledger[0]!.piggyId, ledger[0]!.changes], ['', null, ['Reduzido por um gasto de cofrinho']]);
  assert.equal(w.snap().trend.at(-1)!.allocatedMinor, 2_900_000);
  assert.equal(w.snap().trend.at(-1)!.sourcesMinor, 4_500_000);
});

test('when the source already has its new balance, only the piggy bank falls', () => {
  const w = world();
  const sourceId = w.source('Carteira de investimentos');
  w.act(w.owner, 'source.balance', { sourceId, balance: '10000' });
  assert.equal(w.snap().summary.availableMinor, 1_100_000);
  w.act(w.owner, 'piggy.spend', { piggyId: w.piggy('Carro novo'), sourceId: SOURCE_ALREADY_UPDATED, amount: '5000', note: 'Car' });
  const { summary, ledger, sources } = w.snap();
  assert.equal(summary.availableMinor, 1_600_000);
  assert.equal(sources.find((s) => s.id === sourceId)!.balanceMinor, 1_000_000);
  assert.equal(ledger[0]!.kind, 'piggy.spend');
  assert.equal(find(w, 'Carro novo').goal.spentMinor, 500_000);
});

test('spending leaves the available balance alone even while money is missing', () => {
  const w = world();
  const sourceId = w.source('Carteira de investimentos');
  w.act(w.owner, 'source.balance', { sourceId: w.source('Novo Banco'), balance: '0' });
  w.act(w.owner, 'source.balance', { sourceId, balance: '9000', acknowledgedShortfallMinor: 200_000 });
  assert.equal(w.snap().summary.availableMinor, -200_000);
  w.act(w.owner, 'piggy.spend', { piggyId: w.piggy('Carro novo'), sourceId, amount: '100', note: 'Tyres' });
  assert.equal(w.snap().summary.availableMinor, -200_000);
});

test('money that has to be saved again takes progress down with it', () => {
  const w = world();
  w.act(w.owner, 'piggy.spend', {
    piggyId: w.piggy('Reserva de emergência'), sourceId: w.source('Millennium BCP'), amount: '2000', note: 'Boiler', refill: true,
  });
  const fund = find(w, 'Reserva de emergência');
  assert.equal(fund.goal.savedMinor, 800_000);
  assert.equal(fund.goal.spentMinor, 0);
  assert.equal(w.snap().summary.availableMinor, 1_600_000);
  assert.throws(() => w.act(w.owner, 'piggy.spend', {
    piggyId: w.piggy('Reserva de emergência'), sourceId: SOURCE_ALREADY_UPDATED, amount: '1', note: 'x', refill: true, completeGoal: true,
  }), code('invalid'));
});

test('a goal can be completed below its target, and reopened', () => {
  const w = world();
  const id = w.piggy('Carro novo');
  w.act(w.owner, 'piggy.spend', {
    piggyId: id, sourceId: w.source('Carteira de investimentos'), amount: '11000', note: 'Bought a used car', completeGoal: true,
  });
  let car = find(w, 'Carro novo');
  assert.equal(car.goal.completed, true);
  assert.equal(car.goal.pace, null);
  assert.equal(car.balanceMinor, 100_000);
  w.act(w.owner, 'piggy.reopen', { piggyId: id });
  car = find(w, 'Carro novo');
  assert.equal(car.goal.completed, false);
  assert.equal(car.goal.savedMinor, 1_200_000);
  assert.throws(() => w.act(w.owner, 'piggy.reopen', { piggyId: id }), code('conflict'));
});

test('a reached goal stays completed after the money is spent and the piggy bank archived', () => {
  const w = world();
  const id = w.piggy('Viagem em família');
  w.act(w.owner, 'piggy.allocate', { piggyId: id, amount: '500' });
  assert.ok(w.snap().notices.some((n) => n.id === `done-${id}`));
  w.act(w.owner, 'piggy.spend', { piggyId: id, sourceId: w.source('Novo Banco'), amount: '4500', note: 'The holiday' });
  assert.ok(!w.snap().notices.some((n) => n.id.endsWith(id)));
  w.act(w.owner, 'piggy.archive', { piggyId: id });
  const holiday = find(w, 'Viagem em família');
  assert.equal(holiday.goal.completed, true);
  assert.equal(holiday.goal.savedMinor, 450_000);
});

test('spending that breaks a rule is refused and changes nothing', () => {
  const w = world();
  const base = { piggyId: w.piggy('Carro novo'), sourceId: w.source('Dinheiro'), amount: '100', note: 'Tyres' };
  const dollars = w.act(w.owner, 'source.create', {
    spaceId: w.home, name: 'Dollar account', type: 'bank', currency: 'USD', balance: '500', visibility: 'shared',
  }).id as string;
  const seq = w.snap().latestSeq;
  const spend = (extra: Record<string, unknown>, who = w.owner) => () => w.act(who, 'piggy.spend', { ...base, ...extra });
  assert.throws(spend({ amount: '12000.01' }), code('invalid'));
  assert.throws(spend({ amount: '0' }), code('invalid'));
  assert.throws(spend({ note: ' ' }), code('invalid'));
  assert.throws(spend({ sourceId: undefined }), code('invalid'));
  assert.throws(spend({ sourceId: '' }), code('invalid'));
  assert.throws(spend({ sourceId: 'invented' }), code('not_found'));
  assert.throws(spend({ sourceId: dollars }), code('invalid'));
  // The cash tin holds 1,500: a source is never spent below zero.
  assert.throws(spend({ amount: '1500.01' }), code('invalid'));
  assert.throws(spend({ effectiveDate: '2026-11-27' }), code('invalid'));
  // The piggy bank's last movement was two days ago, and Wise was recorded after that, yesterday.
  assert.throws(spend({ effectiveDate: '2026-11-23' }), code('invalid'));
  assert.throws(spend({ sourceId: w.source('Wise'), effectiveDate: '2026-11-24' }), code('invalid'));
  assert.throws(spend({}, w.viewer), code('forbidden'));
  assert.equal(w.snap().latestSeq, seq);
  // With the source already updated, only the piggy bank's own history limits the date.
  assert.throws(spend({ sourceId: SOURCE_ALREADY_UPDATED, effectiveDate: '2026-11-23' }), code('invalid'));
  spend({ sourceId: SOURCE_ALREADY_UPDATED, effectiveDate: '2026-11-24' })();
});

test('spending from a source needs permission to change it, and an archived one cannot pay', () => {
  const w = world();
  w.act(w.owner, 'member.update', {
    spaceId: w.home, userId: w.member.id, role: 'member', permissions: ['viewSources', 'createPersonal'],
  });
  const base = { piggyId: w.piggy('Carro novo'), amount: '1', note: 'x' };
  assert.throws(() => w.act(w.member, 'piggy.spend', { ...base, sourceId: w.source('Wise') }), code('forbidden'));
  // Without a source to change, recording the spend is all that is left, and contributing is enough for that.
  w.act(w.member, 'piggy.spend', { ...base, sourceId: SOURCE_ALREADY_UPDATED });
  w.act(w.owner, 'source.archive', { sourceId: w.source('Wise') });
  assert.throws(() => w.act(w.owner, 'piggy.spend', { ...base, sourceId: w.source('Wise') }), code('conflict'));
});

test('a source from another space cannot pay', () => {
  const w = world();
  assert.throws(() => w.act(w.owner, 'piggy.spend', {
    piggyId: w.piggy('Carro novo'), sourceId: w.source('Minha poupança'), amount: '1', note: 'x',
  }), code('invalid'));
});

test('spending from a private piggy bank does not show its name or reason to others', () => {
  const w = world();
  const { id } = w.act(w.owner, 'piggy.create', {
    spaceId: w.home, ownership: 'personal', name: 'Surprise ring', icon: 'gift', category: 'other', priority: 'low',
    initialAmount: '800',
  }) as { id: string };
  w.act(w.owner, 'piggy.spend', { piggyId: id, sourceId: w.source('Wise'), amount: '800', note: 'Jeweller', completeGoal: true });
  const seen = w.snap(w.member);
  assert.doesNotMatch(JSON.stringify(seen), /Surprise ring|Jeweller/);
  assert.equal(seen.ledger[0]!.kind, 'source.balance');
  // The 800 left the available balance when it was allocated; spending it does not move that again.
  assert.equal(seen.summary.availableMinor, 1_520_000);
  assert.equal(seen.summary.hiddenAllocatedMinor, 0);
});

test('the demo goals report what they need and what was added lately', () => {
  const car = find(world(), 'Carro novo').goal;
  assert.equal(car.recentMonthlyMinor, 166_667);
  assert.equal(car.pace, 'on-track');
  assert.ok(car.monthlyNeededMinor! > 0);
});

test('pace compares the recent monthly average with what is needed', () => {
  const input: GoalInput = {
    objective: 'savings', targetMinor: 120_000, targetDate: '2027-11-15', active: true, balanceMinor: 0, spentMinor: 0, recentMinor: 30_000,
    markedComplete: false, paymentDay: null, paymentDayFrom: null, paidThisMonth: false, startedOn: '2026-01-01', today: '2026-11-26',
  };
  // 12 months left for 1,200: 100 a month. 300 over three months is exactly that.
  assert.equal(goalStatus(input).monthlyNeededMinor, 10_000);
  assert.equal(goalStatus(input).pace, 'on-track');
  assert.equal(goalStatus({ ...input, recentMinor: 29_997 }).pace, 'behind');
  assert.equal(goalStatus({ ...input, recentMinor: -5_000 }).pace, 'behind');
  // Six weeks old: the average runs over its own age, not three months.
  assert.equal(goalStatus({ ...input, startedOn: '2026-10-12', recentMinor: 15_000 }).pace, 'on-track');
  assert.equal(goalStatus({ ...input, startedOn: '2026-11-20' }).pace, 'new');
  const late = goalStatus({ ...input, targetDate: '2026-11-25' });
  assert.deepEqual([late.pace, late.overdue, late.monthlyNeededMinor], ['behind', true, null]);
  assert.equal(goalStatus({ ...input, targetDate: null }).pace, null);
  assert.equal(goalStatus({ ...input, active: false }).pace, null);
  assert.equal(goalStatus({ ...input, spentMinor: 120_000 }).completed, true);
});
