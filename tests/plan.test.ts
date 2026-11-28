import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, existsSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { all, get, openDatabase } from '../server/db.ts';
import { AppError } from '../server/errors.ts';
import { createApp } from '../server/http.ts';
import { seed } from '../server/seed.ts';
import { nextCycle } from '../shared/duplicate.ts';
import { formatMoney, percentText, toInputString } from '../shared/money.ts';
import { planState, suggestDistribution } from '../shared/plan.ts';
import { NOW, world } from './helpers.ts';

const code = (expected: string) => (error: unknown) => error instanceof AppError && error.code === expected;
const find = (w: ReturnType<typeof world>, name: string) => w.snap().piggies.find((p) => p.name === name)!;

test('what a month still asks for', () => {
  const base = { monthlyMinor: 50_000, addedMinor: 0, remainingMinor: null, open: true };
  assert.equal(planState(base).dueMinor, 50_000);
  assert.equal(planState({ ...base, addedMinor: 20_000 }).dueMinor, 30_000);
  assert.equal(planState({ ...base, addedMinor: 60_000 }).dueMinor, 0);
  // Taking money back does not raise the month above the plan.
  assert.equal(planState({ ...base, addedMinor: -10_000 }).dueMinor, 50_000);
  // Never more than the target still lacks.
  assert.equal(planState({ ...base, remainingMinor: 1_000 }).dueMinor, 1_000);
  assert.equal(planState({ ...base, open: false }).dueMinor, 0);
  assert.equal(planState({ ...base, monthlyMinor: null }).dueMinor, 0);
});

test('the suggestion fills higher priorities first, then nearer dates', () => {
  const want = (id: string, priority: 'high' | 'medium' | 'low', targetDate: string | null) =>
    ({ id, name: id, priority, targetDate, dueMinor: 100 });
  const list = [want('low', 'low', '2027-01-01'), want('late', 'medium', null), want('soon', 'medium', '2027-01-01'), want('high', 'high', null)];
  assert.deepEqual(suggestDistribution(list, 250).map((s) => [s.id, s.amountMinor]),
    [['high', 100], ['soon', 100], ['late', 50], ['low', 0]]);
  assert.ok(suggestDistribution(list, -500).every((s) => s.amountMinor === 0));
});

test('the demo month shows what is missing and reminds people who can add', () => {
  const w = world();
  assert.equal(find(w, 'Carro novo').plan.dueMinor, 10_000);
  assert.equal(find(w, 'Reserva de emergência').plan.dueMinor, 20_000);
  assert.equal(find(w, 'Reforma da casa').plan.dueMinor, 0);
  const reminder = w.snap().notices.find((n) => n.href === '/plan')!;
  assert.match(reminder.title, /Plano de novembro: faltam/);
  assert.ok(reminder.title.includes(formatMoney(30_000, 'EUR')));
  assert.ok(!w.snap(w.viewer).notices.some((n) => n.href === '/plan'));
});

test('a confirmed distribution is applied as a whole', () => {
  const w = world();
  const car = w.piggy('Carro novo');
  const fund = w.piggy('Reserva de emergência');
  w.act(w.owner, 'plan.apply', { spaceId: w.home, items: [{ piggyId: fund, amount: '200' }, { piggyId: car, amount: '100,00' }] });
  assert.equal(w.snap().summary.availableMinor, 1_570_000);
  assert.ok(!w.snap().notices.some((n) => n.href === '/plan'));
  assert.deepEqual(w.snap().ledger.slice(0, 2).map((e) => e.note), ['Plano mensal', 'Plano mensal']);
});

test('a distribution that breaks a rule moves nothing', () => {
  const w = world();
  const car = w.piggy('Carro novo');
  const fund = w.piggy('Reserva de emergência');
  const seq = w.snap().latestSeq;
  const apply = (who: typeof w.owner, items: unknown) => () => w.act(who, 'plan.apply', { spaceId: w.home, items });
  assert.throws(apply(w.owner, [{ piggyId: car, amount: '10000' }, { piggyId: fund, amount: '6000,01' }]), code('insufficient_available'));
  assert.throws(apply(w.owner, [{ piggyId: car, amount: '1' }, { piggyId: car, amount: '1' }]), code('invalid'));
  assert.throws(apply(w.owner, [{ piggyId: car, amount: '1' }, { piggyId: fund, amount: '0' }]), code('invalid'));
  assert.throws(apply(w.owner, []), code('invalid'));
  assert.throws(apply(w.viewer, [{ piggyId: car, amount: '1' }]), code('forbidden'));
  assert.equal(w.snap().latestSeq, seq);
});

