import assert from 'node:assert/strict';
import test from 'node:test';
import { AppError } from '../server/errors.ts';
import { world } from './helpers.ts';

const code = (expected: string) => (error: unknown) => error instanceof AppError && error.code === expected;

test('the demo household matches the worked example', () => {
  const { snap } = world();
  const { summary, piggies } = snap();
  assert.equal(summary.globalMinor, 5_000_000);
  assert.equal(summary.allocatedMinor, 3_400_000);
  assert.equal(summary.availableMinor, 1_600_000);
  assert.equal(summary.sourcesMinor, 4_920_000);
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

test('an authorised adjustment raises the global balance by exactly the shortfall', () => {
  const w = world();
  const request = { piggyId: w.piggy('Carro novo'), amount: '17000' };
  assert.throws(() => w.act(w.owner, 'piggy.allocate', { ...request, adjustGlobal: { shortfallMinor: 100_000 } }), code('invalid'));
  assert.throws(() => w.act(w.owner, 'piggy.allocate', { ...request, adjustGlobal: { shortfallMinor: 5, reason: 'Old figure' } }),
    code('insufficient_available'));
  w.act(w.owner, 'piggy.allocate', { ...request, adjustGlobal: { shortfallMinor: 100_000, reason: 'Gift received' } });
  const { summary, ledger } = w.snap();
  assert.equal(summary.globalMinor, 5_100_000);
  assert.equal(summary.availableMinor, 0);
  assert.deepEqual(ledger.slice(0, 2).map((e) => e.kind), ['piggy.allocate', 'global.set']);
});

test('a global balance below the allocated total needs an explicit reason', () => {
  const w = world();
  assert.throws(() => w.act(w.owner, 'global.set', { spaceId: w.home, amount: '30000' }), code('below_allocated'));
  assert.throws(() => w.act(w.owner, 'global.set', { spaceId: w.home, amount: '30000', acknowledgeShortfall: true }), code('invalid'));
  w.act(w.owner, 'global.set', { spaceId: w.home, amount: '30000', acknowledgeShortfall: true, note: 'Roof repair paid' });
  const { summary, notices } = w.snap();
  assert.equal(summary.availableMinor, -400_000);
  assert.equal(notices[0]!.id, 'over');
  assert.throws(() => w.act(w.owner, 'piggy.allocate', { piggyId: w.piggy('Carro novo'), amount: '1' }), code('insufficient_available'));
});

test('balance dates cannot be in the future or before the last record', () => {
  const w = world();
  assert.throws(() => w.act(w.owner, 'global.set', { spaceId: w.home, amount: '50000', effectiveDate: '2026-11-27' }), code('invalid'));
  assert.throws(() => w.act(w.owner, 'global.set', { spaceId: w.home, amount: '50000', effectiveDate: '2026-01-01' }), code('invalid'));
});

test('history cannot be rewritten', () => {
  const { db } = world();
  assert.throws(() => db.exec('UPDATE ledger SET amount_minor = 1'), /cannot be changed/);
  assert.throws(() => db.exec('DELETE FROM ledger'), /cannot be deleted/);
  assert.throws(() => db.exec('DELETE FROM audit_log'), /cannot be deleted/);
});

test('a source update adds history and leaves the global balance alone', () => {
  const w = world();
  const id = w.source('Wise');
  const before = w.snap().sources.find((s) => s.id === id)!.history.length;
  w.act(w.owner, 'source.balance', { sourceId: id, balance: '3500' });
  const after = w.snap();
  assert.equal(after.sources.find((s) => s.id === id)!.history.length, before + 1);
  assert.equal(after.summary.globalMinor, 5_000_000);
  assert.equal(after.summary.sourcesMinor, 4_970_000);
});

test('another currency is totalled apart, never converted', () => {
  const w = world();
  w.act(w.owner, 'source.create', {
    spaceId: w.home, name: 'Dollar account', type: 'bank', currency: 'USD', balance: '100', visibility: 'shared',
  });
  const { summary } = w.snap();
  assert.equal(summary.sourcesMinor, 4_920_000);
  assert.deepEqual(summary.otherCurrencies, [{ currency: 'USD', totalMinor: 10_000, count: 1 }]);
  assert.throws(() => w.act(w.owner, 'space.update', { spaceId: w.home, name: 'Home', currency: 'USD' }), code('conflict'));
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
