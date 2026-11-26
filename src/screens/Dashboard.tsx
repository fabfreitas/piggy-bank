import { ArrowRight, Landmark, PiggyBank, Target, Wallet } from 'lucide-react';
import { percentText } from '../../shared/money.ts';
import { SOURCE_TYPES } from '../../shared/types.ts';
import { ActionButton, useQuickActions } from '../components/actions.tsx';
import { Activity, PiggyCard } from '../components/cards.tsx';
import { Allocation } from '../components/charts.tsx';
import { Alert } from '../components/form.tsx';
import { Empty, Glyph, PageHeader, Panel, SOURCE_GLYPHS } from '../components/ui.tsx';
import { useApp, useFormat } from '../lib/app.tsx';
import { Link } from '../lib/router.tsx';

const More = ({ to, children }: { to: string; children: string }) => (
  <Link to={to} className="more">{children}<ArrowRight aria-hidden="true" /></Link>
);

export function Dashboard() {
  const { snap, open } = useApp();
  const { money, date } = useFormat();
  const actions = useQuickActions();
  const s = snap.summary;
  const global = s.globalMinor;
  const active = snap.piggies.filter((p) => p.status === 'active');
  const rank = { high: 0, medium: 1, low: 2 };
  const shown = [...active].sort((a, b) => rank[a.priority] - rank[b.priority] || b.balanceMinor - a.balanceMinor).slice(0, 6);
  const sources = snap.sources.filter((x) => x.status === 'active').sort((a, b) => b.balanceMinor - a.balanceMinor);
  const recent = snap.ledger.filter((e) => e.amountMinor !== null && e.kind !== 'source.created').slice(0, 7);
  const difference = global === null ? 0 : global - s.sourcesMinor;
  const plan = snap.notices.find((n) => n.href === '/plan');
  const canSetGlobal = snap.me.permissions.includes('updateGlobal');

  return (
    <>
      <PageHeader title="Visão geral" intro={`${snap.space.name} · valores em ${snap.space.currency}`} />

      {plan && (
        <Alert tone="info">
          <strong>{plan.title}.</strong> {plan.detail} <Link to="/plan">Ver a distribuição sugerida</Link>
        </Alert>
      )}

      {s.availableMinor < 0 && (
        <Alert tone="critical">
          <strong>Os cofrinhos têm {money(-s.availableMinor)} a mais que o saldo global.</strong>{' '}
          Retire dinheiro de um cofrinho ou atualize o saldo global.
        </Alert>
      )}

      <dl className="metrics">
        <div className="metric metric--global">
          <dt><Wallet aria-hidden="true" />Saldo global</dt>
          <dd>{global === null ? 'Não definido' : money(global)}</dd>
          <p>
            {s.globalDate ? `Registrado em ${date(s.globalDate)}` : 'O total que você pode alocar'}
            {canSetGlobal && (
              <button type="button" className="text-btn" onClick={() => open({ type: 'global' })}>
                {global === null ? 'Definir saldo' : 'Atualizar'}
              </button>
            )}
          </p>
        </div>
        <div className="metric metric--allocated">
          <dt><Target aria-hidden="true" />Total alocado</dt>
          <dd>{money(s.allocatedMinor)}</dd>
          <p>
            {global ? `${percentText(s.allocatedMinor, global)} do saldo global` : `Em ${active.length} cofrinhos`}
            {s.hiddenAllocatedMinor > 0 && <span>Inclui {money(s.hiddenAllocatedMinor)} em cofrinhos privados de outras pessoas</span>}
          </p>
        </div>
        <div className={`metric metric--available${s.availableMinor < 0 ? ' metric--bad' : ''}`}>
          <dt><PiggyBank aria-hidden="true" />Saldo disponível</dt>
          <dd>{money(s.availableMinor)}</dd>
          <p>{s.availableMinor < 0 ? 'Alocado além do saldo global' : 'Ainda sem meta definida'}</p>
        </div>
        <div className="metric metric--sources">
          <dt><Landmark aria-hidden="true" />Total nas fontes</dt>
          <dd>{money(s.sourcesMinor)}</dd>
          <p>
            {s.sourceCount} {s.sourceCount === 1 ? 'fonte visível' : 'fontes visíveis'} para você
            {s.otherCurrencies.map((c) => <span key={c.currency}>Mais {money(c.totalMinor, c.currency)}</span>)}
          </p>
        </div>
      </dl>

      <div className="quick" role="group" aria-label="Ações rápidas">
        {actions.map((a) => (
          <button key={a.id} type="button" disabled={a.blocked !== null} title={a.blocked ?? undefined} onClick={a.run}>
            <a.icon aria-hidden="true" />
            <span>{a.label}</span>
          </button>
        ))}
      </div>

      <div className="columns">
        <Panel title="Alocação" className="span-5">
          {global === null ? (
            <Empty title="Ainda sem saldo global" detail="Defina-o para ver quanto está alocado e quanto sobra.">
              {canSetGlobal && <ActionButton action={{ type: 'global' }} primary>Definir saldo global</ActionButton>}
            </Empty>
          ) : (
            <>
              <Allocation allocated={s.allocatedMinor} global={global} />
              {s.sourceCount > 0 && (
                <p className="compare">
                  {difference === 0
                    ? 'A soma das fontes é igual ao saldo global.'
                    : <>O saldo global está <strong>{money(Math.abs(difference))} {difference > 0 ? 'acima' : 'abaixo'}</strong> dos {money(s.sourcesMinor)} das suas fontes.</>}
                </p>
              )}
            </>
          )}
        </Panel>

        <Panel title="Atividade recente" className="span-7" action={<More to="/transactions">Todas as movimentações</More>}>
          <Activity entries={recent} />
        </Panel>
      </div>

      <section className="block" aria-labelledby="dash-piggies">
        <div className="panel__head">
          <h2 id="dash-piggies">Cofrinhos</h2>
          <More to="/piggy-banks">Todos os cofrinhos</More>
        </div>
        {shown.length ? (
          <div className="cards">{shown.map((p) => <PiggyCard key={p.id} piggy={p} />)}</div>
        ) : (
          <div className="panel">
            <Empty title="Nenhum cofrinho ainda" detail="Crie um para cada meta para a qual quer guardar dinheiro.">
              {actions[0]!.blocked === null && <ActionButton action={{ type: 'piggy-new' }} primary>Criar cofrinho</ActionButton>}
            </Empty>
          </div>
        )}
      </section>

      <Panel title="Fontes financeiras" action={<More to="/sources">Todas as fontes</More>}>
        {sources.length ? (
          <ul className="source-grid">
            {sources.map((x) => (
              <li key={x.id}>
                <Glyph icon={SOURCE_GLYPHS[x.type]} size="sm" />
                <div>
                  <Link to={`/sources/${x.id}`} className="quiet-link">{x.name}</Link>
                  <small>{[x.institution !== x.name && x.institution, SOURCE_TYPES[x.type]].filter(Boolean).join(' · ')}</small>
                </div>
                <div>
                  <strong>{money(x.balanceMinor, x.currency)}</strong>
                  <small>Atualizado em {date(x.updatedOn, 'short')}</small>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <Empty title="Nenhuma fonte para mostrar" detail="Adicione as contas, carteiras e o dinheiro em espécie onde seu dinheiro está.">
            {snap.me.permissions.includes('manageSources') && <ActionButton action={{ type: 'source-new' }}>Adicionar fonte</ActionButton>}
          </Empty>
        )}
      </Panel>
    </>
  );
}
