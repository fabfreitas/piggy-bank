import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { executeAdmin, overview, supportSnapshot } from '../server/admin.ts';
import { AppError } from '../server/errors.ts';
import { createApp } from '../server/http.ts';
import { HIDDEN_PIGGY, listSpaces } from '../server/snapshot.ts';
import { NOW, world } from './helpers.ts';

const code = (expected: string) => (error: unknown) => error instanceof AppError && error.code === expected;

function withPrivatePiggy() {
  const w = world();
  const id = w.act(w.member, 'piggy.create', {
    spaceId: w.home, ownership: 'personal', name: 'Pottery course', icon: 'gift', category: 'education',
    priority: 'low', initialAmount: '640',
  }).id as string;
  return { ...w, secret: id };
}

test('a personal piggy bank is invisible to everyone else, owner of the space included', () => {
  const w = withPrivatePiggy();
  const seen = w.snap(w.owner);
  assert.ok(!JSON.stringify(seen).includes('Pottery'));
  assert.equal(seen.summary.hiddenAllocatedMinor, 64_000);
  assert.equal(seen.summary.availableMinor, 1_536_000);
  assert.ok(w.snap(w.member).piggies.some((p) => p.id === w.secret));
  assert.throws(() => w.act(w.owner, 'piggy.withdraw', { piggyId: w.secret, amount: '1' }), code('not_found'));
});

test('a transfer out of a private piggy bank hides its name and note', () => {
  const w = withPrivatePiggy();
  w.act(w.member, 'piggy.transfer', { fromId: w.secret, toId: w.piggy('Carro novo'), amount: '40', note: 'Pottery leftover' });
  const entry = w.snap(w.owner).ledger[0]!;
  assert.equal(entry.piggyName, HIDDEN_PIGGY);
  assert.equal(entry.piggyId, null);
  assert.equal(entry.balanceMinor, null);
  assert.equal(entry.note, '');
});

test('a private source is only for the person who added it', () => {
  const w = world();
  const id = w.act(w.member, 'source.create', {
    spaceId: w.home, name: 'Member cash tin', type: 'cash', currency: 'EUR', balance: '75', visibility: 'personal',
  }).id as string;
  assert.ok(!JSON.stringify(w.snap(w.owner)).includes('cash tin'));
  assert.throws(() => w.act(w.owner, 'source.balance', { sourceId: id, balance: '0' }), code('not_found'));
});

test('a viewer reads and changes nothing', () => {
  const w = world();
  assert.equal(w.snap(w.viewer).piggies.length, 4);
  for (const [type, payload] of [
    ['piggy.allocate', { piggyId: w.piggy('Carro novo'), amount: '1' }],
    ['piggy.spend', { piggyId: w.piggy('Carro novo'), sourceId: 'updated', amount: '1', note: 'x' }],
    ['source.balance', { sourceId: w.source('Wise'), balance: '1' }],
    ['member.add', { spaceId: w.home, email: w.admin.email, role: 'owner' }],
  ] as const) {
    assert.throws(() => w.act(w.viewer, type, payload), code('forbidden'), type);
  }
});

test('a member cannot manage a shared piggy bank or other members', () => {
  const w = world();
  assert.throws(() => w.act(w.member, 'piggy.archive', { piggyId: w.piggy('Carro novo'), releaseFunds: true }), code('forbidden'));
  assert.throws(() => w.act(w.member, 'member.update', { spaceId: w.home, userId: w.viewer.id, role: 'owner' }), code('forbidden'));
  w.act(w.member, 'piggy.allocate', { piggyId: w.piggy('Carro novo'), amount: '1' });
});

test('an administrator sees no amounts and cannot open a space', () => {
  const w = world();
  assert.throws(() => w.snap(w.admin), code('not_found'));
  const data = JSON.stringify(overview(w.db, w.admin, NOW));
  assert.ok(!/Minor|Natal|Aposentadoria|€/.test(data));
  assert.throws(() => overview(w.db, w.owner, NOW), code('forbidden'));
  assert.throws(() => executeAdmin({ db: w.db, actor: w.admin, now: NOW }, 'piggy.access',
    { piggyId: w.piggy('Carro novo'), userId: w.admin.id, level: 'view' }), code('forbidden'));
});

test('administrator reading needs the owner to allow it, is read-only, logged and revocable', () => {
  const w = world();
  w.act(w.owner, 'support.grant', { spaceId: w.home, days: 1 });
  const [grant] = overview(w.db, w.admin, NOW).grants;
  const view = supportSnapshot(w.db, w.admin, grant!.id, NOW);
  assert.equal(view.me.readOnly, true);
  assert.ok(view.piggies.every((p) => p.myAccess === 'view'));
  assert.ok(overview(w.db, w.admin, NOW).audit.some((a) => a.action === 'support.viewed'));
  assert.throws(() => supportSnapshot(w.db, w.admin, grant!.id, new Date(NOW.getTime() + 2 * 86400_000)), code('not_found'));
  w.act(w.owner, 'support.revoke', { grantId: grant!.id });
  assert.throws(() => supportSnapshot(w.db, w.admin, grant!.id, NOW), code('not_found'));
});

test('a deactivated account loses access and the last administrator stays', () => {
  const w = world();
  const admin = { db: w.db, actor: w.admin, now: NOW };
  assert.throws(() => executeAdmin(admin, 'user.setActive', { userId: w.admin.id, active: false }), code('conflict'));
  executeAdmin(admin, 'user.setActive', { userId: w.viewer.id, active: false });
  assert.equal(w.snap().members.find((m) => m.userId === w.viewer.id)!.active, false);
});

test('a member holding personal money cannot be removed', () => {
  const w = withPrivatePiggy();
  assert.throws(() => w.act(w.owner, 'member.remove', { spaceId: w.home, userId: w.member.id }), code('conflict'));
  w.act(w.owner, 'member.remove', { spaceId: w.home, userId: w.viewer.id });
  assert.equal(listSpaces(w.db, w.viewer.id).length, 1);
});

test('the web server requires a session and refuses writes from another site', async (t) => {
  const w = world();
  const server = createApp(w.db);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const post = (path: string, data: unknown, headers: Record<string, string> = {}) =>
    fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(data) });

  assert.equal((await fetch(`${base}/api/spaces/${w.home}`)).status, 401);
  const newcomer = { name: 'X', email: `${randomUUID()}@demo.example`, password: randomUUID() };
  assert.equal((await post('/api/setup', newcomer)).status, 409);
  const credentials = { email: w.logins.emails.owner, password: w.logins.password };
  assert.equal((await post('/api/login', credentials, { Origin: 'https://other.example' })).status, 403);
  assert.equal((await post('/api/login', { ...credentials, password: randomUUID() })).status, 401);

  const login = await post('/api/login', credentials);
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie')!;
  assert.match(cookie, /HttpOnly; SameSite=Strict/);
  const session = { Cookie: cookie.split(';')[0]! };
  assert.equal((await fetch(`${base}/api/spaces/${w.home}`, { headers: session })).status, 200);
  assert.equal((await fetch(`${base}/api/admin`, { headers: session })).status, 403);
  assert.equal((await post('/api/commands', { type: 'toString', payload: {} }, session)).status, 400);

  await post('/api/logout', {}, session);
  assert.equal((await fetch(`${base}/api/spaces/${w.home}`, { headers: session })).status, 401);
});
