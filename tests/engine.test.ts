import assert from 'node:assert/strict';
import test from 'node:test';
import { AppError } from '../server/errors.ts';
import { world } from './helpers.ts';

const code = (expected: string) => (error: unknown) => error instanceof AppError && error.code === expected;

test('the demo household matches the worked example', () => {
  const { snap } = world();
  const { summary, piggies } = snap();
  assert.equal(summary.sourcesMinor, 5_000_000);
  assert.equal(summary.allocatedMinor, 3_400_000);
  assert.equal(summary.availableMinor, 1_600_000);
  assert.equal(summary.hiddenSourcesMinor, 0);
  assert.equal(summary.previousGlobal, null);
  assert.deepEqual(
    Object.fromEntries(piggies.map((p) => [p.name, p.balanceMinor])),
    { 'Reserva de emergência': 1_000_000, 'Carro novo': 1_200_000, 'Reforma da casa': 800_000, 'Viagem em família': 400_000 },
  );
});

test('adding money lowers the available balance and removing it raises it', () => {
  const w = world();
  w.act(w.owner, 'piggy.allocate', { piggyId: w.piggy('Carro novo'), amount: '500' });
  assert.equal(w.snap().summary.availableMinor, 1_550_000);
  w.act(w.owner, 'piggy.withdraw', { piggyId: w.piggy('Carro novo'), amount: '200' });
  assert.equal(w.snap().summary.availableMinor, 1_570_000);
});

test('a transfer leaves the allocated total unchanged', () => {
  const w = world();
  w.act(w.owner, 'piggy.transfer', { fromId: w.piggy('Carro novo'), toId: w.piggy('Reserva de emergência'), amount: '1000.01' });
  const { summary, piggies } = w.snap();
  assert.equal(summary.allocatedMinor, 3_400_000);
  assert.equal(piggies.find((p) => p.name === 'Carro novo')!.balanceMinor, 1_099_999);
  assert.equal(piggies.find((p) => p.name === 'Reserva de emergência')!.balanceMinor, 1_100_001);
});

test('nothing can be taken that a piggy bank does not hold', () => {
  const w = world();
  assert.throws(() => w.act(w.owner, 'piggy.withdraw', { piggyId: w.piggy('Viagem em família'), amount: '4000.01' }), code('invalid'));
  assert.throws(() => w.act(w.owner, 'piggy.transfer', {
    fromId: w.piggy('Viagem em família'), toId: w.piggy('Carro novo'), amount: '9999',
  }), code('invalid'));
});

test('an allocation above the available balance is refused and changes nothing', () => {
  const w = world();
  const before = w.snap().latestSeq;
  assert.throws(
    () => w.act(w.owner, 'piggy.allocate', { piggyId: w.piggy('Carro novo'), amount: '16000.01' }),
    (error: unknown) => error instanceof AppError && error.code === 'insufficient_available' && error.details?.shortfallMinor === 1,
  );
  assert.equal(w.snap().latestSeq, before);
  w.act(w.owner, 'piggy.allocate', { piggyId: w.piggy('Carro novo'), amount: '16000' });
  assert.equal(w.snap().summary.availableMinor, 0);
});

test('the available balance is the sources less what the piggy banks hold, and follows every source change', () => {
  const w = world();
  const wise = w.source('Wise');
  const available = () => w.snap().summary.availableMinor;
  w.act(w.owner, 'source.balance', { sourceId: wise, balance: '4300' });
  assert.equal(available(), 1_650_000);
  const added = w.act(w.owner, 'source.create', {
    spaceId: w.home, name: 'Conta nova', type: 'bank', currency: 'EUR', balance: '1000,01', visibility: 'shared',
  }).id as string;
  assert.equal(available(), 1_750_001);
  w.act(w.owner, 'source.archive', { sourceId: added });
  assert.equal(available(), 1_650_000);
  w.act(w.owner, 'source.restore', { sourceId: added });
  assert.equal(available(), 1_750_001);
  const { summary } = w.snap();
  assert.equal(summary.sourcesMinor, summary.allocatedMinor + summary.availableMinor);
});

test('what a source holds can be set aside, and no more', () => {
  const w = world();
  const car = w.piggy('Carro novo');
  w.act(w.owner, 'source.balance', { sourceId: w.source('Wise'), balance: '4800' });
  assert.throws(() => w.act(w.owner, 'piggy.allocate', { piggyId: car, amount: '17000.01' }), code('insufficient_available'));
  w.act(w.owner, 'piggy.allocate', { piggyId: car, amount: '17000' });
  assert.equal(w.snap().summary.availableMinor, 0);
});

