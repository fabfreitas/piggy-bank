import assert from 'node:assert/strict';
import test from 'node:test';
import type { User } from '../shared/types.ts';
import { AppError } from '../server/errors.ts';
import { world } from './helpers.ts';

const refused = (code: string, text?: RegExp) => (error: unknown) =>
  error instanceof AppError && error.code === code && (!text || text.test(error.message));

function setup() {
  const w = world();
  const piggy = (name: string, who?: User) => w.snap(who).piggies.find((p) => p.name === name)!;
  const source = (name: string) => w.snap().sources.find((s) => s.name === name)!;
  const latest = () => w.snap().ledger[0]!;
  const add = (name: string, amount: string, extra: Record<string, unknown> = {}, who = w.owner) => {
    w.act(who, 'piggy.allocate', { piggyId: w.piggy(name), amount, ...extra });
    return latest().seq;
  };
  const spend = (name: string, amount: string, sourceId: string, extra: Record<string, unknown> = {}) => {
    w.act(w.owner, 'piggy.spend', { piggyId: w.piggy(name), amount, sourceId, note: 'Passagens', ...extra });
    return w.snap().ledger.find((e) => e.kind === 'piggy.spend' || e.kind === 'piggy.draw')!.seq;
  };
  const entry = (seq: number) => w.snap().ledger.find((e) => e.seq === seq);
  const edit = (seq: number, changes: Record<string, unknown>, who = w.owner) => {
    const e = entry(seq)!;
    const amount = (e.amountMinor! / 100).toFixed(2).replace('.', ',');
    w.act(who, 'entry.edit', { seq, amount, effectiveDate: e.effectiveDate, note: e.note, ...changes });
  };
  const remove = (seq: number, who = w.owner) => w.act(who, 'entry.delete', { seq });
  return { ...w, piggy: w.piggy, box: piggy, sourceBy: source, latest, add, spend, entry, edit, remove };
}

test('a wrong date is corrected and the history says what it was', () => {
  const w = setup();
  const seq = w.add('Carro novo', '500');
  const before = w.snap().summary;
  w.edit(seq, { effectiveDate: '2026-11-20' });
  assert.equal(w.entry(seq)!.effectiveDate, '2026-11-20');
  assert.deepEqual(w.snap().summary, before);
  const note = w.latest();
  assert.equal(note.kind, 'piggy.entry_edited');
  assert.ok(note.changes.includes('Data: de 26/11/2026 para 20/11/2026'), note.changes.join());
});

test('a corrected amount moves every balance that followed from it', () => {
  const w = setup();
  const first = w.add('Carro novo', '500');
  const second = w.add('Carro novo', '100');
  w.edit(first, { amount: '50', note: 'Era menos' });
  assert.equal(w.box('Carro novo').balanceMinor, 1_215_000);
  assert.equal(w.entry(first)!.balanceMinor, 1_205_000);
  assert.equal(w.entry(second)!.balanceMinor, 1_215_000);
  assert.equal(w.entry(first)!.note, 'Era menos');
  assert.equal(w.snap().summary.availableMinor, 1_585_000);
});

test('saving without a change writes nothing, and a future date is refused', () => {
  const w = setup();
  const seq = w.add('Carro novo', '500');
  w.edit(seq, {});
  assert.equal(w.latest().seq, seq);
  assert.throws(() => w.edit(seq, { effectiveDate: '2026-11-27' }), refused('invalid'));
  assert.throws(() => w.edit(seq, { effectiveDate: '' }), refused('invalid'));
});

test('a correction cannot set aside more than there is, and changes nothing when refused', () => {
  const w = setup();
  const seq = w.add('Carro novo', '500');
  const before = w.snap();
  assert.throws(() => w.edit(seq, { amount: '16000.01' }), refused('conflict', /a mais do que há nas fontes/));
  assert.deepEqual(w.snap(), before);
  w.edit(seq, { amount: '16000' });
  assert.equal(w.snap().summary.availableMinor, 0);
});

test('deleting an addition returns it to the available balance', () => {
  const w = setup();
  const seq = w.add('Carro novo', '500');
  w.remove(seq);
  assert.equal(w.entry(seq), undefined);
  assert.equal(w.box('Carro novo').balanceMinor, 1_200_000);
  assert.equal(w.snap().summary.availableMinor, 1_600_000);
  assert.equal(w.latest().kind, 'piggy.entry_deleted');
  assert.throws(() => w.remove(seq), refused('not_found'));
});

test('no piggy bank is left below zero on any day', () => {
  const w = setup();
  w.act(w.owner, 'piggy.create', {
    spaceId: w.home, ownership: 'shared', name: 'Natal', icon: 'gift', category: 'seasonal', priority: 'low', access: [],
  });
  const added = w.add('Natal', '300', { effectiveDate: '2026-11-10' });
  w.act(w.owner, 'piggy.withdraw', { piggyId: w.piggy('Natal'), amount: '300', effectiveDate: '2026-11-15' });
  const out = w.latest().seq;
  assert.throws(() => w.remove(added), refused('invalid', /negativo/));
  assert.throws(() => w.edit(added, { effectiveDate: '2026-11-20' }), refused('invalid', /negativo/));
  assert.throws(() => w.edit(out, { effectiveDate: '2026-11-01' }), refused('invalid', /negativo/));
  w.remove(out);
  w.remove(added);
  assert.equal(w.box('Natal').balanceMinor, 0);
});

