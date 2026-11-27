import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { CURRENCIES } from '../../shared/money.ts';
import { MEMBER_ROLES, PERMISSIONS, ROLE_DEFAULTS } from '../../shared/permissions.ts';
import { LOCALES, type Member, type MemberRole, type Permission } from '../../shared/types.ts';
import { ActionButton } from '../components/actions.tsx';
import { Alert, Check, Dialog, Form, Input, options, Select, useForm } from '../components/form.tsx';
import { Avatar, PageHeader, Panel, ThemeChoice } from '../components/ui.tsx';
import { request } from '../lib/api.ts';
import { useApp, useFormat } from '../lib/app.tsx';

function Profile() {
  const { user, command, reloadSession } = useApp();
  const form = useForm({ name: user.name, email: user.email, locale: user.locale, currentPassword: '' }, { follow: true });
  return (
    <Panel title="Perfil e preferências">
      <Form form={form} submit="Salvar perfil" onSubmit={form.submit(async (v) => {
        await command('profile.update', v, 'Perfil salvo');
        await reloadSession();
        form.set('currentPassword', '');
      })}>
        <Input name="name" label="Seu nome" autoComplete="name" />
        <Input name="email" label="E-mail" type="email" autoComplete="email" />
        {form.values.email.trim().toLowerCase() !== user.email.toLowerCase() && (
          <Input name="currentPassword" label="Senha atual" type="password" autoComplete="current-password" />
        )}
        <Select name="locale" label="Formato de números e datas">{options(LOCALES)}</Select>
      </Form>
    </Panel>
  );
}

function Appearance() {
  return (
    <Panel title="Aparência">
      <ThemeChoice />
      <p className="muted small">“Sistema” acompanha a aparência do aparelho. A escolha vale só neste navegador.</p>
    </Panel>
  );
}

function Password() {
  const { command } = useApp();
  const form = useForm({ currentPassword: '', newPassword: '' });
  return (
    <Panel title="Senha">
      <Form form={form} submit="Trocar senha" onSubmit={form.submit(async (v) => {
        await command('profile.password', v, 'Senha trocada. Os outros dispositivos foram desconectados.');
        form.set('currentPassword', '');
        form.set('newPassword', '');
      })}>
        <Input name="currentPassword" label="Senha atual" type="password" autoComplete="current-password" />
        <Input name="newPassword" label="Nova senha" type="password" autoComplete="new-password" hint="Pelo menos 10 caracteres." />
      </Form>
    </Panel>
  );
}

function SpaceForm() {
  const { snap, command, reloadSession } = useApp();
  const allowed = snap.me.permissions.includes('manageMembers');
  const form = useForm({ name: snap.space.name, currency: snap.space.currency }, { follow: true });
  return (
    <Panel title="Este espaço">
      {allowed ? (
        <Form form={form} submit="Salvar espaço" onSubmit={form.submit(async (v) => {
          await command('space.update', { spaceId: snap.space.id, ...v }, 'Espaço salvo');
          await reloadSession();
        })}>
          <Input name="name" label="Nome do espaço" maxLength={60} />
          <Select name="currency" label="Moeda" disabled={snap.space.currencyLocked}
            hint={snap.space.currencyLocked ? 'Fixa porque já há valores registrados.' : undefined}>
            {Object.entries(CURRENCIES).map(([code, c]) => <option key={code} value={code}>{code}: {c.name}</option>)}
          </Select>
        </Form>
      ) : (
        <dl className="facts">
          <div><dt>Nome</dt><dd>{snap.space.name}</dd></div>
          <div><dt>Moeda</dt><dd>{snap.space.currency}</dd></div>
          <div><dt>Seu papel</dt><dd>{MEMBER_ROLES[snap.me.role]}</dd></div>
        </dl>
      )}
    </Panel>
  );
}

