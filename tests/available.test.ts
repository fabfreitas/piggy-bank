// Available = what the sources hold less what the piggy banks hold: who learns
// what from that total, and what happens to a database from before the rule.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { supportSnapshot } from '../server/admin.ts';
import { all, get, openDatabase, run } from '../server/db.ts';
import { AppError } from '../server/errors.ts';
import { append } from '../server/ledger.ts';
import { seed } from '../server/seed.ts';
import { execute } from '../server/commands.ts';
import { toUser } from '../server/auth.ts';
import { buildSnapshot, listSpaces } from '../server/snapshot.ts';
import { SOURCE_ALREADY_UPDATED } from '../shared/types.ts';
import { NOW, world } from './helpers.ts';

const code = (expected: string) => (error: unknown) => error instanceof AppError && error.code === expected;

function withPrivateSource() {
  const w = world();
  const id = w.act(w.member, 'source.create', {
    spaceId: w.home, name: 'Cofre escondido', institution: 'Banco secreto', notes: 'Atrás do quadro', type: 'cash',
    currency: 'EUR', balance: '750', visibility: 'personal',
  }).id as string;
  w.act(w.member, 'source.balance', { sourceId: id, balance: '800', note: 'Presente de aniversário' });
  return { ...w, secret: id };
}

test('a private source counts for everyone, and others get only the amount', () => {
  const w = withPrivateSource();
  for (const who of [w.owner, w.member, w.viewer]) {
    const { summary } = w.snap(who);
    assert.deepEqual([summary.sourcesMinor, summary.availableMinor], [5_080_000, 1_680_000]);
    assert.equal(summary.hiddenSourcesMinor, who === w.member ? 0 : 80_000);
  }
  for (const who of [w.owner, w.viewer]) {
    const seen = w.snap(who);
    assert.doesNotMatch(JSON.stringify(seen), /Cofre escondido|Banco secreto|quadro|aniversário/);
    assert.ok(!JSON.stringify(seen).includes(w.secret));
    assert.equal(seen.sources.length, 7);
    assert.equal(seen.trend.at(-1)!.sourcesMinor, 5_080_000);
  }
});

test('money in a source someone cannot see may be set aside by them', () => {
  const w = withPrivateSource();
  const car = w.piggy('Carro novo');
  assert.throws(() => w.act(w.owner, 'piggy.allocate', { piggyId: car, amount: '16800,01' }), code('insufficient_available'));
  w.act(w.owner, 'piggy.allocate', { piggyId: car, amount: '16800' });
  assert.equal(w.snap(w.member).summary.availableMinor, 0);
  // The owner of the space still cannot change it, nor learn that it exists.
  for (const [type, payload] of [
    ['source.balance', { sourceId: w.secret, balance: '0' }],
    ['source.archive', { sourceId: w.secret }],
    ['piggy.spend', { piggyId: car, sourceId: w.secret, amount: '1', note: 'x' }],
  ] as const) {
    assert.throws(() => w.act(w.owner, type, payload), code('not_found'), type);
  }
});

test('someone who may not see sources still gets the right available balance', () => {
  const w = world();
  w.act(w.owner, 'member.update', { spaceId: w.home, userId: w.viewer.id, role: 'viewer', permissions: [] });
  const seen = w.snap(w.viewer);
  assert.deepEqual(seen.sources, []);
  assert.deepEqual(
    [seen.summary.sourcesMinor, seen.summary.hiddenSourcesMinor, seen.summary.availableMinor, seen.summary.hasSources],
    [5_000_000, 5_000_000, 1_600_000, true]);
  assert.deepEqual(seen.trend, w.snap(w.owner).trend);
  assert.ok(seen.ledger.every((e) => e.sourceId === null));
  assert.doesNotMatch(JSON.stringify(seen), /Millennium|ActivoBank|Wise/);

  // A member without that permission still sees the three they added, and may set aside what the others hold.
  w.act(w.owner, 'member.update', { spaceId: w.home, userId: w.member.id, role: 'member', permissions: ['createPersonal'] });
  const { sources, summary } = w.snap(w.member);
  assert.equal(sources.length, 3);
  assert.deepEqual([summary.sourcesMinor, summary.hiddenSourcesMinor], [5_000_000, 1_880_000]);
  w.act(w.member, 'piggy.allocate', { piggyId: w.piggy('Carro novo'), amount: '16000' });
});

test('a private source in another currency tells others nothing', () => {
  const w = world();
  const before = w.snap(w.owner).summary;
  w.act(w.member, 'source.create', {
    spaceId: w.home, name: 'Dollar tin', type: 'cash', currency: 'USD', balance: '75', visibility: 'personal',
  });
  assert.deepEqual(w.snap(w.owner).summary, before);
});