test('a transfer is edited and deleted on both sides', () => {
  const w = setup();
  w.act(w.owner, 'piggy.transfer', { fromId: w.piggy('Carro novo'), toId: w.piggy('Reserva de emergência'), amount: '1000' });
  const seq = w.latest().seq;
  w.edit(seq, { amount: '400' });
  assert.equal(w.box('Carro novo').balanceMinor, 1_160_000);
  assert.equal(w.box('Reserva de emergência').balanceMinor, 1_040_000);
  assert.equal(w.entry(seq)!.counterBalanceMinor, 1_040_000);
  w.remove(seq);
  assert.equal(w.box('Carro novo').balanceMinor, 1_200_000);
  assert.equal(w.box('Reserva de emergência').balanceMinor, 1_000_000);
});

test('correcting a spend carries the source with it', () => {
  const w = setup();
  const wise = w.source('Wise');
  const seq = w.spend('Viagem em família', '1000', wise);
  w.edit(seq, { amount: '600' });
  assert.equal(w.sourceBy('Wise').balanceMinor, 320_000);
  assert.equal(w.box('Viagem em família').balanceMinor, 340_000);
  assert.equal(w.snap().summary.availableMinor, 1_600_000);
  assert.ok(w.snap().ledger.some((e) => e.kind === 'source.updated' && e.sourceId === wise && e.piggyId === null));
  w.remove(seq);
  assert.equal(w.sourceBy('Wise').balanceMinor, 380_000);
  assert.equal(w.box('Viagem em família').balanceMinor, 400_000);
  assert.equal(w.snap().summary.availableMinor, 1_600_000);
});

test('a balance typed after the spend stays, and later spends follow the corrected one', () => {
  const w = setup();
  const wise = w.source('Wise');
  const first = w.spend('Viagem em família', '1000', wise);
  w.spend('Viagem em família', '200', wise);
  w.edit(first, { amount: '900' });
  assert.equal(w.sourceBy('Wise').balanceMinor, 270_000);
  w.act(w.owner, 'source.balance', { sourceId: wise, balance: '5000' });
  const typed = w.latest().seq;
  w.edit(first, { amount: '100' });
  assert.equal(w.sourceBy('Wise').balanceMinor, 500_000);
  assert.equal(w.entry(typed)!.amountMinor, 500_000 - 350_000);
});

test('a spend cannot grow past what its source held', () => {
  const w = setup();
  const seq = w.spend('Carro novo', '1000', w.source('Wise'));
  assert.throws(() => w.edit(seq, { amount: '3800.01' }), refused('invalid', /Wise ficaria/));
});

test('deleting the spend that completed a goal takes the mark with it', () => {
  const w = setup();
  const seq = w.spend('Viagem em família', '4000', 'updated', { completeGoal: true });
  assert.equal(w.box('Viagem em família').goal.markedComplete, true);
  w.remove(seq);
  assert.equal(w.box('Viagem em família').goal.markedComplete, false);
});

test('a spend can change to one that has to be saved again', () => {
  const w = setup();
  const seq = w.spend('Viagem em família', '4000', 'updated', { completeGoal: true });
  w.edit(seq, { refill: true });
  assert.equal(w.entry(seq)!.kind, 'piggy.draw');
  assert.equal(w.box('Viagem em família').goal.markedComplete, false);
});

test('only whoever recorded an entry or manages the piggy bank may change it', () => {
  const w = setup();
  const owners = w.add('Carro novo', '10');
  const members = w.add('Carro novo', '20', {}, w.member);
  assert.throws(() => w.remove(owners, w.member), refused('forbidden'));
  assert.throws(() => w.remove(members, w.viewer), refused('forbidden'));
  assert.throws(() => w.remove(members, w.admin), refused('not_found'));
  w.edit(members, { amount: '25' }, w.member);
  w.remove(members, w.owner);
});

test('only money movements of an active piggy bank can be corrected', () => {
  const w = setup();
  const created = w.snap().ledger.find((e) => e.kind === 'piggy.created')!.seq;
  assert.throws(() => w.remove(created), refused('not_found'));
  const seq = w.add('Carro novo', '10');
  w.act(w.owner, 'piggy.archive', { piggyId: w.piggy('Carro novo'), releaseFunds: true });
  assert.throws(() => w.remove(seq), refused('conflict', /arquivado/));
});

test('a correction keeps a private side of a transfer to those who may see it', () => {
  const w = setup();
  w.act(w.owner, 'piggy.create', {
    spaceId: w.home, ownership: 'personal', name: 'Surpresa', icon: 'gift', category: 'other', priority: 'low',
    initialAmount: '100',
  });
  w.act(w.owner, 'piggy.transfer', { fromId: w.piggy('Surpresa'), toId: w.piggy('Carro novo'), amount: '80', note: 'segredo' });
  w.edit(w.latest().seq, { amount: '70' });
  const seen = w.snap(w.member).ledger[0]!;
  assert.equal(seen.kind, 'piggy.entry_edited');
  assert.deepEqual(seen.changes, []);
  assert.doesNotMatch(JSON.stringify(w.snap(w.member)), /Surpresa|segredo/);
});
