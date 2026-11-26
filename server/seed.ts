// Demo data, written through the same commands the app uses, so every rule
// applies to it. Run with "npm run seed" on an empty database.
//
// No login or password is written in the code: both are made up on each run.
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { User } from '../shared/types.ts';
import { toUser } from './auth.ts';
import { execute } from './commands.ts';
import { get, openDatabase, transaction, type DB } from './db.ts';
import { createUser } from './users.ts';

const PEOPLE = {
  owner: { name: 'Conta Proprietária', prefix: 'proprietario', systemRole: 'user' },
  member: { name: 'Conta Membro', prefix: 'membro', systemRole: 'user' },
  viewer: { name: 'Conta Leitora', prefix: 'leitor', systemRole: 'user' },
  admin: { name: 'Conta Administradora', prefix: 'admin', systemRole: 'admin' },
} as const;
export type DemoRole = keyof typeof PEOPLE;
const ROLES = Object.keys(PEOPLE) as DemoRole[];

export interface DemoLogins {
  /** One password for every demo account. */
  password: string;
  emails: Record<DemoRole, string>;
}

function makeLogins(): DemoLogins {
  const suffix = randomBytes(3).toString('hex');
  return {
    password: randomBytes(12).toString('base64url'),
    emails: Object.fromEntries(ROLES.map((r) => [r, `${PEOPLE[r].prefix}.${suffix}@demo.example`])) as Record<DemoRole, string>,
  };
}