test('spending from a private source shows others only that the totals moved', () => {
  const w = withPrivateSource();
  const { id } = w.act(w.member, 'piggy.create', {
    spaceId: w.home, ownership: 'personal', name: 'Aliança', icon: 'gift', category: 'other', priority: 'low',
    initialAmount: '500',
  }) as { id: string };
  const before = w.snap(w.owner);
  w.act(w.member, 'piggy.spend', { piggyId: id, sourceId: w.secret, amount: '500', note: 'Joalharia' });
  const after = w.snap(w.owner);
  assert.doesNotMatch(JSON.stringify(after), /Aliança|Joalharia|Cofre escondido/);
  assert.deepEqual(after.ledger, before.ledger);
  assert.equal(after.summary.availableMinor, before.summary.availableMinor);
  assert.equal(after.summary.sourcesMinor, before.summary.sourcesMinor - 50_000);
});

test('a space opened for support shows the totals the owner sees', () => {
  const w = withPrivateSource();
  w.act(w.owner, 'support.grant', { spaceId: w.home, days: 1 });
  const grant = get(w.db, 'SELECT id FROM support_grants')!.id as string;
  const seen = supportSnapshot(w.db, w.admin, grant, NOW);
  assert.deepEqual(seen.summary, w.snap(w.owner).summary);
  assert.doesNotMatch(JSON.stringify(seen), /Cofre escondido/);
});

test('a database with a typed global balance opens without losing an entry', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'piggy-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const path = join(folder, 'piggy.db');
  const old = openDatabase(path);
  const logins = seed(old, NOW);
  const person = (db: typeof old, role: 'owner' | 'member') =>
    toUser(get(db, 'SELECT * FROM users WHERE email = ?', logins.emails[role])!);
  const owner = person(old, 'owner');
  const home = listSpaces(old, owner.id).find((s) => s.kind === 'household')!.id;

  // As the earlier version left it: typed global balances, the entry a spend wrote, and the permission for both.
  const typed = (spaceId: string, balanceMinor: number, amountMinor: number, effectiveDate: string, changes: string[] = []) =>
    append(old, {
      spaceId, kind: 'global.set', currency: 'EUR', actorId: owner.id, now: NOW, balanceMinor, amountMinor, effectiveDate, changes,
    });
  typed(home, 5_300_000, 5_300_000, '2026-06-01');
  typed(home, 5_250_000, -50_000, '2026-11-20', ['Reduzido por um gasto de cofrinho']);
  const permissions = ['viewSources', 'manageSources', 'createPersonal', 'createShared', 'updateGlobal'];
  run(old, `UPDATE memberships SET permissions = ? WHERE space_id = ? AND role = 'member'`, JSON.stringify(permissions), home);

  // A space that never had a source: money was set aside against the typed balance alone.
  const act = (type: string, payload: Record<string, unknown>) => execute({ db: old, actor: owner, now: NOW }, type, payload);
  const bare = act('space.create', { name: 'Sem fontes', currency: 'EUR' }).id as string;
  const sofa = act('piggy.create', {
    spaceId: bare, ownership: 'shared', name: 'Sofá', icon: 'armchair', category: 'home', priority: 'low',
  }).id as string;
  typed(bare, 100_000, 100_000, '2026-11-01');
  append(old, {
    spaceId: bare, kind: 'piggy.allocate', piggyId: sofa, currency: 'EUR', actorId: owner.id, now: NOW,
    amountMinor: 30_000, balanceMinor: 30_000,
  });
  const entries = all(old, 'SELECT * FROM ledger ORDER BY seq');
  old.close();

  const db = openDatabase(path);
  t.after(() => db.close());
  assert.deepEqual(all(db, 'SELECT * FROM ledger ORDER BY seq'), entries);
  const look = (spaceId: string) => buildSnapshot(db, owner.id, spaceId, NOW);

  const seen = look(home);
  assert.deepEqual([seen.summary.sourcesMinor, seen.summary.availableMinor], [5_000_000, 1_600_000]);
  assert.deepEqual(seen.summary.previousGlobal, { balanceMinor: 5_250_000, date: '2026-11-20' });
  assert.equal(seen.ledger.filter((e) => e.kind === 'global.set').length, 2);
  assert.ok(seen.members.every((m) => !(m.permissions as string[]).includes('updateGlobal')));

  const empty = look(bare);
  assert.deepEqual([empty.summary.availableMinor, empty.summary.hasSources, empty.space.currencyLocked], [-30_000, false, true]);
  assert.equal(empty.piggies[0]!.balanceMinor, 30_000);
  assert.equal(empty.notices[0]!.id, 'over');

  // Work goes on: saving a member as before records no change, and adding the source settles the gap.
  const go = (type: string, payload: Record<string, unknown>) => execute({ db, actor: owner, now: NOW }, type, payload);
  const length = () => get(db, 'SELECT COUNT(*) AS n FROM ledger')!.n as number;
  go('member.update', { spaceId: home, userId: person(db, 'member').id, role: 'member', permissions });
  assert.equal(length(), entries.length);
  go('source.create', { spaceId: bare, name: 'Conta', type: 'bank', currency: 'EUR', balance: '1000', visibility: 'shared' });
  assert.equal(look(bare).summary.availableMinor, 70_000);
  go('piggy.spend', { piggyId: sofa, sourceId: SOURCE_ALREADY_UPDATED, amount: '100', note: 'Sinal' });
  assert.deepEqual(all(db, 'SELECT * FROM ledger ORDER BY seq').slice(0, entries.length), entries);
});
