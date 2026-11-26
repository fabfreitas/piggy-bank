import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { openDatabase } from './db.ts';
import { createApp } from './http.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const port = Number(process.env.PORT ?? 8787);
const host = process.env.HOST ?? '127.0.0.1';
const dist = `${root}dist`;

const db = openDatabase(process.env.PIGGY_DB ?? `${root}data/piggy-bank.db`);
const app = createApp(db, {
  ...(existsSync(dist) ? { staticDir: dist } : {}),
  // Set when Piggy Bank is served over HTTPS.
  secureCookie: process.env.SECURE_COOKIE === 'true',
});

app.listen(port, host, () => console.log(`Piggy Bank em http://${host}:${port}`));
