import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import test, { type TestContext } from 'node:test';
import { all, get, run } from '../server/db.ts';
import { createApp } from '../server/http.ts';
import type { DemoRole } from '../server/seed.ts';
import { world } from './helpers.ts';

/** Long enough that, unless a test shortens it, every message comes from a request. */
const NEVER = 600_000;
/** Messages of one check are written together, so little waiting is needed once one has arrived. */
const QUIET_MS = 150;

async function house(t: TestContext, heartbeatMs = NEVER) {
  const w = world();
  const server = createApp(w.db, { heartbeatMs });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const closers: (() => void)[] = [];
  t.after(() => {
    closers.forEach((close) => close());
    server.close();
  });

  const request = (path: string, cookie: string, body?: unknown) => fetch(base + path, {
    headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }),
  });

  async function signIn(who: DemoRole, password = w.logins.password): Promise<string> {
    const response = await request('/api/login', '', { email: w.logins.emails[who], password });
    assert.equal(response.status, 200);
    return response.headers.get('set-cookie')!.split(';')[0]!;
  }

  const cookies = {
    owner: await signIn('owner'), member: await signIn('member'),
    viewer: await signIn('viewer'), admin: await signIn('admin'),
  };

  async function act(cookie: string, type: string, payload: Record<string, unknown>, status = 200) {
    const path = ['user.', 'settings.'].some((p) => type.startsWith(p)) ? '/api/admin/commands' : '/api/commands';
    const response = await request(path, cookie, { type, payload });
    const data = await response.json() as Record<string, any>;
    assert.equal(response.status, status, `${type}: ${JSON.stringify(data)}`);
    return data;
  }

  /** An open event stream, read as a browser would. */
  async function listen(cookie: string) {
    const abort = new AbortController();
    closers.push(() => abort.abort());
    const response = await fetch(`${base}/api/events`, { headers: { Cookie: cookie }, signal: abort.signal });
    assert.equal(response.status, 200);
    const unread: string[] = [];
    let text = '';
    let rest = '';
    let wake = () => {};
    void (async () => {
      const decoder = new TextDecoder();
      try {
        for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
          const part = decoder.decode(chunk, { stream: true });
          text += part;
          const blocks = (rest + part).split('\n\n');
          rest = blocks.pop()!;
          unread.push(...blocks.map((b) => /^event: (.+)$/m.exec(b)![1]!).filter((e) => e !== 'ping'));
          if (unread.length) wake();
        }
      } catch {
        // The test closed the stream.
      }
      unread.push('closed');
      wake();
    })();

    /** The next message other than the beat, or null if none comes in time. */
    async function next(ms = 3000): Promise<string | null> {
      if (!unread.length) {
        await new Promise<void>((done) => {
          const timer = setTimeout(done, ms);
          wake = () => {
            clearTimeout(timer);
            done();
          };
        });
      }
      return unread.shift() ?? null;
    }
    assert.equal(await next(), 'ready');
    return { response, next, quiet: () => next(QUIET_MS), text: () => text };
  }

  return { ...w, server, base, cookies, request, signIn, act, listen };
}

test('the event stream needs a session and says nothing but that something happened', async (t) => {
  const h = await house(t);
  assert.equal((await fetch(`${h.base}/api/events`)).status, 401);
  assert.equal((await h.request('/api/events', 'piggy_session=invented')).status, 401);

  const member = await h.listen(h.cookies.member);
  assert.equal(member.response.headers.get('content-type'), 'text/event-stream');
  assert.match(member.response.headers.get('cache-control')!, /no-store/);

  await h.act(h.cookies.owner, 'source.balance', { sourceId: h.source('Wise'), balance: '5123,45', note: 'Prêmio' });
  assert.equal(await member.next(), 'change');
  assert.equal(member.text(), 'event: ready\ndata: {}\n\nevent: change\ndata: {}\n\n');
});

