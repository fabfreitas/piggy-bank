import { ArrowLeftRight, ArrowRight, CalendarCheck, CircleCheck, Landmark, PiggyBank, Plus, RefreshCw, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { percentText } from '../../shared/money.ts';
import type { Ownership, Piggy } from '../../shared/types.ts';
import { ActionButton, useQuickActions } from '../components/actions.tsx';
import { PiggyCard } from '../components/cards.tsx';
import { Alert } from '../components/form.tsx';
import { Dock, lastUpdate, MoneyCard, StatCards, WeekAndRecent } from '../components/overview.tsx';
import { Empty, Segmented, useTitle } from '../components/ui.tsx';
import { useApp, useFormat } from '../lib/app.tsx';
import { useMask } from '../lib/privacy.ts';
import { Link } from '../lib/router.tsx';
import { withTransition } from '../lib/transition.ts';

const RANK = { high: 0, medium: 1, low: 2 };

/** Higher priority first, then the nearer date; a goal without a date comes after the dated ones. */
const byUrgency = (a: Piggy, b: Piggy) => RANK[a.priority] - RANK[b.priority]
  || (a.targetDate ?? '9999').localeCompare(b.targetDate ?? '9999')
  || a.name.localeCompare(b.name, 'pt');

type QuickAction = ReturnType<typeof useQuickActions>[number];

/** Before anything can be set aside, the space needs a source that counts. */
function useNeedsSource() {
  const { snap } = useApp();
  return !snap.summary.hasSources && !snap.me.readOnly && snap.me.permissions.includes('manageSources');
}

/** The round buttons under the free amount; only the actions that can run are shown. */
function HeroActions() {
  const { snap, open } = useApp();
  const needsSource = useNeedsSource();
  const actions = useQuickActions();
  const [, allocate, source, transfer] = actions as [QuickAction, QuickAction, QuickAction, QuickAction];
  const button = (a: QuickAction, Icon: LucideIcon, label: string) => a.blocked === null && (
    <button type="button" className="round" onClick={a.run}>
      <span><Icon aria-hidden="true" /></span>{label}
    </button>
  );
  const addSource = needsSource && (
    <button type="button" className="round" onClick={() => open({ type: 'source-new' })}>
      <span><Landmark aria-hidden="true" /></span>Adicionar fonte
    </button>
  );
  // With nothing in the piggy banks either, adding a source is the only next step.
  if (needsSource && snap.summary.allocatedMinor === 0) return <div className="rounds">{addSource}</div>;
  // Someone who may only read is not shown a row of dead buttons.
  if (!needsSource && actions.every((a) => a.blocked !== null)) return null;
  return (
    <div className="rounds" role="group" aria-label="Ações rápidas">
      {button(allocate, Plus, 'Adicionar dinheiro')}
      {button(transfer, ArrowLeftRight, 'Transferir')}
      {needsSource ? addSource : button(source, RefreshCw, 'Atualizar fonte')}
    </div>
  );
}

/** The title and, on a pane of glass, what is free to set aside with the ways to move it. */
function Hero() {
  const { snap } = useApp();
  const { money, date } = useFormat();
  const s = snap.summary;
  const short = s.availableMinor < 0;
  const updatedOn = lastUpdate(snap.sources.filter((x) => x.status === 'active' && x.currency === snap.space.currency));
  return (
    <div className="hero">
      <div className="hero__title">
        <p>{updatedOn ? `Fontes atualizadas em ${date(updatedOn)}` : snap.space.name}</p>
        <h1>Visão geral</h1>
      </div>
      <div className="tray hero__tray">
        <dl className={`surface free${short ? ' free--bad' : ''}`}>
          <div className="free__head">
            <dt>Disponível</dt>
            {s.sourcesMinor > 0 && <dd>{percentText(s.allocatedMinor, s.sourcesMinor)} separado</dd>}
          </div>
          <dd className="free__amount">{money(s.availableMinor)}</dd>
          <dd className="free__state">
            {short ? 'Separado além do total nas fontes' : !s.hasSources ? 'Adicione uma fonte primeiro' : 'Livre para separar'}
          </dd>
        </dl>
        <HeroActions />
      </div>
    </div>
  );
}

/**
 * For a space that had a hand-typed global balance: shows it next to what the
 * sources add up to, until the two agree or the person puts the notice away.
 * Only this browser remembers that; nothing is written.
 */
function PreviousGlobal() {
  const { snap, user } = useApp();
  const { money, date } = useFormat();
  const key = `piggy.previous-global-dismissed.${user.id}.${snap.space.id}`;
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(key) !== null);
  const { previousGlobal: previous, sourcesMinor } = snap.summary;
  if (dismissed || !previous || previous.balanceMinor === sourcesMinor) return null;
  return (
    <Alert tone="info">
      <p>
        <strong>O disponível agora vem das fontes.</strong>{' '}
        O saldo global era {money(previous.balanceMinor)} em {date(previous.date)}; as fontes somam{' '}
        {money(sourcesMinor)}. Confira se falta alguma ou se há saldo antigo.
      </p>
      <div className="alert__actions">
        <Link to="/sources" className="text-btn">Ver fontes</Link>
        <button type="button" className="text-btn" onClick={() => {
          localStorage.setItem(key, '1');
          setDismissed(true);
        }}>Dispensar aviso</button>
      </div>
    </Alert>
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
  const needsSource = useNeedsSource();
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
            {canCreate && <ActionButton action={{ type: 'piggy-new' }} primary={!needsSource}>Criar cofrinho</ActionButton>}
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
  const mask = useMask();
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

      {/* Left empty, it takes no room. */}
      <div className="overview__notices">
        {plan && (
          <Link to="/plan" className="plan-line">
            <CalendarCheck aria-hidden="true" />
            <strong>{mask(plan.title)}</strong>
            <ArrowRight aria-hidden="true" />
          </Link>
        )}
        {short > 0 && (
          <Alert tone="critical">
            <strong>Os cofrinhos têm {money(short)} a mais que o total nas fontes.</strong>{' '}
            Retire dinheiro de um cofrinho ou <Link to="/sources" className="text-btn">atualize as fontes</Link>.
          </Alert>
        )}
        <PreviousGlobal />
      </div>

      <div className="overview__main">
        <Goals shown={shown}><StatCards /></Goals>
      </div>

      <div className="overview__money"><MoneyCard /></div>

      <Dock />
    </div>
  );
}
