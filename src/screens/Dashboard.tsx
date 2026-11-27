import { ArrowLeftRight, ArrowRight, CalendarCheck, ChevronDown, CircleCheck, Landmark, PiggyBank, Plus, RefreshCw } from 'lucide-react';
import { percentText, sum } from '../../shared/money.ts';
import { SOURCE_TYPES, type Piggy } from '../../shared/types.ts';
import { ActionButton, useQuickActions } from '../components/actions.tsx';
import { PiggyCard } from '../components/cards.tsx';
import { Alert } from '../components/form.tsx';
import { Empty, Glyph, PageHeader, Panel, Popover, SOURCE_GLYPHS } from '../components/ui.tsx';
import { useApp, useFormat } from '../lib/app.tsx';
import { Link } from '../lib/router.tsx';

/** How many sources are named here; the rest are added up in one row. */
const NAMED_SOURCES = 5;
const RANK = { high: 0, medium: 1, low: 2 };

/** Higher priority first, then the nearer date; a goal without a date comes after the dated ones. */
const byUrgency = (a: Piggy, b: Piggy) => RANK[a.priority] - RANK[b.priority]
  || (a.targetDate ?? '9999').localeCompare(b.targetDate ?? '9999')
  || a.name.localeCompare(b.name, 'pt');

const More = ({ to, children }: { to: string; children: string }) => (
  <Link to={to} className="more">{children}<ArrowRight aria-hidden="true" /></Link>
);

type QuickAction = ReturnType<typeof useQuickActions>[number];

/** Before anything can be set aside, the space needs its global balance. */
function useNeedsGlobal() {
  const { snap } = useApp();
  return snap.summary.globalMinor === null && !snap.me.readOnly && snap.me.permissions.includes('updateGlobal');
}

/**
 * The actions people start from here; only those that can run are shown, and the
 * next possible step leads. Phones reach the same ones through the bar at the bottom.
 */