test('everyone who can see a change is told, in every tab', async (t) => {
  const h = await house(t);
  const people = await Promise.all(
    [h.cookies.owner, h.cookies.member, h.cookies.member, h.cookies.viewer, h.cookies.admin].map(h.listen));
  const car = h.piggy('Carro novo');
  for (const [type, payload] of [
    ['piggy.allocate', { piggyId: car, amount: '10' }],
    ['piggy.update', {
      piggyId: car, name: 'Carro usado', description: '', icon: 'car', category: 'transport', priority: 'medium', target: '9000',
    }],
    ['source.balance', { sourceId: h.source('Wise'), balance: '3100' }],
    ['space.update', { spaceId: h.home, name: 'Casa', currency: 'EUR' }],
  ] as const) {
    await h.act(h.cookies.owner, type, payload);
    for (const stream of people) assert.equal(await stream.next(), 'change', type);
  }
});

test('private activity is not announced to those who cannot see it', async (t) => {
  const h = await house(t);
  const owner = await h.listen(h.cookies.owner);
  const member = await h.listen(h.cookies.member);
  const viewer = await h.listen(h.cookies.viewer);
  const onlyMember = async (type: string) => {
    assert.equal(await member.next(), 'change', type);
    assert.equal(await owner.quiet(), null, type);
    assert.equal(await viewer.quiet(), null, type);
  };
  const piggy = { name: 'Curso de cerâmica', icon: 'gift', category: 'education', priority: 'low' };

  const { id } = await h.act(h.cookies.member, 'piggy.create', { spaceId: h.home, ownership: 'personal', ...piggy });
  await onlyMember('a private piggy bank created');
  await h.act(h.cookies.member, 'piggy.update', { piggyId: id, ...piggy, name: 'Curso de pintura' });
  await onlyMember('a private piggy bank renamed');
  await h.act(h.cookies.member, 'source.create', {
    spaceId: h.home, name: 'Lata', type: 'cash', currency: 'USD', balance: '75', visibility: 'personal',
  });
  await onlyMember('a private source in another currency added');

  // A private source in the space currency counts toward what everyone has available.
  await h.act(h.cookies.member, 'source.create', {
    spaceId: h.home, name: 'Envelope', type: 'cash', currency: 'EUR', balance: '75', visibility: 'personal',
  });
  for (const stream of [owner, member, viewer]) assert.equal(await stream.next(), 'change');

  // Money set aside in private does change what others have available.
  await h.act(h.cookies.member, 'piggy.allocate', { piggyId: id, amount: '40' });
  for (const stream of [owner, member, viewer]) assert.equal(await stream.next(), 'change');

  // Nothing in one person's own space reaches anyone else.
  const own = get(h.db, `SELECT id FROM spaces WHERE kind = 'personal' AND created_by = ?`, h.owner.id)!.id as string;
  await h.act(h.cookies.owner, 'source.create', { spaceId: own, name: 'Outra', type: 'cash', currency: 'EUR', balance: '70' });
  assert.equal(await owner.next(), 'change');
  assert.equal(await member.quiet(), null);
  assert.equal(await viewer.quiet(), null);
});

test('a refused request announces nothing', async (t) => {
  const h = await house(t);
  const owner = await h.listen(h.cookies.owner);
  await h.act(h.cookies.owner, 'piggy.allocate', { piggyId: h.piggy('Carro novo'), amount: '999999' }, 409);
  await h.act(h.cookies.viewer, 'source.balance', { sourceId: h.source('Wise'), balance: '1' }, 403);
  assert.equal(await owner.quiet(), null);
});

