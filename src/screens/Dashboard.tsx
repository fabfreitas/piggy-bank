import { ArrowLeftRight, ArrowRight, CalendarCheck, CircleCheck, PiggyBank, Plus, RefreshCw, Wallet, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { percentText } from '../../shared/money.ts';
import type { Ownership, Piggy } from '../../shared/types.ts';
import { ActionButton, useQuickActions } from '../components/actions.tsx';
import { PiggyCard } from '../components/cards.tsx';
import { Alert } from '../components/form.tsx';
import { Dock, MoneyCard, StatCards, WeekAndRecent } from '../components/overview.tsx';
import { Empty, Popover, Segmented, useTitle } from '../components/ui.tsx';
import { useApp, useFormat } from '../lib/app.tsx';
import { Link } from '../lib/router.tsx';
import { withTransition } from '../lib/transition.ts';

const RANK = { high: 0, medium: 1, low: 2 };

/** Higher priority first, then the nearer date; a goal without a date comes after the dated ones. */
const byUrgency = (a: Piggy, b: Piggy) => RANK[a.priority] - RANK[b.priority]
  || (a.targetDate ?? '9999').localeCompare(b.targetDate ?? '9999')
  || a.name.localeCompare(b.name, 'pt');

type QuickAction = ReturnType<typeof useQuickActions>[number];

/** Before anything can be set aside, the space needs its global balance. */
function useNeedsGlobal() {
  const { snap } = useApp();
  return snap.summary.globalMinor === null && !snap.me.readOnly && snap.me.permissions.includes('updateGlobal');
}

/** The round buttons under the free amount; only the actions that can run are shown. */
function HeroActions() {
  const needsGlobal = useNeedsGlobal();
  const actions = useQuickActions();
  const [, allocate, source, transfer, global] = actions as [QuickAction, QuickAction, QuickAction, QuickAction, QuickAction];
  const balances = [source, global].filter((a) => a.blocked === null);
  const button = (a: QuickAction, Icon: LucideIcon, label: string) => a.blocked === null && (
    <button type="button" className="round" onClick={a.run}>
      <span><Icon aria-hidden="true" /></span>{label}
    </button>
  );
  // Someone who may only read is not shown a row of dead buttons.
  if (actions.every((a) => a.blocked !== null)) return null;
  if (needsGlobal) return <div className="rounds">{button(global, Wallet, 'Definir saldo global')}</div>;
  return (
    <div className="rounds" role="group" aria-label="Ações rápidas">
      {button(allocate, Plus, 'Adicionar dinheiro')}
      {button(transfer, ArrowLeftRight, 'Transferir')}
      {balances.length > 0 && (
        <Popover className="round" label="Atualizar saldos"
          button={<><span><RefreshCw aria-hidden="true" /></span>Atualizar saldos</>}>
          {(close) => (
            <div className="menu">
              {balances.map((a) => (
                <button key={a.id} type="button" onClick={() => { close(); a.run(); }}>
                  <a.icon aria-hidden="true" />
                  <span>{a.label}</span>
                </button>
              ))}
            </div>
          )}
        </Popover>
      )}
    </div>
  );
}

/** The title and, on a pane of glass, what is free to set aside with the ways to move it. */
function Hero() {
  const { snap } = useApp();
  const { money, date } = useFormat();
  const s = snap.summary;
  const global = s.globalMinor;
  const short = s.availableMinor < 0;
  return (
    <div className="hero">
      <div className="hero__title">
        <p>{s.globalDate ? `Saldo registrado em ${date(s.globalDate)}` : snap.space.name}</p>
        <h1>Visão geral</h1>
      </div>
      <div className="tray hero__tray">
        <dl className={`surface free${short ? ' free--bad' : ''}`}>
          <div className="free__head">
            <dt>Disponível</dt>
            {global !== null && global > 0 && <dd>{percentText(s.allocatedMinor, global)} separado</dd>}
          </div>
          <dd className="free__amount">{money(s.availableMinor)}</dd>
          <dd className="free__state">
            {short ? 'Separado além do saldo global' : global === null ? 'Defina o saldo global primeiro' : 'Livre para separar'}
          </dd>
        </dl>
        <HeroActions />
      </div>
    </div>
  );
}

type Shown = 'all' | Ownership;

/** The goals, then whatever else shares their grid. */
function Goals({ shown, children }: { shown: Shown; children: ReactNode }) {
  const { snap } = useApp();
  const { money } = useFormat();
  const live = snap.piggies.filter((p) => p.status === 'active' && (shown === 'all' || p.ownership === shown));
  const open = live.filter((p) => !p.goal.completed)
    // What the household shares comes first, then what only this person sees.
    .sort((a, b) => Number(a.ownership === 'personal') - Number(b.ownership === 'personal') || byUrgency(a, b));
  const done = live.filter((p) => p.goal.completed).sort(byUrgency);
  const needsGlobal = useNeedsGlobal();
  const canCreate = !snap.me.readOnly
    && (snap.me.permissions.includes('createPersonal') || snap.me.permissions.includes('createShared'));
  const household = snap.space.kind === 'household';
  // A space opened for support is seen as its owner sees it, so "yours" would be wrong there.
  const privacy = !household || !live.some((p) => p.ownership === 'personal') ? null
    : snap.me.readOnly ? 'Os pessoais são de quem liberou esta visão.'
    : 'Nos marcados “Só você”, as outras pessoas veem apenas o total separado.';

  return (
    <section className="goals" aria-labelledby="home-goals">
      <div className="goals__head">
        <h2 id="home-goals">Metas</h2>
        {privacy && <p>{privacy}</p>}
        <Link to="/piggy-banks" className="more">Todos os cofrinhos<ArrowRight aria-hidden="true" /></Link>
      </div>

      {live.length === 0 && (
        <div className="surface">
          <Empty title="Nenhum cofrinho aqui ainda" detail="Crie um para cada meta para a qual quer guardar dinheiro.">
            {canCreate && <ActionButton action={{ type: 'piggy-new' }} primary={!needsGlobal}>Criar cofrinho</ActionButton>}
          </Empty>
        </div>
      )}
      {live.length > 0 && open.length === 0 && <p className="surface goals__note">Nenhuma meta em andamento.</p>}

      <div className="cards">
        {open.map((p) => <PiggyCard key={p.id} piggy={p} />)}
        {children}
      </div>

      {done.length > 0 && (
        <div className="surface done">
          <h3>Concluídas</h3>
          <ul className="done-list">
            {done.map((p) => (
              <li key={p.id}>
                <CircleCheck aria-hidden="true" />
                <div>
                  <Link to={`/piggy-banks/${p.id}`} className="quiet-link">{p.name}</Link>
                  {household && <small>{p.ownership === 'shared' ? 'Da casa' : snap.me.readOnly ? 'Pessoal' : 'Só você'}</small>}
                </div>
                <strong>{money(p.goal.savedMinor)}</strong>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export function Dashboard() {
  const { snap, open } = useApp();
  const { money } = useFormat();
  const [shown, setShown] = useState<Shown>('all');
  const short = -snap.summary.availableMinor;
  const plan = snap.notices.find((n) => n.href === '/plan');
  const household = snap.space.kind === 'household';
  const canCreate = !snap.me.readOnly
    && (snap.me.permissions.includes('createPersonal') || snap.me.permissions.includes('createShared'));
  useTitle('Visão geral');

  return (
    <div className="overview">
      <Hero />

      <div className="overview__filter">
        {household && (
          <Segmented label="Metas mostradas" value={shown} onChange={(v) => withTransition(() => setShown(v), 'fade')}
            options={[['all', 'Todas'], ['shared', 'Da casa'], ['personal', snap.me.readOnly ? 'Pessoais' : 'Só você']]} />
        )}
        {canCreate && (
          <button type="button" className="orb" aria-label="Criar cofrinho" title="Criar cofrinho" onClick={() => open({ type: 'piggy-new' })}>
            <PiggyBank aria-hidden="true" />
          </button>
        )}
      </div>

      <aside className="overview__side" aria-label="Semana e movimentações"><WeekAndRecent /></aside>

      {(plan || short > 0) && (
        <div className="overview__notices">
          {plan && (
            <Link to="/plan" className="plan-line">
              <CalendarCheck aria-hidden="true" />
              <strong>{plan.title}</strong>
              <ArrowRight aria-hidden="true" />
            </Link>
          )}
          {short > 0 && (
            <Alert tone="critical">
              <strong>Os cofrinhos têm {money(short)} a mais que o saldo global.</strong>{' '}
              Retire dinheiro de um cofrinho ou atualize o saldo global.
            </Alert>
          )}
        </div>
      )}

      <div className="overview__main">
        <Goals shown={shown}><StatCards /></Goals>
      </div>

      <div className="overview__money"><MoneyCard /></div>

      <Dock />
    </div>
  );
}