test('the global balance of earlier versions can no longer be written or used', () => {
  const w = world();
  assert.throws(() => w.act(w.owner, 'global.set', { spaceId: w.home, amount: '90000' }), code('invalid'));
  assert.throws(() => w.act(w.owner, 'piggy.allocate', {
    piggyId: w.piggy('Carro novo'), amount: '17000', adjustGlobal: { shortfallMinor: 100_000, reason: 'Gift received' },
  }), code('insufficient_available'));
});

test('reducing a source below what is set aside needs a yes to the exact amount missing', () => {
  const w = world();
  const id = w.source('Carteira de investimentos');
  const set = (balance: string, extra: Record<string, unknown> = {}) =>
    () => w.act(w.owner, 'source.balance', { sourceId: id, balance, ...extra });
  w.act(w.owner, 'source.balance', { sourceId: w.source('Wise'), balance: '0' });
  // 150 in the investments and 122 available once Wise is empty, so emptying them leaves 28 missing.
  assert.equal(w.snap().summary.availableMinor, 1_220_000);
  const entries = w.snap().ledger.length;
  const missing = (error: unknown) => error instanceof AppError && error.code === 'below_allocated'
    && error.field === 'acknowledgeShortfall' && error.details?.gapMinor === 280_000;
  assert.throws(set('0'), missing);
  assert.throws(set('0', { acknowledgedShortfallMinor: 1 }), missing);
  assert.throws(set('0', { acknowledgeShortfall: true }), missing);
  assert.equal(w.snap().ledger.length, entries);
  set('0', { acknowledgedShortfallMinor: 280_000 })();
  const { summary, notices } = w.snap();
  assert.equal(summary.availableMinor, -280_000);
  assert.equal(notices[0]!.id, 'over');
  assert.throws(() => w.act(w.owner, 'piggy.allocate', { piggyId: w.piggy('Carro novo'), amount: '0,01' }), code('insufficient_available'));
  // Raising a source needs no confirmation, even while money is still missing; lowering it again does.
  set('1000')();
  assert.equal(w.snap().summary.availableMinor, -180_000);
  assert.throws(set('999'), code('below_allocated'));
  set('999', { acknowledgedShortfallMinor: 180_100 })();
  set('3000')();
  assert.equal(w.snap().summary.availableMinor, 20_000);
});

test('archiving a source that the piggy banks depend on needs the same yes', () => {
  const w = world();
  const id = w.source('Novo Banco');
  assert.equal(w.snap().summary.availableMinor, 1_600_000);
  // 120 fits within the 160 available, so it goes through at once.
  w.act(w.owner, 'source.archive', { sourceId: id });
  w.act(w.owner, 'source.restore', { sourceId: id });
  const big = w.source('Carteira de investimentos');
  w.act(w.owner, 'piggy.allocate', { piggyId: w.piggy('Carro novo'), amount: '2000' });
  assert.throws(() => w.act(w.owner, 'source.archive', { sourceId: big }),
    (error: unknown) => error instanceof AppError && error.details?.gapMinor === 100_000);
  assert.equal(w.snap().sources.find((s) => s.id === big)!.status, 'active');
  w.act(w.owner, 'source.archive', { sourceId: big, acknowledgedShortfallMinor: 100_000, note: 'Vendida' });
  const { summary, ledger } = w.snap();
  assert.equal(summary.availableMinor, -100_000);
  assert.deepEqual([ledger[0]!.kind, ledger[0]!.note], ['source.archived', 'Vendida']);
});

test('balance dates cannot be in the future or before the last record', () => {
  const w = world();
  const sourceId = w.source('Wise');
  assert.throws(() => w.act(w.owner, 'source.balance', { sourceId, balance: '5000', effectiveDate: '2026-11-27' }), code('invalid'));
  assert.throws(() => w.act(w.owner, 'source.balance', { sourceId, balance: '5000', effectiveDate: '2026-01-01' }), code('invalid'));
});

test('history cannot be rewritten', () => {
  const { db } = world();
  assert.throws(() => db.exec('UPDATE ledger SET amount_minor = 1'), /cannot be changed/);
  assert.throws(() => db.exec('DELETE FROM ledger'), /cannot be deleted/);
  assert.throws(() => db.exec('DELETE FROM audit_log'), /cannot be deleted/);
});

test('a source update adds history and moves the available balance by the difference', () => {
  const w = world();
  const id = w.source('Wise');
  const before = w.snap().sources.find((s) => s.id === id)!.history.length;
  w.act(w.owner, 'source.balance', { sourceId: id, balance: '3500' });
  const after = w.snap();
  assert.equal(after.sources.find((s) => s.id === id)!.history.length, before + 1);
  assert.equal(after.summary.sourcesMinor, 4_970_000);
  assert.equal(after.summary.availableMinor, 1_570_000);
});