test('permissions that change are announced, and what was lost stays unannounced', async (t) => {
  const h = await house(t);
  const owner = await h.listen(h.cookies.owner);
  const viewer = await h.listen(h.cookies.viewer);

  await h.act(h.cookies.owner, 'member.update', {
    spaceId: h.home, userId: h.viewer.id, role: 'viewer', permissions: [],
  });
  assert.equal(await viewer.next(), 'change');
  assert.equal(await owner.next(), 'change');
  // Without seeing sources, a new name for one is nothing to them.
  await h.act(h.cookies.owner, 'source.update', { sourceId: h.source('Wise'), name: 'Wise', institution: 'Outra', type: 'bank' });
  assert.equal(await owner.next(), 'change');
  assert.equal(await viewer.quiet(), null);
  // Its balance moves what they have available.
  await h.act(h.cookies.owner, 'source.balance', { sourceId: h.source('Wise'), balance: '3900' });
  assert.equal(await owner.next(), 'change');
  assert.equal(await viewer.next(), 'change');

  await h.act(h.cookies.owner, 'member.remove', { spaceId: h.home, userId: h.viewer.id });
  assert.equal(await viewer.next(), 'change', 'to leave the space on screen');
  assert.equal(await owner.next(), 'change');
  await h.act(h.cookies.owner, 'source.balance', { sourceId: h.source('Wise'), balance: '5800' });
  assert.equal(await owner.next(), 'change');
  assert.equal(await viewer.quiet(), null);

  await h.act(h.cookies.owner, 'member.add', { spaceId: h.home, email: h.viewer.email, role: 'viewer' });
  assert.equal(await viewer.next(), 'change', 'to show the space again');
});

test('what an administrator changes reaches those it affects', async (t) => {
  const h = await house(t);
  const member = await h.listen(h.cookies.member);
  const admin = await h.listen(h.cookies.admin);
  const told = async (what: string) => {
    assert.equal(await member.next(), 'change', what);
    assert.equal(await admin.next(), 'change', what);
  };
  const command = async (type: string, payload: Record<string, unknown>) => {
    const response = await h.request('/api/admin/commands', h.cookies.admin, { type, payload });
    assert.equal(response.status, 200, type);
    await told(type);
  };
  await command('member.update', { spaceId: h.home, userId: h.member.id, role: 'member', permissions: ['viewSources'] });
  await command('piggy.access', { piggyId: h.piggy('Carro novo'), userId: h.member.id, level: 'none' });
  await command('user.update', { userId: h.owner.id, name: 'Outro Nome', email: h.owner.email, systemRole: 'user' });
  await command('settings.update', { allowSupportAccess: false, staleSourceDays: 1, sessionDays: 7 });
});

test('signing out ends the stream of that session only', async (t) => {
  const h = await house(t);
  const elsewhere = await h.signIn('member');
  const here = await h.listen(h.cookies.member);
  const there = await h.listen(elsewhere);

  await h.request('/api/logout', elsewhere, {});
  assert.equal(await there.next(), 'signed-out');
  assert.equal(await there.next(), 'closed');
  assert.equal(await here.quiet(), null);
  assert.equal((await h.request('/api/events', elsewhere)).status, 401);
});

test('a new password ends the streams of the other sessions', async (t) => {
  const h = await house(t);
  const elsewhere = await h.signIn('member');
  const here = await h.listen(h.cookies.member);
  const there = await h.listen(elsewhere);

  await h.act(h.cookies.member, 'profile.password', { currentPassword: h.logins.password, newPassword: randomUUID() });
  assert.equal(await there.next(), 'signed-out');
  assert.equal(await there.next(), 'closed');
  assert.equal(await here.quiet(), null);
});

test('a deactivated account is cut off', async (t) => {
  const h = await house(t);
  const member = await h.listen(h.cookies.member);
  const owner = await h.listen(h.cookies.owner);

  await h.act(h.cookies.admin, 'user.setActive', { userId: h.member.id, active: false });
  assert.equal(await member.next(), 'signed-out');
  assert.equal(await member.next(), 'closed');
  assert.equal(await owner.next(), 'change');
});

test('the beat ends an expired session and notices what no request wrote', async (t) => {
  const h = await house(t, 40);
  const owner = await h.listen(h.cookies.owner);
  const member = await h.listen(h.cookies.member);
  assert.equal(await owner.quiet(), null, 'beats alone announce no change');
  assert.match(owner.text(), /event: ping\n/);

  run(h.db, 'UPDATE spaces SET name = ? WHERE id = ?', 'Renomeado por fora', h.home);
  assert.equal(await owner.next(), 'change');
  assert.equal(await member.next(), 'change');

  run(h.db, 'UPDATE sessions SET expires_at = 0 WHERE user_id = ?', h.member.id);
  assert.equal(await member.next(), 'signed-out');
  assert.equal(await member.next(), 'closed');
});

