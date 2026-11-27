// Tells open browsers that what they may see has changed, over Server-Sent
// Events. The message carries nothing else: each browser then asks for its data
// through the usual routes, with the usual permission checks.
import { createHash } from 'node:crypto';
import type { ServerResponse } from 'node:http';
import type { User } from '../shared/types.ts';
import { userForToken } from './auth.ts';
import { get, type DB } from './db.ts';

/** How often every connection is shown to be alive, and checked again. */
export const BEAT_MS = 20_000;

interface Client {
  res: ServerResponse;
  token: string;
  /** Stands for what this person could see when last checked. */
  seen: string;
}

/**
 * `view` returns everything a person can see. Someone is told of a change only
 * when that differs, so activity that is private to others is not even hinted at.
 */
export function createLive(db: DB, view: (user: User, now: Date) => unknown, beatMs = BEAT_MS) {
  const clients = new Set<Client>();
  const writeCount = () => get(db, 'SELECT total_changes() AS n')!.n as number;
  let writes = writeCount();
  let beat: NodeJS.Timeout | undefined;
  let pending: NodeJS.Immediate | undefined;

  const digest = (user: User, now: Date) =>
    createHash('sha256').update(JSON.stringify(view(user, now))).digest('base64');

  const send = (client: Client, event: 'ready' | 'change' | 'ping' | 'signed-out') =>
    client.res.write(`event: ${event}\ndata: {}\n\n`);

  function drop(client: Client): void {
    if (!clients.delete(client)) return;
    client.res.end();
    if (clients.size === 0) {
      clearInterval(beat);
      beat = undefined;
    }
  }

  /** Ends the connections whose session is over and tells the others what applies to them. */
  function sweep(): void {
    pending = undefined;
    const now = new Date();
    // Several tabs of one person are worked out once.
    const digests = new Map<string, string>();
    for (const client of clients) {
      try {
        const user = userForToken(db, client.token, now);
        if (!user) {
          send(client, 'signed-out');
          drop(client);
          continue;
        }
        const current = digests.get(user.id) ?? digest(user, now);
        digests.set(user.id, current);
        if (current === client.seen) continue;
        client.seen = current;
        send(client, 'change');
      } catch (error) {
        console.error(error);
        // The browser connects again and reads everything afresh.
        drop(client);
      }
    }
  }

  function schedule(): void {
    if (clients.size) pending ??= setImmediate(sweep);
  }

  return {
    /** Keeps this response open for someone already signed in. */
    connect(res: ServerResponse, token: string, user: User): void {
      const client: Client = { res, token, seen: digest(user, new Date()) };
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-store, no-transform',
        // The connection serves this stream alone, and closes with it.
        Connection: 'close',
        // Asks a reverse proxy to pass each message on as it is written.
        'X-Accel-Buffering': 'no',
      });
      clients.add(client);
      res.on('close', () => drop(client));
      // On this message the browser reads its data, which covers anything missed while away.
      send(client, 'ready');
      // The beat also notices what changes with time alone: an expiry, or a new day.
      beat ??= setInterval(() => {
        for (const each of clients) send(each, 'ping');
        schedule();
      }, beatMs).unref();
    },

    /** Call after any request: looks for changes only if something was written. */
    afterRequest(): void {
      const next = writeCount();
      if (next === writes) return;
      writes = next;
      schedule();
    },

    close(): void {
      clearImmediate(pending);
      pending = undefined;
      for (const client of clients) drop(client);
    },
  };
}
