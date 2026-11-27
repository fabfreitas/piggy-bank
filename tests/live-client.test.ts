// The browser's side of the event stream, with the browser's parts played here.
import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { listenForChanges } from '../src/lib/live.ts';

class Stream extends EventTarget {
  static all: Stream[] = [];
  closed = false;
  url: string;
  constructor(url: string) {
    super();
    this.url = url;
    Stream.all.push(this);
  }
  close() {
    this.closed = true;
  }
  say(event: string) {
    this.dispatchEvent(new Event(event));
  }
}

/** Lets the pending promises settle. */
const settle = () => new Promise<void>((done) => setImmediate(done));

function browser(t: TestContext) {
  Stream.all = [];
  const document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  const window = new EventTarget();
  const globals = globalThis as unknown as Record<string, unknown>;
  const before = ['document', 'window', 'EventSource'].map((name) => [name, globals[name]] as const);
  Object.assign(globals, { document, window, EventSource: Stream });
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  let reads = 0;
  const stop = listenForChanges(async () => { reads += 1; });
  t.after(() => {
    stop();
    for (const [name, value] of before) globals[name] = value;
  });
  return {
    window,
    stop,
    reads: () => reads,
    current: () => Stream.all.at(-1)!,
    open: () => Stream.all.filter((s) => !s.closed).length,
    show(state: 'visible' | 'hidden') {
      document.visibilityState = state;
      document.dispatchEvent(new Event('visibilitychange'));
    },
  };
}

test('the data is read when the connection opens and on each change', async (t) => {
  const b = browser(t);
  assert.equal(b.current().url, '/api/events');
  assert.equal(b.reads(), 0);
  b.current().say('ready');
  await settle();
  b.current().say('change');
  await settle();
  b.current().say('ping');
  await settle();
  assert.equal(b.reads(), 2);
});

test('changes that arrive during a reading are covered by one more', async (t) => {
  const b = browser(t);
  for (let i = 0; i < 5; i += 1) b.current().say('change');
  await settle();
  assert.equal(b.reads(), 2);
});

test('a lost connection is tried again, waiting longer each time', async (t) => {
  const b = browser(t);
  for (const wait of [1000, 2000, 4000, 8000, 15_000, 15_000]) {
    const made = Stream.all.length;
    b.current().say('error');
    assert.equal(b.open(), 0);
    t.mock.timers.tick(wait - 1);
    assert.equal(Stream.all.length, made);
    t.mock.timers.tick(1);
    assert.equal(Stream.all.length, made + 1);
  }
  // Once open again, what happened meanwhile is read and the wait starts over.
  const reads = b.reads();
  b.current().say('ready');
  await settle();
  assert.equal(b.reads(), reads + 1);
  b.current().say('error');
  t.mock.timers.tick(1000);
  assert.equal(b.open(), 1);
});

test('only a tab that can be seen stays connected', async (t) => {
  const b = browser(t);
  b.show('hidden');
  assert.equal(b.open(), 0);
  b.window.dispatchEvent(new Event('online'));
  assert.equal(b.open(), 0);
  b.show('visible');
  assert.equal(b.open(), 1);
});

test('silence, as after the computer sleeps, opens a new connection', (t) => {
  const b = browser(t);
  const first = b.current();
  t.mock.timers.tick(45_000);
  first.say('ping');
  t.mock.timers.tick(45_000);
  assert.equal(Stream.all.length, 1);
  t.mock.timers.tick(10_000);
  assert.equal(first.closed, true);
  assert.equal(b.open(), 1);
});

test('coming back online connects at once, and stopping closes everything', (t) => {
  const b = browser(t);
  b.current().say('error');
  b.window.dispatchEvent(new Event('online'));
  assert.equal(b.open(), 1);
  b.stop();
  assert.equal(b.open(), 0);
  const made = Stream.all.length;
  t.mock.timers.tick(120_000);
  b.show('visible');
  assert.equal(Stream.all.length, made);
});