export function seed(db: DB, today = new Date()): DemoLogins {
  const logins = makeLogins();
  /** Midday, a number of days ago. */
  const ago = (days: number, minute = 0) =>
    new Date(today.getFullYear(), today.getMonth(), today.getDate() - days, 12, minute);
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const ahead = (months: number) => iso(new Date(today.getFullYear(), today.getMonth() + months, 15));

  const ids = {} as Record<DemoRole, string>;
  transaction(db, () => {
    for (const role of ROLES) {
      const { name, systemRole } = PEOPLE[role];
      ids[role] = createUser(db, { name, systemRole, email: logins.emails[role], password: logins.password }, ago(200));
    }
  });
  const user = (key: keyof typeof ids): User => toUser(get(db, 'SELECT * FROM users WHERE id = ?', ids[key])!);
  const owner = user('owner');
  const member = user('member');
  let minute = 0;
  const as = (actor: User, days: number, type: string, payload: Record<string, unknown>) =>
    execute({ db, actor, now: ago(days, minute++ % 60) }, type, payload) as { id: string };

  const home = as(owner, 190, 'space.create', { name: 'Família Demonstração', currency: 'EUR' }).id;
  as(owner, 190, 'member.add', { spaceId: home, email: logins.emails.member, role: 'member' });
  as(owner, 189, 'member.add', { spaceId: home, email: logins.emails.viewer, role: 'viewer' });

  as(owner, 180, 'global.set', { spaceId: home, amount: '38400', effectiveDate: iso(ago(180)), note: 'Saldo inicial' });

  const source = (actor: User, name: string, institution: string, type: string, balance: string) =>
    as(actor, 180, 'source.create', {
      spaceId: home, name, institution, type, balance, currency: 'EUR', visibility: 'shared', effectiveDate: iso(ago(180)),
    }).id;
  const millennium = source(owner, 'Millennium BCP', 'Millennium bcp', 'bank', '7100');
  const activo = source(member, 'ActivoBank', 'ActivoBank', 'digital_bank', '3650');
  const wise = source(owner, 'Wise', 'Wise', 'digital_bank', '1900');
  const novo = source(member, 'Novo Banco', 'Novo Banco', 'savings', '9500');
  const cash = source(owner, 'Dinheiro', 'Em casa', 'cash', '900');
  const crypto = source(owner, 'Carteira de criptomoedas', 'Carteira física', 'crypto', '4300');
  const invest = source(member, 'Carteira de investimentos', 'Corretora', 'investment', '12800');

  const access = [
    { userId: member.id, level: 'contribute' },
    { userId: ids.viewer, level: 'view' },
  ];
  // Events are collected first and run oldest first, so the ledger reads in date order.
  const timeline: [number, () => void][] = [];
  const piggies: Record<string, string> = {};
  const piggy = (days: number, name: string, icon: string, category: string, priority: string, target: string, months: number, monthlyPlan: string, description: string) =>
    timeline.push([days, () => {
      piggies[name] = as(owner, days, 'piggy.create', {
        spaceId: home, ownership: 'shared', name, icon, category, priority, target, targetDate: ahead(months), monthlyPlan, description, access,
      }).id;
    }]);
  piggy(178, 'Reserva de emergência', 'shield', 'emergency', 'high', '15000', 14, '400', 'Seis meses de despesas da casa.');
  piggy(176, 'Carro novo', 'car', 'transport', 'medium', '22000', 18, '600', 'Troca do carro da família.');
  piggy(150, 'Reforma da casa', 'hammer', 'home', 'medium', '14000', 11, '500', 'Cozinha e banheiro.');
  piggy(120, 'Viagem em família', 'plane', 'travel', 'low', '4500', 7, '100', 'Duas semanas no verão.');

  const move = (actor: User, days: number, name: string, amount: string, note = '') =>
    timeline.push([days, () => { as(actor, days, 'piggy.allocate', { piggyId: piggies[name], amount, note }); }]);
  const total = (actor: User, days: number, amount: string, note: string) =>
    timeline.push([days, () => { as(actor, days, 'global.set', { spaceId: home, amount, note }); }]);
  const balance = (actor: User, days: number, sourceId: string, value: string, note = '') =>
    timeline.push([days, () => {
      as(actor, days, 'source.balance', { sourceId, balance: value, note, effectiveDate: iso(ago(days)) });
    }]);

  move(owner, 175, 'Reserva de emergência', '6500', 'Vindo da poupança geral');
  move(owner, 170, 'Carro novo', '7000');
  total(member, 150, '41200', 'Bônus anual recebido');
  move(member, 148, 'Reforma da casa', '4200');
  move(owner, 119, 'Viagem em família', '1800');
  total(owner, 95, '44750', 'Três meses de economia');
  move(member, 92, 'Reserva de emergência', '2000');
  move(owner, 90, 'Carro novo', '2500');
  move(member, 62, 'Reforma da casa', '2600', 'Orçamento da cozinha aprovado');
  total(owner, 55, '47300', 'Restituição de imposto e sobra do salário');
  move(owner, 50, 'Viagem em família', '1600');
  move(member, 38, 'Reserva de emergência', '1300');
  move(owner, 30, 'Carro novo', '2000');
  total(owner, 20, '50000', 'Revisão das contas no fim do mês');
  move(member, 15, 'Reforma da casa', '1200');
  move(owner, 9, 'Viagem em família', '750');
  timeline.push([6, () => {
    as(owner, 6, 'piggy.transfer', {
      fromId: piggies['Viagem em família'], toId: piggies['Carro novo'], amount: '150', note: 'As passagens saíram mais baratas',
    });
  }]);
  move(member, 4, 'Reserva de emergência', '200');
  move(owner, 2, 'Carro novo', '500');
  timeline.push([2, () => {
    as(owner, 2, 'piggy.withdraw', { piggyId: piggies['Carro novo'], amount: '150', note: 'Sinal devolvido para as despesas' });
  }]);

  balance(owner, 90, millennium, '7900');
  balance(member, 90, novo, '10750');
  balance(member, 60, invest, '13900');
  balance(owner, 45, crypto, '5600');
  balance(member, 41, activo, '4200');
  balance(owner, 18, millennium, '8500', 'Salário e contas do mês');
  balance(member, 16, novo, '12000');
  balance(member, 12, invest, '15000', 'Extrato trimestral');
  balance(owner, 7, cash, '1500');
  balance(owner, 5, crypto, '5000', 'Valor de mercado de hoje');
  balance(owner, 1, wise, '3000');

  for (const [, event] of timeline.sort((a, b) => b[0] - a[0])) event();

  // The owner's own space, which nobody else can open.
  const own = get(db, `SELECT s.id FROM spaces s WHERE s.created_by = ? AND s.kind = 'personal'`, owner.id)!.id as string;
  as(owner, 100, 'global.set', { spaceId: own, amount: '6400', note: 'Economias próprias', effectiveDate: iso(ago(100)) });
  as(owner, 99, 'source.create', {
    spaceId: own, name: 'Minha poupança', institution: 'ActivoBank', type: 'savings', balance: '6400',
    currency: 'EUR', effectiveDate: iso(ago(99)),
  });
  const own1 = (name: string, icon: string, category: string, target: string, months: number, initialAmount: string) =>
    as(owner, 98, 'piggy.create', {
      spaceId: own, ownership: 'personal', name, icon, category, priority: 'medium', target, targetDate: ahead(months),
      description: '', initialAmount,
    });
  own1('Despesas de Natal', 'gift', 'seasonal', '900', 1, '620');
  own1('Aposentadoria', 'armchair', 'retirement', '40000', 120, '3100');
  return logins;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const path = process.env.PIGGY_DB ?? `${root}data/piggy-bank.db`;
  const db = openDatabase(path);
  if (get(db, 'SELECT 1 FROM users LIMIT 1')) {
    console.error('O banco já tem contas, então nada foi adicionado. Para recomeçar, apague ou renomeie a pasta data.');
    process.exit(1);
  }
  const logins = seed(db);
  // Beside the database, in a folder Git ignores, readable only by this user.
  const file = join(dirname(path), 'contas-demonstracao.txt');
  writeFileSync(file, [
    'Contas de demonstração deste banco. Não coloque este arquivo no Git.', '',
    ...ROLES.map((r) => `${logins.emails[r]}  (${PEOPLE[r].name})`), '',
    `Senha de todas: ${logins.password}`, '',
  ].join('\n'), { mode: 0o600 });
  console.log(`Dados de demonstração criados. Logins e senha salvos em ${file}`);
}