export function MemberDialog({ member, onClose, save }: {
  member: Member; onClose: () => void; save: (values: Record<string, unknown>) => Promise<unknown>;
}) {
  const form = useForm({
    role: member.role,
    ...Object.fromEntries(Object.keys(PERMISSIONS).map((p) => [p, member.permissions.includes(p as Permission)])),
  }, { follow: true });
  const role = form.values.role as MemberRole;
  return (
    <Dialog title={`Permissões de ${member.name}`} onClose={onClose}>
      <Form form={form} submit="Salvar permissões" onCancel={onClose} onSubmit={form.submit(async (v) => {
        await save({ role: v.role, permissions: Object.keys(PERMISSIONS).filter((p) => v[p]) });
        onClose();
      })}>
        <div className="field">
          <label htmlFor="member-role">Papel</label>
          <select id="member-role" name="role" value={role} onChange={(e) => {
            const next = e.target.value as MemberRole;
            form.set('role', next);
            for (const p of Object.keys(PERMISSIONS)) form.set(p, ROLE_DEFAULTS[next].includes(p as Permission));
          }}>
            {options(MEMBER_ROLES)}
          </select>
        </div>
        {role === 'owner' ? <p className="muted">Um proprietário tem todas as permissões.</p> : (
          <fieldset className="checks">
            <legend>Permissões</legend>
            {(Object.entries(PERMISSIONS) as [Permission, string][])
              .filter(([p]) => p !== 'manageMembers' && (role !== 'viewer' || p === 'viewSources'))
              .map(([p, label]) => <Check key={p} name={p}>{label}</Check>)}
          </fieldset>
        )}
      </Form>
    </Dialog>
  );
}

