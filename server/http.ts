import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import type { Session, User } from '../shared/types.ts';
import { activeGrants, executeAdmin, overview, supportSnapshot, supportState } from './admin.ts';
import { audit, readSettings, signIn, signOut, userForToken } from './auth.ts';
import { execute } from './commands.ts';
import { get, transaction, type DB } from './db.ts';
import { AppError, conflict, invalid, notFound } from './errors.ts';
import * as input from './input.ts';
import type { Payload } from './input.ts';
import { createLive } from './live.ts';
import { buildSnapshot, listSpaces } from './snapshot.ts';
import { createUser } from './users.ts';

const COOKIE = 'piggy_session';
const MAX_BODY = 64 * 1024;
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json',
  '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json',
};

const token = (req: IncomingMessage) =>
  req.headers.cookie?.split(';').map((c) => c.trim().split('=')).find(([name]) => name === COOKIE)?.[1];

async function body(req: IncomingMessage): Promise<Payload> {
  if (!req.headers['content-type']?.startsWith('application/json')) {
    throw new AppError(415, 'unsupported', 'Envie os dados em JSON.');
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY) throw new AppError(413, 'too_large', 'Essa requisição é grande demais.');
    chunks.push(chunk as Buffer);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  } catch {
    throw invalid('A requisição não é um JSON válido.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw invalid('A requisição não é válida.');
  return parsed as Payload;
}

/** A browser always names the origin of a cross-site write, so a mismatch is refused. */
function checkOrigin(req: IncomingMessage): void {
  const origin = req.headers.origin;
  if (!origin) return;
  let host: string;
  try {
    host = new URL(origin).host;
  } catch {
    throw new AppError(403, 'bad_origin', 'Essa requisição veio de outro site.');
  }
  if (host !== req.headers.host) throw new AppError(403, 'bad_origin', 'Essa requisição veio de outro site.');
}

export function createApp(
  db: DB, options: { staticDir?: string; secureCookie?: boolean; heartbeatMs?: number } = {},
): Server {
  const cookie = (value: string, maxAge: number) =>
    `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${options.secureCookie ? '; Secure' : ''}`;

  const send = (res: ServerResponse, status: number, data: unknown, headers: Record<string, string> = {}) => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers });
    res.end(JSON.stringify(data));
  };

  const session = (user: User | null): Session => ({
    needsSetup: !get(db, 'SELECT 1 FROM users LIMIT 1'),
    user,
    spaces: user ? listSpaces(db, user.id) : [],
    grants: user ? activeGrants(db, new Date(), user.id) : [],
    settings: readSettings(db),
  });

  /** Everything one person can see, to tell whether a change reaches them. */
  const visible = (user: User, now: Date) => ({
    session: session(user),
    // The last entry's number also counts entries this person may not see, so it is left out.
    spaces: listSpaces(db, user.id).map((s) => ({ ...buildSnapshot(db, user.id, s.id, now), latestSeq: 0 })),
    administration: user.systemRole === 'admin' ? overview(db, user, now) : null,
    support: user.systemRole === 'admin' ? supportState(db, now) : null,
  });

  const live = createLive(db, visible, options.heartbeatMs);

  async function api(req: IncomingMessage, res: ServerResponse, path: string) {
    const method = req.method ?? 'GET';
    if (method !== 'GET') checkOrigin(req);
    const sessionToken = token(req);
    const user = userForToken(db, sessionToken);

    if (method === 'GET' && path === '/api/session') return send(res, 200, session(user));

    if (method === 'POST' && path === '/api/login') {
      const p = await body(req);
      const address = input.text(p, 'email', 'o e-mail', 200);
      if (typeof p.password !== 'string' || !p.password) throw invalid('Informe a senha.', 'password');
      const result = signIn(db, address, p.password);
      return send(res, 200, session(result.user), { 'Set-Cookie': cookie(result.token, result.maxAge) });
    }

    // First run only: creates the first administrator.
    if (method === 'POST' && path === '/api/setup') {
      const p = await body(req);
      const account = {
        name: input.text(p, 'name', 'o seu nome', 60), email: input.email(p), password: input.password(p),
        systemRole: 'admin' as const,
      };
      transaction(db, () => {
        if (get(db, 'SELECT 1 FROM users LIMIT 1')) throw conflict('O Piggy Bank já foi configurado.');
        const id = createUser(db, account);
        audit(db, id, 'system.setup', `${account.name} configurou o Piggy Bank`);
      });
      const result = signIn(db, account.email, account.password);
      return send(res, 200, session(result.user), { 'Set-Cookie': cookie(result.token, result.maxAge) });
    }

    if (method === 'POST' && path === '/api/logout') {
      signOut(db, sessionToken);
      return send(res, 200, session(null), { 'Set-Cookie': cookie('', 0) });
    }

    if (!user) throw new AppError(401, 'signed_out', 'Entre para continuar.');

    if (method === 'GET' && path === '/api/events') return live.connect(res, sessionToken!, user);

    try {
      const spaceMatch = /^\/api\/spaces\/([\w-]+)$/.exec(path);
      if (method === 'GET' && spaceMatch) return send(res, 200, buildSnapshot(db, user.id, spaceMatch[1]!));

      const supportMatch = /^\/api\/support\/([\w-]+)(\/refresh)?$/.exec(path);
      if (method === 'GET' && supportMatch) {
        const screen = { login: sessionToken!, refresh: supportMatch[2] !== undefined };
        return send(res, 200, supportSnapshot(db, user, supportMatch[1]!, new Date(), screen));
      }

      if (method === 'GET' && path === '/api/admin') return send(res, 200, overview(db, user));

      if (method === 'POST' && (path === '/api/commands' || path === '/api/admin/commands')) {
        const p = await body(req);
        const payload = (p.payload && typeof p.payload === 'object' ? p.payload : {}) as Payload;
        const ctx = { db, actor: user, now: new Date(), sessionToken: sessionToken! };
        const result = path === '/api/commands'
          ? execute(ctx, p.type, payload, p.operationId)
          : executeAdmin(ctx, p.type, payload);
        return send(res, 200, result);
      }
    } catch (error) {
      if (error instanceof AppError && error.status === 403) {
        audit(db, user.id, 'access.denied', `${user.name} teve o acesso negado: ${method} ${path.split('/').slice(0, 3).join('/')}`);
      }
      throw error;
    }
    throw notFound('Esse endereço não foi encontrado.');
  }

  async function file(res: ServerResponse, path: string) {
    if (!options.staticDir) throw notFound('Esse endereço não foi encontrado.');
    const root = resolve(options.staticDir);
    let target = resolve(join(root, decodeURIComponent(path)));
    if (target !== root && !target.startsWith(root + sep)) throw notFound('Esse arquivo não foi encontrado.');
    // Any address without a file extension is a screen of the app.
    if (!extname(target)) target = join(root, 'index.html');
    let data: Buffer;
    try {
      data = await readFile(target);
    } catch {
      throw notFound('Esse arquivo não foi encontrado.');
    }
    res.writeHead(200, {
      'Content-Type': TYPES[extname(target)] ?? 'application/octet-stream',
      'Cache-Control': target.includes(`${sep}assets${sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    res.end(data);
  }

  const server = createServer((req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    const handle = async () => {
      const path = new URL(req.url ?? '/', 'http://localhost').pathname;
      if (path.startsWith('/api/')) await api(req, res, path);
      else await file(res, path);
    };
    handle().catch((error: unknown) => {
      if (error instanceof AppError) {
        return send(res, error.status, {
          error: { code: error.code, message: error.message, field: error.field, details: error.details },
        });
      }
      console.error(error);
      send(res, 500, { error: { code: 'server', message: 'Algo deu errado no servidor. Nada foi alterado.' } });
    // A refused request may have written too, to the audit log.
    }).finally(() => live.afterRequest());
  });

  // An event stream never ends by itself and would keep the server from closing.
  const close = server.close.bind(server);
  server.close = (callback) => {
    live.close();
    return close(callback);
  };
  return server;
}