function HeaderActions() {
  const { snap } = useApp();
  const needsGlobal = useNeedsGlobal();
  const actions = useQuickActions();
  const [piggy, allocate, source, transfer, global] = actions as [QuickAction, QuickAction, QuickAction, QuickAction, QuickAction];
  // An empty list of goals offers to create the first one, so the header does not repeat it.
  const hasGoals = snap.piggies.some((p) => p.status === 'active');
  const balances = [source, global].filter((a) => a.blocked === null && !(needsGlobal && a === global));
  const button = (a: QuickAction, Icon: typeof Plus, primary = false, label = a.label) => a.blocked === null && (
    <button type="button" className={`btn${primary ? ' btn--primary' : ''}`} onClick={a.run}>
      <Icon aria-hidden="true" />{label}
    </button>
  );
  // Someone who may only read is not shown a row of dead buttons.
  if (actions.every((a) => a.blocked !== null)) return null;
  return (
    <div className={`home-actions${needsGlobal ? ' home-actions--setup' : ''}`} role="group" aria-label="Ações rápidas">
      {needsGlobal ? button(global, global.icon as typeof Plus, true, 'Definir saldo global') : button(allocate, Plus, true)}
      {!needsGlobal && button(transfer, ArrowLeftRight)}
      {hasGoals && button(piggy, PiggyBank)}
      {balances.length > 0 && (
        <Popover className="btn" label="Atualizar saldos"
          button={<><RefreshCw aria-hidden="true" />Atualizar saldos<ChevronDown aria-hidden="true" /></>}>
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

/** What is free, what is set aside and the total they come from. */
function Balances() {
  const { snap, open } = useApp();
  const { money, date } = useFormat();
  const s = snap.summary;
  const global = s.globalMinor;
  const short = s.availableMinor < 0;
  const canSetGlobal = snap.me.permissions.includes('updateGlobal');
  return (
    <dl className="balances">
      <div className={`balance balance--available${short ? ' balance--bad' : ''}`}>
        <dt>Disponível</dt>
        <dd>{money(s.availableMinor)}</dd>
        <dd className={`balance__note${short || global === null ? '' : ' balance__note--extra'}`}>
          {short ? 'Separado além do saldo global' : global === null ? 'Defina o saldo global primeiro' : 'Livre para separar'}
        </dd>
      </div>
      <div className="balance">
        <dt>Separado</dt>
        <dd>{money(s.allocatedMinor)}</dd>
        {global !== null && global > 0 && (
          <dd className="balance__note balance__note--share">{percentText(s.allocatedMinor, global)} do saldo global</dd>
        )}
        {s.hiddenAllocatedMinor > 0 && (
          <dd className="balance__note">Inclui {money(s.hiddenAllocatedMinor)} em cofrinhos privados de outras pessoas</dd>
        )}
      </div>
      <div className="balance">
        <dt>Saldo global</dt>
        <dd>{global === null ? 'Não definido' : money(global)}</dd>
        <dd className="balance__note">
          {s.globalDate
            ? <span className="balance__date"><span className="balance__long">Registrado em </span>{date(s.globalDate)}</span>
            : <span className="balance__long">O total que pode ser separado</span>}
          {canSetGlobal && (
            <button type="button" className="text-btn" onClick={() => open({ type: 'global' })}>
              {global === null ? 'Definir saldo' : 'Atualizar'}
            </button>
          )}
        </dd>
      </div>
    </dl>
  );
}

function Goals() {
  const { snap } = useApp();
  const { money } = useFormat();
  const live = snap.piggies.filter((p) => p.status === 'active');
  const open = live.filter((p) => !p.goal.completed).sort(byUrgency);
  const done = live.filter((p) => p.goal.completed).sort(byUrgency);
  const needsGlobal = useNeedsGlobal();
  const canCreate = !snap.me.readOnly
    && (snap.me.permissions.includes('createPersonal') || snap.me.permissions.includes('createShared'));
  // A space opened for support is seen as its owner sees it, so "yours" would be wrong there.
  const own = snap.me.readOnly
    ? { title: 'Pessoais', note: 'Cofrinhos pessoais de quem liberou esta visão.' }
    : { title: 'Só você', note: 'Só você vê os nomes e o histórico. As outras pessoas veem apenas o total separado.' };
  const groups = (snap.space.kind === 'household'
    ? [
      { id: 'shared', title: 'Da casa', note: 'Cada uma é vista por quem participa dela.', list: open.filter((p) => p.ownership === 'shared') },
      { id: 'personal', ...own, list: open.filter((p) => p.ownership === 'personal') },
    ]
    : [{ id: 'all', title: '', note: '', list: open }]
  ).filter((g) => g.list.length > 0);

  return (
    <section className="block" aria-labelledby="home-goals">
      <div className="panel__head">
        <h2 id="home-goals">Metas</h2>
        <More to="/piggy-banks">Todos os cofrinhos</More>
      </div>

      {live.length === 0 && (
        <div className="panel">
          <Empty title="Nenhum cofrinho ainda" detail="Crie um para cada meta para a qual quer guardar dinheiro.">
            {canCreate && <ActionButton action={{ type: 'piggy-new' }} primary={!needsGlobal}>Criar cofrinho</ActionButton>}
          </Empty>
        </div>
      )}
      {live.length > 0 && open.length === 0 && <p className="muted">Nenhuma meta em andamento.</p>}

      {groups.map((g) => (
        <div key={g.id} className={`goal-group goal-group--${g.id}`}>
          {g.title && (
            <div className="goal-group__head">
              <h3>{g.title}</h3>
              <p>{g.note}</p>
            </div>
          )}
          <div className="cards">{g.list.map((p) => <PiggyCard key={p.id} piggy={p} grouped={Boolean(g.title)} heading={g.title ? 'h4' : 'h3'} />)}</div>
        </div>
      ))}

      {done.length > 0 && (
        <div className="goal-group">
          <div className="goal-group__head"><h3>Concluídas</h3></div>
          <ul className="done-list">
            {done.map((p) => (
              <li key={p.id}>
                <CircleCheck aria-hidden="true" />
                <div>
                  <Link to={`/piggy-banks/${p.id}`} className="quiet-link">{p.name}</Link>
                  {snap.space.kind === 'household' && <small>{p.ownership === 'shared' ? 'Da casa' : own.title}</small>}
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

/** Where the money is kept, and how that compares with the global balance. */
function Sources() {
  const { snap } = useApp();
  const { money, date } = useFormat();
  const s = snap.summary;
  const active = snap.sources.filter((x) => x.status === 'active');
  const local = active.filter((x) => x.currency === snap.space.currency).sort((a, b) => b.balanceMinor - a.balanceMinor);
  // A single leftover source is named, since a row for "1 other" would save nothing.
  const named = local.length > NAMED_SOURCES + 1 ? local.slice(0, NAMED_SOURCES) : local;
  const rest = local.slice(named.length);
  const difference = s.globalMinor === null ? null : s.globalMinor - s.sourcesMinor;

  return (
    <Panel title="Onde está o dinheiro" action={<More to="/sources">Todas as fontes</More>}>
      {active.length === 0 ? (
        <Empty title="Nenhuma fonte para mostrar" detail="Aqui aparecem as contas, carteiras e o dinheiro em espécie visíveis para você.">
          {!snap.me.readOnly && snap.me.permissions.includes('manageSources')
            && <ActionButton action={{ type: 'source-new' }}>Adicionar fonte</ActionButton>}
        </Empty>
      ) : (
        <>
          <ul className="source-list">
            {named.map((x) => (
              <li key={x.id}>
                <Glyph icon={SOURCE_GLYPHS[x.type]} size="sm" />
                <div>
                  <Link to={`/sources/${x.id}`} className="quiet-link">{x.name}</Link>
                  <small>{SOURCE_TYPES[x.type]} · atualizado em {date(x.updatedOn, 'short')}</small>
                </div>
                <strong>{money(x.balanceMinor, x.currency)}</strong>
              </li>
            ))}
            {rest.length > 0 && (
              <li>
                <Glyph icon={Landmark} size="sm" />
                <div><Link to="/sources" className="quiet-link">Outras {rest.length} fontes</Link></div>
                <strong>{money(sum(rest.map((x) => x.balanceMinor)))}</strong>
              </li>
            )}
            {s.otherCurrencies.map((c) => (
              <li key={c.currency}>
                <Glyph icon={Landmark} size="sm" />
                <div>
                  <Link to="/sources" className="quiet-link">Em {c.currency}</Link>
                  <small>{c.count === 1 ? '1 fonte, somada à parte' : `${c.count} fontes, somadas à parte`}</small>
                </div>
                <strong>{money(c.totalMinor, c.currency)}</strong>
              </li>
            ))}
          </ul>
          {s.sourceCount > 0 && (
            <p className="compare">
              Total em {snap.space.currency}: <strong>{money(s.sourcesMinor)}</strong>.{' '}
              {difference === null ? null : difference === 0
                ? 'É igual ao saldo global.'
                : <>O saldo global está <strong>{money(Math.abs(difference))} {difference > 0 ? 'acima' : 'abaixo'}</strong> desse total.</>}
            </p>
          )}
        </>
      )}
    </Panel>
  );
}

export function Dashboard() {
  const { snap } = useApp();
  const { money } = useFormat();
  const short = -snap.summary.availableMinor;
  const plan = snap.notices.find((n) => n.href === '/plan');

  return (
    <>
      <PageHeader title="Visão geral"><HeaderActions /></PageHeader>

      {plan && (
        <Link to="/plan" className="plan-line">
          <CalendarCheck aria-hidden="true" />
          <strong>{plan.title}</strong>
          <span>Ver distribuição</span>
          <ArrowRight aria-hidden="true" />
        </Link>
      )}

      {short > 0 && (
        <Alert tone="critical">
          <strong>Os cofrinhos têm {money(short)} a mais que o saldo global.</strong>{' '}
          Retire dinheiro de um cofrinho ou atualize o saldo global.
        </Alert>
      )}

      <Balances />
      <Goals />
      <Sources />
    </>
  );
}