test('another currency is totalled apart, never converted and never available', () => {
  const w = world();
  const dollars = w.act(w.owner, 'source.create', {
    spaceId: w.home, name: 'Dollar account', type: 'bank', currency: 'USD', balance: '100', visibility: 'shared',
  }).id as string;
  const { summary } = w.snap();
  assert.equal(summary.sourcesMinor, 5_000_000);
  assert.equal(summary.availableMinor, 1_600_000);
  assert.deepEqual(summary.otherCurrencies, [{ currency: 'USD', totalMinor: 10_000, count: 1 }]);
  // Nothing in it can be missed, so emptying it needs no confirmation.
  w.act(w.owner, 'source.balance', { sourceId: dollars, balance: '0' });
  w.act(w.owner, 'source.archive', { sourceId: dollars });
  assert.equal(w.snap().summary.availableMinor, 1_600_000);
  assert.throws(() => w.act(w.owner, 'space.update', { spaceId: w.home, name: 'Home', currency: 'USD' }), code('conflict'));
});

test('a space without sources has nothing available until one is added', () => {
  const w = world();
  const space = w.act(w.owner, 'space.create', { name: 'Casa nova', currency: 'EUR' }).id as string;
  const first = w.snap(w.owner, space);
  assert.deepEqual([first.summary.availableMinor, first.summary.hasSources, first.summary.previousGlobal], [0, false, null]);
  assert.equal(first.notices[0]!.id, 'no-sources');
  const { id } = w.act(w.owner, 'piggy.create', {
    spaceId: space, ownership: 'shared', name: 'Sofá', icon: 'armchair', category: 'home', priority: 'low',
  }) as { id: string };
  assert.throws(() => w.act(w.owner, 'piggy.allocate', { piggyId: id, amount: '1' }), code('insufficient_available'));
  w.act(w.owner, 'source.create', { spaceId: space, name: 'Carteira', type: 'cash', currency: 'EUR', balance: '50', visibility: 'shared' });
  w.act(w.owner, 'piggy.allocate', { piggyId: id, amount: '50' });
  const after = w.snap(w.owner, space);
  assert.deepEqual([after.summary.availableMinor, after.summary.hasSources, after.notices.length], [0, true, 0]);
});

test('the trend follows what the sources held on each date, leaving archived ones out from then on', () => {
  const w = world();
  const at = (date: string) => w.snap().trend.filter((p) => p.date <= date).at(-1)!;
  assert.equal(at('2026-05-31').sourcesMinor, 4_015_000);
  assert.equal(at('2026-11-26').sourcesMinor, 5_000_000);
  assert.equal(at('2026-11-26').allocatedMinor, 3_400_000);
  const past = at('2026-11-01').sourcesMinor;
  w.act(w.owner, 'source.archive', { sourceId: w.source('Wise') });
  assert.equal(at('2026-11-26').sourcesMinor, 4_620_000);
  assert.equal(at('2026-11-01').sourcesMinor, past);
  w.act(w.owner, 'source.restore', { sourceId: w.source('Wise') });
  assert.equal(at('2026-11-26').sourcesMinor, 5_000_000);
});

test('archiving releases the money first, with a record', () => {
  const w = world();
  const id = w.piggy('Viagem em família');
  assert.throws(() => w.act(w.owner, 'piggy.archive', { piggyId: id }), code('has_funds'));
  w.act(w.owner, 'piggy.archive', { piggyId: id, releaseFunds: true });
  assert.equal(w.snap().summary.availableMinor, 2_000_000);
  assert.throws(() => w.act(w.owner, 'piggy.allocate', { piggyId: id, amount: '1' }), code('conflict'));
  w.act(w.owner, 'piggy.restore', { piggyId: id });
});

test('a new piggy bank with too large a first amount is not created at all', () => {
  const w = world();
  assert.throws(() => w.act(w.owner, 'piggy.create', {
    spaceId: w.home, ownership: 'shared', name: 'Boat', icon: 'wallet', category: 'other', priority: 'low',
    initialAmount: '999999',
  }), code('insufficient_available'));
  assert.equal(w.snap().piggies.length, 4);
});

test('a repeated submission is applied once', () => {
  const w = world();
  const payload = { piggyId: w.piggy('Carro novo'), amount: '100' };
  w.act(w.owner, 'piggy.allocate', payload, 'op-1');
  w.act(w.owner, 'piggy.allocate', payload, 'op-1');
  assert.equal(w.snap().summary.availableMinor, 1_590_000);
});
