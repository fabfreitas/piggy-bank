import assert from 'node:assert/strict';
import test from 'node:test';
import type { User } from '../shared/types.ts';
import { AppError } from '../server/errors.ts';
import { world } from './helpers.ts';

const refused = (field: string, text?: RegExp) => (error: unknown) =>
  error instanceof AppError && error.code === 'invalid' && error.field === field && (!text || text.test(error.message));

const FIELDS = { name: 'Bicicleta', icon: 'bike', category: 'transport', priority: 'low' };

/** A shared piggy bank created by the member, with the space owner and the viewer on its list. */
function shared() {
  const w = world();
  const { id } = w.act(w.member, 'piggy.create', {
    spaceId: w.home, ownership: 'shared', ...FIELDS,
    access: [{ userId: w.owner.id, level: 'manage' }, { userId: w.viewer.id, level: 'view' }],
  }) as { id: string };
  const turn = (who: User, ownership: string, extra: Record<string, unknown> = { acknowledgePrivate: true }) =>
    w.act(who, 'piggy.update', { piggyId: id, ...FIELDS, ownership, ...extra });
  const seen = (who: User) => w.snap(who).piggies.find((p) => p.id === id);
  const listed = () => w.db.prepare('SELECT COUNT(*) AS n FROM piggy_access WHERE piggy_id = ?').get(id)!.n;
  return { w, id, turn, seen, listed };
}

test('its creator makes a shared piggy bank personal again, and the others no longer see it', () => {
  const { w, id, turn, seen, listed } = shared();
  w.act(w.member, 'piggy.allocate', { piggyId: id, amount: '120', note: 'Primeira parte' });
  const hiddenBefore = w.snap(w.owner).summary.hiddenAllocatedMinor;
  turn(w.member, 'personal');

  assert.equal(seen(w.member)!.ownership, 'personal');
  assert.equal(listed(), 0);
  for (const other of [w.owner, w.viewer]) {
    assert.equal(seen(other), undefined);
    const snap = w.snap(other);
    assert.ok(!JSON.stringify(snap.ledger).includes(id));
    assert.ok(!JSON.stringify(snap).includes('Bicicleta'));
    assert.ok(!JSON.stringify(snap).includes('Primeira parte'));
  }
  assert.equal(w.snap(w.owner).summary.hiddenAllocatedMinor, hiddenBefore + 12_000);
  const change = w.snap(w.member).ledger[0]!;
  assert.ok(change.changes.includes('Tipo: de compartilhado para pessoal'));
  assert.equal(change.changes.filter((c) => c.endsWith('acesso removido')).length, 2);
});

test('going back has to be confirmed', () => {
  const { w, turn, seen } = shared();
  const seq = w.snap(w.member).latestSeq;
  assert.throws(() => turn(w.member, 'personal', {}), refused('acknowledgePrivate'));
  assert.equal(seen(w.owner)!.ownership, 'shared');
  assert.equal(w.snap(w.member).latestSeq, seq);
});

test('only its creator may make it personal, even among those who manage it', () => {
  const { w, turn, seen } = shared();
  assert.throws(() => turn(w.owner, 'personal'), refused('ownership', /Só quem criou/));
  assert.equal(seen(w.member)!.ownership, 'shared');
});

test('it stays shared once someone else has moved money in it, even if they took it back', () => {
  const { w, id, turn, seen } = shared();
  w.act(w.owner, 'piggy.allocate', { piggyId: id, amount: '50' });
  w.act(w.owner, 'piggy.withdraw', { piggyId: id, amount: '50' });
  assert.throws(() => turn(w.member, 'personal'), refused('ownership', /Outra pessoa/));
  assert.equal(seen(w.owner)!.ownership, 'shared');
});

test('money another person transferred into it keeps it shared too', () => {
  const { w, id, turn } = shared();
  w.act(w.owner, 'piggy.transfer', { fromId: w.piggy('Carro novo'), toId: id, amount: '10' });
  assert.throws(() => turn(w.member, 'personal'), refused('ownership', /Outra pessoa/));
});

test('editing by someone else, without moving money, does not keep it shared', () => {
  const { w, turn, seen } = shared();
  turn(w.owner, 'shared', { description: 'Para o verão' });
  turn(w.member, 'personal');
  assert.equal(seen(w.owner), undefined);
});

test('a creator who may no longer have personal piggy banks cannot take it back', () => {
  const { w, turn } = shared();
  w.act(w.owner, 'member.update', { spaceId: w.home, userId: w.member.id, role: 'member', permissions: ['createShared'] });
  assert.throws(() => turn(w.member, 'personal'), refused('ownership', /não pode ter/));
});

test('a transfer made before going back keeps only the side the others can see', () => {
  const { w, id, turn } = shared();
  w.act(w.member, 'piggy.allocate', { piggyId: id, amount: '100' });
  const car = w.piggy('Carro novo');
  const list = w.db.prepare('INSERT OR REPLACE INTO piggy_access (piggy_id, user_id, level) VALUES (?, ?, ?)');
  list.run(car, w.member.id, 'contribute');
  w.act(w.member, 'piggy.transfer', { fromId: id, toId: car, amount: '30', note: 'Sobrou' });
  turn(w.member, 'personal');

  const entry = w.snap(w.owner).ledger.find((e) => e.kind === 'piggy.transfer' && e.actorId === w.member.id)!;
  assert.equal(entry.piggyId, null);
  assert.equal(entry.piggyName, 'Um cofrinho privado');
  assert.equal(entry.counterPiggyId, car);
  assert.equal(entry.balanceMinor, null);
  assert.equal(entry.note, '');
});

test('it can be shared again afterwards', () => {
  const { w, turn, seen } = shared();
  turn(w.member, 'personal');
  turn(w.member, 'shared', {});
  assert.equal(seen(w.member)!.ownership, 'shared');
  // The space owner sees every shared piggy bank; the old list does not come back by itself.
  assert.equal(seen(w.viewer), undefined);
});
