import { Plus } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ACCESS_LEVELS, MEMBER_ROLES } from '../../shared/permissions.ts';
import type { AdminOverview } from '../../shared/types.ts';
import { Alert, Check, Dialog, Form, Input, Select, useForm } from '../components/form.tsx';
import { Empty, PageHeader, Panel, Segmented } from '../components/ui.tsx';
import { useApp, useFormat } from '../lib/app.tsx';
import { request } from '../lib/api.ts';
import { withTransition } from '../lib/transition.ts';
import { MemberDialog } from './Settings.tsx';

type AdminUser = AdminOverview['users'][number];
type Run = (type: string, payload: Record<string, unknown>, done: string) => Promise<void>;

function UserDialog({ user, onClose, run }: { user: AdminUser | null; onClose: () => void; run: Run }) {
  const form = useForm({ name: user?.name ?? '', email: user?.email ?? '', password: '', systemRole: user?.systemRole ?? 'user' },
    { follow: user !== null });
  return (
    <Dialog title={user ? `Editar ${user.name}` : 'Criar uma conta'} onClose={onClose}>
      <Form form={form} submit={user ? 'Salvar conta' : 'Criar conta'} onCancel={onClose} onSubmit={form.submit(async (v) => {
        await run(user ? 'user.update' : 'user.create', { userId: user?.id, ...v }, user ? 'Conta salva' : 'Conta criada');
        onClose();
      })}>
        <Input name="name" label="Nome" data-autofocus />
        <Input name="email" label="E-mail" type="email" autoComplete="off" />
        {!user && (
          <Input name="password" label="Primeira senha" type="password" autoComplete="new-password"
            hint="Pelo menos 10 caracteres. Peça que a senha seja trocada depois do primeiro acesso." />
        )}
        <Select name="systemRole" label="Perfil">
          <option value="user">Usuário comum</option>
          <option value="admin">Administrador</option>
        </Select>
      </Form>
    </Dialog>
  );
}