/** The owner opens the home space to administrators; returns helpers to look at it. */
async function support(t: TestContext, heartbeatMs?: number) {
  const h = await house(t, heartbeatMs);
  await h.act(h.cookies.owner, 'support.grant', { spaceId: h.home, days: 1 });
  const overview = await (await h.request('/api/admin', h.cookies.admin)).json() as { grants: { id: string }[] };
  const grant = overview.grants[0]!.id;
  const logged = (action: string) => all(h.db, 'SELECT 1 FROM audit_log WHERE action = ?', action).length;
  return {
    ...h,
    grant,
    visits: () => logged('support.viewed'),
    refusals: () => logged('access.denied'),
    open: (cookie = h.cookies.admin) => h.request(`/api/support/${grant}`, cookie),
    refresh: (cookie = h.cookies.admin) => h.request(`/api/support/${grant}/refresh`, cookie),
  };
}

test('a support screen is logged once for each opening, however often it refreshes', async (t) => {
  const s = await support(t);
  assert.equal((await s.open()).status, 200);
  assert.equal(s.visits(), 1);
  await s.act(s.cookies.owner, 'source.balance', { sourceId: s.source('Wise'), balance: '6800' });
  for (let i = 0; i < 3; i += 1) {
    const response = await s.refresh();
    assert.equal(response.status, 200);
    const seen = await response.json() as { me: { readOnly: boolean }; summary: { sourcesMinor: number } };
    assert.equal(seen.me.readOnly, true);
    assert.equal(seen.summary.sourcesMinor, 5_300_000);
  }
  assert.equal(s.visits(), 1);
  assert.equal((await s.open()).status, 200);
  assert.equal(s.visits(), 2);
});

test('a refresh from a login that never opened the screen is logged as a visit', async (t) => {
  const s = await support(t);
  await s.open();
  const elsewhere = await s.signIn('admin');
  await s.refresh(elsewhere);
  assert.equal(s.visits(), 2);
  await s.refresh(elsewhere);
  await s.refresh();
  assert.equal(s.visits(), 2);
});

test('a refresh gives nothing to those who may not look, or once the permission ends', async (t) => {
  const s = await support(t);
  await s.open();
  assert.equal((await s.refresh(s.cookies.member)).status, 403);
  const refusals = s.refusals();

  const settings = { staleSourceDays: 30, sessionDays: 7 };
  await s.act(s.cookies.admin, 'settings.update', { ...settings, allowSupportAccess: false });
  assert.equal((await s.refresh()).status, 404);
  assert.equal(s.refusals(), refusals, 'an open screen asking again is no new attempt');
  assert.equal((await s.open()).status, 403);
  assert.equal(s.refusals(), refusals + 1);

  await s.act(s.cookies.admin, 'settings.update', { ...settings, allowSupportAccess: true });
  await s.act(s.cookies.owner, 'support.revoke', { grantId: s.grant });
  assert.equal((await s.refresh()).status, 404);
  assert.equal(s.visits(), 1);
});

test('an administrator is told when a space open for support changes, and that is no visit', async (t) => {
  const s = await support(t, 40);
  const admin = await s.listen(s.cookies.admin);
  assert.equal(await admin.quiet(), null);

  // Marking notices as seen changes the owner's view and nothing else an administrator has.
  await s.act(s.cookies.owner, 'notices.seen', { spaceId: s.home });
  assert.equal(await admin.next(), 'change');
  assert.equal(s.visits(), 0);

  await s.act(s.cookies.owner, 'support.revoke', { grantId: s.grant });
  assert.equal(await admin.next(), 'change');
  await s.act(s.cookies.member, 'notices.seen', { spaceId: s.home });
  assert.equal(await admin.quiet(), null);
});

test('open streams do not keep the server from closing', { timeout: 5000 }, async (t) => {
  const h = await house(t);
  const owner = await h.listen(h.cookies.owner);
  await new Promise<void>((done, failed) => h.server.close((error) => (error ? failed(error) : done())));
  assert.equal(await owner.next(), 'closed');
});