test('the monthly amount can be set, kept and removed', () => {
  const w = world();
  const id = w.piggy('Carro novo');
  const car = find(w, 'Carro novo');
  const fields = {
    piggyId: id, name: car.name, description: car.description, icon: car.icon, category: car.category,
    priority: car.priority, target: '22000', targetDate: car.targetDate,
  };
  w.act(w.owner, 'piggy.update', fields);
  assert.equal(find(w, 'Carro novo').plan.monthlyMinor, 60_000);
  w.act(w.owner, 'piggy.update', { ...fields, monthlyPlan: '750,50' });
  assert.equal(find(w, 'Carro novo').plan.monthlyMinor, 75_050);
  assert.match(w.snap().ledger[0]!.changes.join(), /Contribuição mensal: de .*600,00 para .*750,50/);
  w.act(w.owner, 'piggy.update', { ...fields, monthlyPlan: '' });
  assert.equal(find(w, 'Carro novo').plan.monthlyMinor, null);
});

test('a duplicate moves to the next cycle', () => {
  assert.deepEqual(nextCycle({ name: 'Natal 2026', targetDate: '2026-12-15' }, '2026-11-26'),
    { name: 'Natal 2027', targetDate: '2027-12-15' });
  assert.deepEqual(nextCycle({ name: 'IPVA', targetDate: '2024-01-31' }, '2026-11-26'), { name: 'IPVA 2027', targetDate: '2027-01-31' });
  assert.equal(nextCycle({ name: 'Seguro', targetDate: '2028-02-29' }, '2026-11-26').targetDate, '2029-02-28');
  assert.deepEqual(nextCycle({ name: 'Presentes', targetDate: null }, '2026-11-26'), { name: 'Presentes (cópia)', targetDate: null });
  assert.ok(nextCycle({ name: 'x'.repeat(60), targetDate: null }, '2026-11-26').name.length <= 60);
});

test('numbers are written the Brazilian way', () => {
  assert.equal(formatMoney(5_000_050, 'EUR').replace(/\s/g, ' '), '€ 50.000,50');
  assert.equal(toInputString(123_450, 'EUR'), '1234,50');
  assert.equal(percentText(1, 3), '33,3%');
});

test('signing in with empty fields names the missing one, every time', async (t) => {
  const server = createApp(world().db);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => server.close());
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/login`;
  const post = async (body: unknown) => {
    const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return [response.status, (await response.json() as { error: { field?: string } }).error.field];
  };
  for (let i = 0; i < 10; i += 1) assert.deepEqual(await post({ email: '', password: '' }), [400, 'email']);
  assert.deepEqual(await post({ email: `${randomUUID()}@demo.example`, password: '' }), [400, 'password']);
});

test('a database from the earlier version is copied aside and brought up to date', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'piggy-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const path = join(folder, 'old.db');
  const first = openDatabase(path);
  seed(first, NOW);
  // Put it back the way the earlier version left it.
  first.exec(`ALTER TABLE piggies DROP COLUMN monthly_plan_minor;
    ALTER TABLE piggies DROP COLUMN objective;
    UPDATE users SET locale = 'en-IE';
    UPDATE spaces SET name = 'Personal' WHERE kind = 'personal';
    CREATE TRIGGER ledger_no_update BEFORE UPDATE ON ledger BEGIN SELECT RAISE(ABORT, 'no'); END;
    CREATE TRIGGER ledger_no_delete BEFORE DELETE ON ledger BEGIN SELECT RAISE(ABORT, 'no'); END;
    PRAGMA user_version = 0;`);
  first.close();

  const db = openDatabase(path);
  assert.equal(get(db, 'PRAGMA user_version')!.user_version, 3);
  assert.equal(get(db, `SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'ledger'`)!.n, 0);
  assert.deepEqual(all(db, 'SELECT DISTINCT locale FROM users').map((r) => r.locale), ['pt-BR']);
  assert.deepEqual(all(db, `SELECT DISTINCT name FROM spaces WHERE kind = 'personal'`).map((r) => r.name), ['Pessoal']);
  assert.equal(get(db, 'SELECT COUNT(*) AS n FROM piggies WHERE monthly_plan_minor IS NULL')!.n, 6);
  assert.deepEqual(all(db, 'SELECT DISTINCT objective FROM piggies').map((r) => r.objective), ['savings']);
  db.close();

  const backup = `${path}.antes-da-versao-3.bak`;
  assert.ok(existsSync(backup));
  const copy = new DatabaseSync(backup, { readOnly: true });
  assert.equal(copy.prepare('SELECT DISTINCT locale FROM users').get()!.locale, 'en-IE');
  copy.close();
});
