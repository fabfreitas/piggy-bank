import { Archive, ArchiveRestore, ArrowLeft, PenLine, Plus, RefreshCw, Search } from 'lucide-react';
import { percentText, sum } from '../../shared/money.ts';
import { SOURCE_TYPES, type SourceType } from '../../shared/types.ts';
import { ActionButton } from '../components/actions.tsx';
import { Activity } from '../components/cards.tsx';
import { BarList, StepChart } from '../components/charts.tsx';
import { options } from '../components/form.tsx';
import { Empty, Glyph, OwnershipBadge, PageHeader, Panel, SOURCE_GLYPHS } from '../components/ui.tsx';
import { useApp, useFormat } from '../lib/app.tsx';
import { useMask } from '../lib/privacy.ts';
import { Link } from '../lib/router.tsx';
import { useStored } from '../lib/stored.ts';

export function Sources() {
  const { snap, open } = useApp();
  const { money, date } = useFormat();
  const [{ query, type, status }, filter] = useStored('sources', {
    query: '', type: '', status: 'active' as 'active' | 'archived' | 'all',
  });
  const needle = query.trim().toLowerCase();
  const shown = snap.sources.filter((s) =>
    (!needle || `${s.name} ${s.institution} ${s.description}`.toLowerCase().includes(needle)) &&
    (!type || s.type === type) && (status === 'all' || s.status === status));
  const { summary } = snap;
  const own = snap.sources.filter((s) => s.status === 'active' && s.currency === snap.space.currency);
  const byType = (Object.keys(SOURCE_TYPES) as SourceType[])
    .map((t) => ({ t, total: sum(own.filter((s) => s.type === t).map((s) => s.balanceMinor)) }))
    .filter((x) => x.total > 0).sort((a, b) => b.total - a.total);
  const household = snap.space.kind === 'household';
  const bars = byType.map((x) => ({ label: SOURCE_TYPES[x.t] as string, value: x.total }));
  if (summary.hiddenSourcesMinor > 0) bars.push({ label: 'Fontes que você não vê', value: summary.hiddenSourcesMinor });

  return (
    <>
      <PageHeader title="Fontes financeiras"
        intro={`Onde o dinheiro está. A soma das fontes ativas em ${snap.space.currency}, menos o que está nos cofrinhos, é o disponível.`}>
        {snap.me.permissions.includes('manageSources') && (
          <ActionButton action={{ type: 'source-new' }} primary><Plus aria-hidden="true" />Adicionar fonte</ActionButton>
        )}
      </PageHeader>

      <div className="columns">
        <Panel title="Total nas fontes" className="span-5">
          <p className="figure">{money(summary.sourcesMinor)}</p>
          {summary.hiddenSourcesMinor > 0 && <p>Inclui <strong>{money(summary.hiddenSourcesMinor)}</strong> em fontes que você não vê.</p>}
          {summary.otherCurrencies.map((c) => (
            <p key={c.currency}>Fora do total: <strong>{money(c.totalMinor, c.currency)}</strong> em {c.count} {c.count === 1 ? 'fonte' : 'fontes'} em {c.currency}, sem conversão.</p>
          ))}
          <dl className="facts">
            <div><dt>Separado nos cofrinhos</dt><dd>{money(summary.allocatedMinor)}</dd></div>
            <div><dt>Disponível</dt><dd className={summary.availableMinor < 0 ? 'tone-out' : undefined}>{money(summary.availableMinor)}</dd></div>
          </dl>
        </Panel>
        <Panel title="Por tipo de fonte" className="span-7">
          <BarList rows={bars.map((r) => ({
            ...r, display: `${money(r.value)} · ${percentText(r.value, summary.sourcesMinor)}`,
          }))} />
        </Panel>
      </div>

      <div className="filters">
        <label className="search">
          <Search aria-hidden="true" />
          <input type="search" placeholder="Buscar por nome ou instituição" aria-label="Buscar fontes" value={query} onChange={(e) => filter({ query: e.target.value })} />
        </label>
        <select aria-label="Tipo de fonte" value={type} onChange={(e) => filter({ type: e.target.value })}>
          <option value="">Todos os tipos</option>
          {options(SOURCE_TYPES)}
        </select>
        <select aria-label="Situação" value={status} onChange={(e) => filter({ status: e.target.value as typeof status })}>
          <option value="active">Ativas</option>
          <option value="archived">Arquivadas</option>
          <option value="all">Todas as situações</option>
        </select>
      </div>

      <div className="panel panel--flush">
        {shown.length ? (
          <table className="table table--stack">
            <thead>
              <tr><th>Fonte</th><th>Tipo</th>{household && <th>Quem vê</th>}<th>Última atualização</th><th className="num">Saldo</th><th><span className="sr-only">Ações</span></th></tr>
            </thead>
            <tbody>
              {shown.map((s) => (
                <tr key={s.id}>
                  <td data-label="Fonte" className="cell-main">
                    <Glyph icon={SOURCE_GLYPHS[s.type]} size="sm" />
                    <div>
                      <Link to={`/sources/${s.id}`} className="quiet-link">{s.name}</Link>
                      <small>{s.institution}{s.status === 'archived' && ' · Arquivada'}</small>
                    </div>
                  </td>
                  <td data-label="Tipo">{SOURCE_TYPES[s.type]}</td>
                  {household && <td data-label="Quem vê"><OwnershipBadge ownership={s.visibility} /></td>}
                  <td data-label="Última atualização">{date(s.updatedOn)}</td>
                  <td data-label="Saldo" className="num"><strong>{money(s.balanceMinor, s.currency)}</strong></td>
                  <td className="cell-action">
                    {s.canManage && s.status === 'active' && (
                      <button type="button" className="btn btn--sm" aria-label={`Atualizar o saldo de ${s.name}`}
                        onClick={() => open({ type: 'source-balance', sourceId: s.id })}>
                        <RefreshCw aria-hidden="true" />Atualizar
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty
            title={snap.sources.length ? 'Nenhuma fonte corresponde' : 'Nenhuma fonte ainda'}
            detail={snap.sources.length ? 'Mude a busca ou os filtros.' : 'Adicione as contas, carteiras e o dinheiro em espécie onde seu dinheiro está.'}
          />
        )}
      </div>
    </>
  );
}

export function SourceDetail({ id }: { id: string }) {
  const { snap, command, open, toast } = useApp();
  const { money, date } = useFormat();
  const mask = useMask();
  const source = snap.sources.find((s) => s.id === id);
  if (!source) {
    return (
      <div className="panel">
        <Empty title="Fonte não encontrada" detail="Ela não está neste espaço, ou você não tem acesso.">
          <Link to="/sources" className="btn">Ver fontes</Link>
        </Empty>
      </div>
    );
  }
  const days = new Map(source.history.map((p) => [p.date, p.balanceMinor]));
  if (source.history[source.history.length - 1]!.date < snap.me.today) days.set(snap.me.today, source.balanceMinor);
  const active = source.status === 'active';
  // Archiving asks first only when it would leave the piggy banks holding more than the sources.
  const leavesShort = source.currency === snap.space.currency && source.balanceMinor > 0
    && source.balanceMinor > snap.summary.availableMinor;
  const toggle = () => {
    if (active && leavesShort) return open({ type: 'source-archive', sourceId: id });
    command(active ? 'source.archive' : 'source.restore', { sourceId: id },
      `${source.name}: fonte ${active ? 'arquivada' : 'reativada'}`).catch((e) => toast(e.message));
  };
  const facts: [string, string][] = [
    ['Instituição', source.institution || 'Não informada'],
    ['Tipo', SOURCE_TYPES[source.type]],
    ['Moeda', source.currency],
    ['Situação', active ? 'Ativa' : 'Arquivada'],
    ['Última atualização', date(source.updatedOn)],
    ['Adicionada por', source.ownerName],
    ['Quem vê', source.visibility === 'shared' ? 'Membros que veem fontes' : `Só ${source.ownerName}`],
  ];
  return (
    <>
      <Link to="/sources" className="back"><ArrowLeft aria-hidden="true" />Fontes financeiras</Link>
      <PageHeader title={source.name} intro={mask(source.description) || undefined}>
        {source.canManage && (
          <>
            {active && <ActionButton action={{ type: 'source-balance', sourceId: id }} primary><RefreshCw aria-hidden="true" />Atualizar saldo</ActionButton>}
            <ActionButton action={{ type: 'source-edit', sourceId: id }}><PenLine aria-hidden="true" />Editar</ActionButton>
            <button type="button" className="btn" onClick={toggle}>
              {active ? <><Archive aria-hidden="true" />Arquivar</> : <><ArchiveRestore aria-hidden="true" />Reativar</>}
            </button>
          </>
        )}
      </PageHeader>

      <div className="columns">
        <section className="panel span-5 hero-card" aria-label="Saldo atual">
          <div className="hero-card__top">
            <Glyph icon={SOURCE_GLYPHS[source.type]} size="lg" />
            <OwnershipBadge ownership={source.visibility} />
          </div>
          <p className="hero-card__amount">{money(source.balanceMinor, source.currency)}</p>
          <dl className="facts">
            {facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
          </dl>
          {source.notes && <p className="notes">{mask(source.notes)}</p>}
        </section>
        <Panel title="Histórico de saldo" className="span-7">
          <StepChart label={`Saldo de ${source.name} ao longo do tempo`} currency={source.currency} dates={[...days.keys()]}
            series={[{ key: 'balance', label: 'Saldo', tone: 'allocated', values: [...days.values()] }]} />
        </Panel>
      </div>

      <Panel title="Registro de alterações">
        <Activity entries={snap.ledger.filter((e) => e.sourceId === id)} />
      </Panel>
    </>
  );
}