function Users({ data, run }: { data: AdminOverview; run: Run }) {
  const { user: me, toast } = useApp();
  const { time } = useFormat();
  /** The id of the account being edited, or 'new'. */
  const [editing, setEditing] = useState<string | null>(null);
  const edited = data.users.find((u) => u.id === editing);
  return (
    <>
      <div className="panel__head">
        <h2>Contas</h2>
        <button type="button" className="btn btn--primary" onClick={() => setEditing('new')}><Plus aria-hidden="true" />Criar conta</button>
      </div>
      <div className="panel panel--flush">
        <table className="table table--stack">
          <thead><tr><th>Nome</th><th>Perfil</th><th>Situação</th><th>Último acesso</th><th><span className="sr-only">Ações</span></th></tr></thead>
          <tbody>
            {data.users.map((u) => (
              <tr key={u.id}>
                <td data-label="Nome" className="cell-main"><div><strong>{u.name}</strong><small>{u.email}</small></div></td>
                <td data-label="Perfil">{u.systemRole === 'admin' ? 'Administrador' : 'Usuário comum'}</td>
                <td data-label="Situação"><span className={`badge${u.active ? ' badge--good' : ' badge--warning'}`}>{u.active ? 'Ativa' : 'Desativada'}</span></td>
                <td data-label="Último acesso">{u.lastSignIn ? time(u.lastSignIn) : <span className="muted">Nunca</span>}</td>
                <td className="cell-action">
                  <div className="btn-row">
                    <button type="button" className="btn btn--sm" onClick={() => setEditing(u.id)} aria-label={`Editar ${u.name}`}>Editar</button>
                    {u.id !== me.id && (
                      <button type="button" className="btn btn--sm" aria-label={`${u.active ? 'Desativar' : 'Reativar'} ${u.name}`}
                        onClick={() => run('user.setActive', { userId: u.id, active: !u.active }, u.active ? 'Conta desativada' : 'Conta reativada')
                          .catch((e) => toast(e.message))}>
                        {u.active ? 'Desativar' : 'Reativar'}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {(editing === 'new' || edited) && <UserDialog user={edited ?? null} onClose={() => setEditing(null)} run={run} />}
    </>
  );
}

function Access({ data, run }: { data: AdminOverview; run: Run }) {
  const { user: me, toast } = useApp();
  const [editing, setEditing] = useState<{ spaceId: string; userId: string } | null>(null);
  const edited = data.spaces.find((s) => s.id === editing?.spaceId)?.members.find((m) => m.userId === editing?.userId);
  return (
    <>
      <Panel title="Permissões nos espaços familiares">
        {data.spaces.length === 0 && <p className="muted">Nenhum espaço familiar ainda.</p>}
        {data.spaces.map((s) => (
          <div key={s.id} className="admin-group">
            <h3>{s.name}</h3>
            <ul className="people">
              {s.members.map((m) => (
                <li key={m.userId}>
                  <div><strong>{m.name}</strong><small>{MEMBER_ROLES[m.role]} · {m.permissions.length} permissões</small></div>
                  {m.userId !== me.id && (
                    <button type="button" className="btn btn--sm" aria-label={`Editar permissões de ${m.name} em ${s.name}`}
                      onClick={() => setEditing({ spaceId: s.id, userId: m.userId })}>Editar</button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </Panel>
      <Panel title="Cofrinhos compartilhados">
        <p className="muted">Apenas o acesso. Valores e histórico não aparecem para administradores.</p>
        {data.sharedPiggies.length === 0 && <p className="muted">Nenhum cofrinho compartilhado ainda.</p>}
        {data.sharedPiggies.map((p) => {
          const space = data.spaces.find((s) => s.id === p.spaceId);
          return (
            <details key={p.id} className="admin-group">
              <summary><strong>{p.name}</strong><span className="muted">{p.spaceName} · {p.members.length} membros{p.status === 'archived' && ' · Arquivado'}</span></summary>
              {space?.members.map((m) => {
                const level = p.members.find((x) => x.userId === m.userId)?.level ?? 'none';
                const fixed = m.role === 'owner' || m.userId === me.id;
                return (
                  <label key={m.userId} className="access__row">
                    <span>{m.name}</span>
                    <select value={level} disabled={fixed} onChange={(e) =>
                      run('piggy.access', { piggyId: p.id, userId: m.userId, level: e.target.value }, 'Acesso salvo')
                        .catch((err) => toast(err.message))}>
                      <option value="none">Sem acesso</option>
                      {Object.entries(ACCESS_LEVELS).filter(([v]) => m.role !== 'viewer' || v === 'view').map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                  </label>
                );
              })}
            </details>
          );
        })}
      </Panel>
      {editing && edited && (
        <MemberDialog member={edited} onClose={() => setEditing(null)}
          save={(values) => run('member.update', { ...editing, ...values }, 'Permissões salvas')} />
      )}
    </>
  );
}

function System({ data, run }: { data: AdminOverview; run: Run }) {
  const { openSupport } = useApp();
  const { time } = useFormat();
  const form = useForm({
    allowSupportAccess: data.settings.allowSupportAccess,
    staleSourceDays: String(data.settings.staleSourceDays),
    sessionDays: String(data.settings.sessionDays),
  }, { follow: true });
  const totals: [string, number][] = [
    ['Contas', data.totals.users], ['Contas ativas', data.totals.activeUsers], ['Espaços', data.totals.spaces],
    ['Cofrinhos', data.totals.piggies], ['Fontes financeiras', data.totals.sources], ['Lançamentos', data.totals.ledgerEntries],
  ];
  return (
    <div className="settings">
      <div className="stack">
        <Panel title="Totais do sistema">
          <dl className="facts">{totals.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        </Panel>
        <Panel title="Espaços liberados para administradores">
          {data.grants.length === 0 ? (
            <Empty title="Nenhum no momento" detail="O proprietário de um espaço pode liberar a leitura nas configurações." />
          ) : (
            <ul className="people">
              {data.grants.map((g) => (
                <li key={g.id}>
                  <div><strong>{g.spaceName}</strong><small>Liberado por {g.grantedBy} até {time(g.expiresAt)}</small></div>
                  <button type="button" className="btn btn--sm" onClick={() => openSupport(g.id)}>Ver em somente leitura</button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      <Panel title="Configurações do sistema">
        <Form form={form} submit="Salvar configurações" onSubmit={form.submit(async (v) => {
          await run('settings.update', { ...v, staleSourceDays: Number(v.staleSourceDays), sessionDays: Number(v.sessionDays) }, 'Configurações salvas');
        })}>
          <Check name="allowSupportAccess">Permitir que proprietários liberem um espaço para administradores</Check>
          <Input name="staleSourceDays" label="Dias até o saldo de uma fonte ser considerado antigo" inputMode="numeric" />
          <Input name="sessionDays" label="Dias que um login permanece válido" inputMode="numeric" />
        </Form>
      </Panel>
    </div>
  );
}

function AuditLog({ data }: { data: AdminOverview }) {
  const { time } = useFormat();
  return (
    <>
      <div className="panel__head"><h2>Registro de auditoria</h2><span className="muted small">Os 200 eventos mais recentes</span></div>
      <div className="panel panel--flush">
        <table className="table table--stack">
          <thead><tr><th>Quando</th><th>Evento</th><th>Detalhe</th></tr></thead>
          <tbody>
            {data.audit.map((a) => (
              <tr key={a.seq}>
                <td data-label="Quando">{time(a.at)}</td>
                <td data-label="Evento"><span className="mono">{a.action}</span></td>
                <td data-label="Detalhe">{a.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export function Admin() {
  const { session, user, toast, reloadSession } = useApp();
  const [data, setData] = useState<AdminOverview | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'users' | 'access' | 'audit' | 'system'>('users');
  const latest = useRef(0);
  const applied = useRef(0);
  const load = useCallback(async () => {
    const ticket = ++latest.current;
    try {
      const next = await request<AdminOverview>('/api/admin');
      // A slower, older request must not replace a newer one.
      if (ticket < applied.current) return;
      applied.current = ticket;
      setData(next);
      setError('');
    } catch (e) {
      if (ticket === latest.current) setError((e as Error).message);
    }
  }, []);

  // Read on arrival, and again each time the session is, which follows every change.
  // Someone who stops being an administrator meanwhile is not asked about again,
  // as each refusal goes to the audit log.
  const arriving = useRef(true);
  const allowed = user.systemRole === 'admin';
  useEffect(() => {
    if (arriving.current || allowed) void load();
    else {
      applied.current = ++latest.current;
      setData(null);
      setError('Só administradores podem abrir isto.');
    }
    arriving.current = false;
  }, [session, allowed, load]);

  const run: Run = async (type, payload, done) => {
    await request('/api/admin/commands', { type, payload });
    await Promise.all([load(), reloadSession()]);
    toast(done);
  };

  return (
    <>
      <PageHeader title="Administração" intro="Contas, acessos e configurações do sistema. Os valores pessoais continuam privados." />
      {error && <Alert>{error}</Alert>}
      {data && (
        <>
          <Segmented label="Seção da administração" value={tab} onChange={(next) => withTransition(() => setTab(next), 'fade')}
            options={[['users', 'Contas'], ['access', 'Acessos'], ['audit', 'Auditoria'], ['system', 'Sistema']]} />
          {tab === 'users' && <Users data={data} run={run} />}
          {tab === 'access' && <div className="settings"><Access data={data} run={run} /></div>}
          {tab === 'audit' && <AuditLog data={data} />}
          {tab === 'system' && <System data={data} run={run} />}
        </>
      )}
    </>
  );
}
