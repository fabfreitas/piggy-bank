import {
  ArrowLeftRight, Bell, CalendarCheck, ChartColumn, ChevronRight, Eye, EyeClosed, LayoutGrid, Landmark, LogOut, Menu, PiggyBank,
  Plus, Settings, ShieldCheck, Users, type LucideIcon,
} from 'lucide-react';
import { useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { useApp } from '../lib/app.tsx';
import { setValuesHidden, useMask, useValuesHidden } from '../lib/privacy.ts';
import { useQuickActions } from './actions.tsx';
import { Link, navigate, usePath } from '../lib/router.tsx';
import { Avatar, AvatarStack, Logo, PageHeader, Popover, ThemeChoice } from './ui.tsx';

interface Item { to: string; label: string; icon: LucideIcon }

const NAV: Item[] = [
  { to: '/', label: 'Visão geral', icon: LayoutGrid },
  { to: '/piggy-banks', label: 'Meus cofrinhos', icon: PiggyBank },
  { to: '/shared', label: 'Cofrinhos compartilhados', icon: Users },
  { to: '/plan', label: 'Plano mensal', icon: CalendarCheck },
  { to: '/sources', label: 'Fontes financeiras', icon: Landmark },
  { to: '/transactions', label: 'Movimentações', icon: ArrowLeftRight },
  { to: '/reports', label: 'Relatórios', icon: ChartColumn },
  { to: '/settings', label: 'Configurações', icon: Settings },
];
const item = (to: string) => NAV.find((i) => i.to === to)!;
/** Shown as round buttons beside the account, apart from the rest of the menu. */
const AT_END = ['/plan', '/settings'];
const ADMIN: Item = { to: '/admin', label: 'Administração', icon: ShieldCheck };

const current = (path: string, to: string) => (to === '/' ? path === '/' : path === to || path.startsWith(`${to}/`));

/** The inside of a menu link: the highlight of the current page and a label that stays put as it passes. */
function NavContent({ item: { to, label, icon: Icon }, current: here, menu }: { item: Item; current: boolean; menu: 'nav' | 'tab' }) {
  const name = { '--vt': `${menu}-${to.slice(1) || 'home'}` } as CSSProperties;
  return (
    <>
      {here && <span className="nav-pill" aria-hidden="true" />}
      <span className="nav-label" style={name}><Icon aria-hidden="true" /><span>{label}</span></span>
    </>
  );
}

const PHONE = '(max-width: 639px)';
function onPhoneChange(changed: () => void) {
  const query = window.matchMedia(PHONE);
  query.addEventListener('change', changed);
  return () => query.removeEventListener('change', changed);
}

function SpaceSelect() {
  const { session, snap, setSpace, open } = useApp();
  // A phone has room for the name alone; the goals below say who sees them.
  const phone = useSyncExternalStore(onPhoneChange, () => window.matchMedia(PHONE).matches);
  return (
    <label className="space-select">
      <span className="sr-only">Espaço financeiro</span>
      <select
        value={snap.me.readOnly ? '' : snap.space.id}
        onChange={(e) => {
          if (e.target.value === 'new') open({ type: 'space-new' });
          else if (e.target.value) {
            setSpace(e.target.value);
            // A piggy bank or source page belongs to the space being left.
            if (/^\/(piggy-banks|sources)\//.test(window.location.pathname)) navigate('/');
          }
        }}
      >
        {snap.me.readOnly && <option value="">{snap.space.name} (somente leitura)</option>}
        {session.spaces.map((s) => (
          <option key={s.id} value={s.id}>{s.name}{s.kind === 'household' && !phone ? ' · compartilhado' : ''}</option>
        ))}
        <option value="new">Criar espaço familiar…</option>
      </select>
    </label>
  );
}

/** The open eye says the values are in sight, the closed one that they are hidden. */
function ValuesToggle() {
  const hidden = useValuesHidden();
  const label = hidden ? 'Mostrar valores' : 'Esconder valores';
  return (
    <button type="button" className="orb" aria-label={label} title={label} onClick={() => setValuesHidden(!hidden)}>
      {hidden ? <EyeClosed aria-hidden="true" /> : <Eye aria-hidden="true" />}
    </button>
  );
}

function Notifications() {
  const { snap, command, toast } = useApp();
  const mask = useMask();
  const count = snap.notices.length + (snap.unreadCount > 0 ? 1 : 0);
  return (
    <Popover className="orb" label={`Notificações: ${count}`}
      button={<><Bell aria-hidden="true" />{count > 0 && <span className="count" aria-hidden="true">{count}</span>}</>}>
      {(close) => (
        <div className="notices">
          <h2>Notificações</h2>
          {count === 0 && <p className="muted">Nada precisa da sua atenção.</p>}
          <ul>
            {snap.unreadCount > 0 && (
              <li className="notice notice--info">
                <Link to="/transactions" onClick={() => {
                  close();
                  if (!snap.me.readOnly) command('notices.seen', { spaceId: snap.space.id }, '').catch((e) => toast(e.message));
                }}>
                  <strong>{snap.unreadCount} {snap.unreadCount === 1 ? 'alteração nova' : 'alterações novas'} de outras pessoas</strong>
                  <span>Abra as movimentações e marque como vistas.</span>
                </Link>
              </li>
            )}
            {snap.notices.map((n) => (
              <li key={n.id} className={`notice notice--${n.tone}`}>
                <Link to={n.href} onClick={close}><strong>{mask(n.title)}</strong><span>{mask(n.detail)}</span></Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Popover>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const { user, snap, open, signOut, session, setSpace } = useApp();
  const path = usePath();
  // Someone who may only read is offered no way to start an action.
  const canAct = useQuickActions().some((a) => a.blocked === null);
  const items = user.systemRole === 'admin' ? [...NAV, ADMIN] : NAV;
  const bottom: Item[] = [
    item('/'), { ...item('/piggy-banks'), label: 'Cofrinhos' }, { ...item('/sources'), label: 'Fontes' },
    { to: '/more', label: 'Mais', icon: Menu },
  ];
  const inMore = !bottom.slice(0, 3).some((i) => current(path, i.to)) && !current(path, '/shared');

  const navLink = (i: Item) => (
    <Link key={i.to} to={i.to} title={i.label} aria-current={current(path, i.to) ? 'page' : undefined}>
      <NavContent item={i} current={current(path, i.to)} menu="nav" />
    </Link>
  );

  const bottomLink = (i: Item) => {
    const here = i.to === '/more' ? inMore : current(path, i.to) || (i.to === '/piggy-banks' && path === '/shared');
    return (
      <Link key={i.to} to={i.to} aria-current={here ? 'page' : undefined}>
        <NavContent item={i} current={here} menu="tab" />
      </Link>
    );
  };

  return (
    <div className={`shell${path === '/' ? ' shell--home' : ''}`}>
      <a className="skip-link" href="#main">Ir para o conteúdo</a>
      <header className="topbar">
        <Link to="/" className="topbar__brand" aria-label="Visão geral do Piggy Bank"><Logo /></Link>
        <nav className="topnav" aria-label="Principal">
          {items.filter((i) => !AT_END.includes(i.to)).map(navLink)}
        </nav>
        <div className="topbar__end">
          {canAct && path !== '/' && (
            <button type="button" className="orb topbar__quick" aria-label="Ação rápida" title="Ação rápida" onClick={() => open({ type: 'quick' })}>
              <Plus aria-hidden="true" />
            </button>
          )}
          <nav className="topnav topnav--end" aria-label="Plano e configurações">{items.filter((i) => AT_END.includes(i.to)).map(navLink)}</nav>
          <ValuesToggle />
          <Notifications />
          <div className="people-here">
            {snap.members.length > 1 && <AvatarStack names={snap.members.filter((m) => m.active).map((m) => m.name)} />}
            <SpaceSelect />
          </div>
          <Popover className="profile" label={`Conta: ${user.name}`} button={<Avatar name={user.name} />}>
            {(close) => (
              <div className="menu">
                <p><strong>{user.name}</strong><small>{user.email}</small></p>
                {/* choosing a look leaves the menu open, to see it and change it back */}
                <div className="menu__theme">
                  <ThemeChoice iconOnly />
                </div>
                <Link to="/settings" onClick={close}><Settings aria-hidden="true" />Configurações</Link>
                <button type="button" onClick={signOut}><LogOut aria-hidden="true" />Sair</button>
              </div>
            )}
          </Popover>
        </div>
      </header>

      <main id="main" className="content" tabIndex={-1}>
        {snap.me.readOnly && (
          <div className="readonly" role="status">
            <ShieldCheck aria-hidden="true" />
            <p><strong>Visão somente leitura de {snap.space.name}.</strong> Liberada pelo proprietário. Esta visita fica registrada.</p>
            <button type="button" className="btn btn--sm" onClick={() => { setSpace(session.spaces[0]!.id); navigate('/admin'); }}>Fechar visão</button>
          </div>
        )}
        {children}
      </main>

      <nav className="bottombar" aria-label="Navegação">
        {bottom.slice(0, 2).map(bottomLink)}
        {canAct && (
          <button type="button" className="bottombar__add" aria-label="Ações rápidas" onClick={() => open({ type: 'quick' })}>
            <Plus aria-hidden="true" />
          </button>
        )}
        {bottom.slice(2).map(bottomLink)}
      </nav>
    </div>
  );
}

/** The phone's second level of navigation. */
export function More() {
  const { user, signOut } = useApp();
  const items = [...NAV, ...(user.systemRole === 'admin' ? [ADMIN] : [])]
    .filter((i) => !['/', '/piggy-banks', '/sources'].includes(i.to));
  return (
    <>
      <PageHeader title="Mais" intro={`Você entrou como ${user.name}`} />
      <nav className="panel panel--flush more-list" aria-label="Mais">
        {items.map((i) => (
          <Link key={i.to} to={i.to}><i.icon aria-hidden="true" />{i.label}<ChevronRight aria-hidden="true" /></Link>
        ))}
        <button type="button" onClick={signOut}><LogOut aria-hidden="true" />Sair<ChevronRight aria-hidden="true" /></button>
      </nav>
    </>
  );
}