function Members() {
  const { snap, user, command, toast, reloadSession, setSpace, session } = useApp();
  // Kept by id: the dialogs show each member as recorded now, and close if they leave.
  const [editingId, setEditing] = useState<string | null>(null);
  const [removingId, setRemoving] = useState<string | null>(null);
  const editing = snap.members.find((m) => m.userId === editingId);
  const removing = snap.members.find((m) => m.userId === removingId);
  if (editingId && !editing) setEditing(null);
  if (removingId && !removing) setRemoving(null);
  const allowed = snap.me.permissions.includes('manageMembers');
  const invite = useForm({ email: '', role: 'member' });
  const removal = useForm({});

  if (snap.space.kind === 'personal') {
    return (
      <Panel title="Membros">
        <p className="muted">Um espaço pessoal é só seu. Crie um espaço familiar para cuidar do dinheiro com outras pessoas.</p>
        <ActionButton action={{ type: 'space-new' }}><Plus aria-hidden="true" />Criar espaço familiar</ActionButton>
      </Panel>
    );
  }
  return (
    <Panel title="Membros" action={<ActionButton action={{ type: 'space-new' }} small><Plus aria-hidden="true" />Novo espaço</ActionButton>}>
      <ul className="people">
        {snap.members.map((m) => (
          <li key={m.userId}>
            <Avatar name={m.name} />
            <div>
              <strong>{m.name}{m.userId === user.id && ' (você)'}</strong>
              <small>{MEMBER_ROLES[m.role]}{!m.active && ' · Conta desativada'}</small>
            </div>
            <div className="btn-row">
              {allowed && <button type="button" className="btn btn--sm" onClick={() => setEditing(m.userId)} aria-label={`Editar permissões de ${m.name}`}>Editar</button>}
              {(allowed || m.userId === user.id) && (
                <button type="button" className="icon-btn icon-btn--line" onClick={() => setRemoving(m.userId)}
                  aria-label={m.userId === user.id ? 'Sair deste espaço' : `Remover ${m.name}`}>
                  <Trash2 aria-hidden="true" />
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {allowed && (
        <Form form={invite} submit="Adicionar membro" onSubmit={invite.submit(async (v) => {
          await command('member.add', { spaceId: snap.space.id, ...v }, 'Membro adicionado', invite.opId);
          invite.set('email', '');
        })}>
          <div className="form__row">
            <Input name="email" label="E-mail de uma conta existente" type="email" />
            <Select name="role" label="Papel">{options(MEMBER_ROLES)}</Select>
          </div>
        </Form>
      )}
      {editing && (
        <MemberDialog member={editing} onClose={() => setEditing(null)}
          save={(values) => command('member.update', { spaceId: snap.space.id, userId: editing.userId, ...values }, 'Permissões salvas')} />
      )}
      {removing && (
        <Dialog title={removing.userId === user.id ? `Sair de ${snap.space.name}` : `Remover ${removing.name}`} onClose={() => setRemoving(null)}>
          <p className="muted">O acesso a este espaço termina agora. O histórico mantém o que foi registrado.</p>
          <Form form={removal} danger submit={removing.userId === user.id ? 'Sair do espaço' : 'Remover membro'} onCancel={() => setRemoving(null)}
            onSubmit={removal.submit(async () => {
              const self = removing.userId === user.id;
              if (self) {
                // Move away first: this space cannot be reloaded once you have left it.
                await request('/api/commands', { type: 'member.remove', payload: { spaceId: snap.space.id, userId: user.id } });
                setSpace(session.spaces.find((s) => s.id !== snap.space.id)!.id);
                await reloadSession();
                toast('Você saiu do espaço');
              } else {
                await command('member.remove', { spaceId: snap.space.id, userId: removing.userId }, 'Membro removido');
              }
              setRemoving(null);
            })} />
        </Dialog>
      )}
    </Panel>
  );
}

function SupportAccess() {
  const { snap, session, command, reloadSession, toast } = useApp();
  const { time } = useFormat();
  const form = useForm({ days: '1' });
  const grant = session.grants.find((g) => g.spaceId === snap.space.id);
  if (!snap.me.permissions.includes('manageMembers')) return null;
  return (
    <Panel title="Acesso do administrador">
      <p className="muted">
        Administradores não veem seus valores. Se precisar de ajuda, você pode deixar que leiam este espaço como você o vê. Eles não alteram nada, e cada visita fica registrada.
      </p>
      {!session.settings.allowSupportAccess ? (
        <Alert tone="info">O acesso de suporte está desativado neste sistema.</Alert>
      ) : grant ? (
        <div className="grant">
          <p>Liberado para administradores até <strong>{time(grant.expiresAt)}</strong>.</p>
          <button type="button" className="btn" onClick={async () => {
            try {
              await command('support.revoke', { grantId: grant.id }, 'Acesso encerrado');
              await reloadSession();
            } catch (e) {
              toast((e as Error).message);
            }
          }}>Encerrar o acesso agora</button>
        </div>
      ) : (
        <Form form={form} submit="Liberar leitura" onSubmit={form.submit(async (v) => {
          await command('support.grant', { spaceId: snap.space.id, days: Number(v.days) }, 'Agora os administradores podem ler este espaço');
          await reloadSession();
        })}>
          <Select name="days" label="Por quanto tempo">
            <option value="1">1 dia</option>
            <option value="7">7 dias</option>
            <option value="30">30 dias</option>
          </Select>
        </Form>
      )}
    </Panel>
  );
}

export function Settings() {
  const { snap, signOut } = useApp();
  return (
    <>
      <PageHeader title="Configurações" intro="Sua conta, este espaço e quem pode vê-lo.">
        <button type="button" className="btn" onClick={signOut}>Sair</button>
      </PageHeader>
      {snap.me.readOnly ? (
        <>
          <Alert tone="info">As configurações da conta e do espaço não ficam disponíveis na visão somente leitura.</Alert>
          <Appearance />
        </>
      ) : (
        <div className="settings">
          <div className="stack"><Profile /><Appearance /><Password /></div>
          <div className="stack" key={snap.space.id}><SpaceForm /><Members /><SupportAccess /></div>
        </div>
      )}
    </>
  );
}
