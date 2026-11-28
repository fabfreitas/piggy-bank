import { ArrowDownWideNarrow, ArrowUpNarrowWide, ChevronDown, LayoutGrid, List, Plus, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { percentText, sum } from '../../shared/money.ts';
import { CATEGORIES, PRIORITIES, type Piggy, type Priority } from '../../shared/types.ts';
import { ActionButton } from '../components/actions.tsx';
import { PiggyCard } from '../components/cards.tsx';
import { options } from '../components/form.tsx';
import {
  Empty, Glyph, OwnershipBadge, PaceBadge, PACES, PaceNote, PageHeader, PIGGY_GLYPHS, Progress, Segmented,
} from '../components/ui.tsx';
import { useApp, useFormat } from '../lib/app.tsx';
import { Link } from '../lib/router.tsx';
import { LAST_LIST, useStored } from '../lib/stored.ts';
import { withTransition } from '../lib/transition.ts';

const SORTS = {
  amount: 'valor', target: 'meta', targetDate: 'data da meta', progress: 'progresso', created: 'data de criação',
  priority: 'prioridade', name: 'nome',
} as const;
type Sort = keyof typeof SORTS;

const rank = { low: 0, medium: 1, high: 2 };
/** Sorts that read best from the first onwards; the others start with the largest or newest. */
const ASCENDING_FIRST: Sort[] = ['targetDate', 'name'];
/** A null has nothing to compare and goes last in either direction. */
const sortValue: Record<Sort, (p: Piggy) => number | string | null> = {
  amount: (p) => p.balanceMinor,
  target: (p) => p.targetMinor,
  targetDate: (p) => p.targetDate,
  progress: (p) => (p.targetMinor ? p.goal.savedMinor / p.targetMinor : null),
  created: (p) => p.createdAt,
  priority: (p) => rank[p.priority],
  name: (p) => p.name.toLocaleLowerCase('pt'),
};

const NO_FILTERS = {
  query: '',
  category: '',
  ownership: 'all' as 'all' | 'personal' | 'shared',
  status: 'active' as 'active' | 'completed' | 'archived' | 'all',
  priority: '' as '' | Priority,
  pace: '' as '' | keyof typeof PACES,
};

function PiggyTable({ piggies }: { piggies: Piggy[] }) {
  const { money, date } = useFormat();
  return (
    <div className="panel panel--flush">
      <table className="table table--stack">
        <thead>
          <tr><th>Cofrinho</th><th>Progresso</th><th>Data da meta</th><th>Prioridade</th><th className="num">Alocado</th></tr>
        </thead>
        <tbody>
          {piggies.map((p) => (
            <tr key={p.id}>
              <td data-label="Cofrinho" className="cell-main">
                <Glyph icon={PIGGY_GLYPHS[p.icon]} size="sm" />
                <div>
                  <Link to={`/piggy-banks/${p.id}`} className="quiet-link">{p.name}</Link>
                  <small>
                    {CATEGORIES[p.category]}
                    {p.objective === 'installment' && ' · Parcelamento'}
                    {p.goal.completed && (p.objective === 'installment' ? ' · Quitado' : ' · Concluído')}
                    {p.status === 'archived' && ' · Arquivado'}
                  </small>
                  <OwnershipBadge ownership={p.ownership} />
                </div>
              </td>
              <td data-label="Progresso">
                {p.targetMinor ? (
                  <div className="cell-pace">
                    <div className="cell-progress">
                      <Progress value={p.goal.savedMinor} target={p.targetMinor} label={`Progresso de ${p.name}`} />
                      <span>{percentText(p.goal.savedMinor, p.targetMinor)}</span>
                    </div>
                    <span className="muted small">
                      {p.objective === 'installment' && !p.goal.completed
                        ? `falta pagar ${money(p.goal.remainingMinor!)} de ${money(p.targetMinor)}`
                        : `de ${money(p.targetMinor)}`}
                    </span>
                  </div>
                ) : <span className="muted">Sem meta</span>}
              </td>
              <td data-label="Data da meta">
                <div className="cell-pace">
                  {p.targetDate ? <span>{date(p.targetDate)}</span> : <span className="muted">Sem data</span>}
                  <PaceBadge goal={p.goal} />
                  <PaceNote goal={p.goal} />
                </div>
              </td>
              <td data-label="Prioridade">{PRIORITIES[p.priority]}</td>
              <td data-label="Alocado" className="num"><strong>{money(p.balanceMinor)}</strong></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Piggies({ sharedOnly }: { sharedOnly: boolean }) {
  const { snap } = useApp();
  const { money } = useFormat();
  const [view, setView] = useState<'grid' | 'list'>(() => (localStorage.getItem('piggy.view') === 'list' ? 'list' : 'grid'));
  const [state, change] = useStored(sharedOnly ? 'shared' : 'piggies', {
    ...NO_FILTERS, sort: 'amount' as Sort, descending: true,
  });
  const { query, category, ownership, status, priority, pace, sort, descending } = state;
  // Only phones fold the filters away, and they start closed on each visit.
  const [filtersOpen, setFiltersOpen] = useState(false);

  useEffect(() => {
    sessionStorage.setItem(LAST_LIST, sharedOnly ? '/shared' : '/piggy-banks');
  }, [sharedOnly]);

  const scope = snap.piggies.filter((p) => !sharedOnly || p.ownership === 'shared');
  const needle = query.trim().toLocaleLowerCase('pt');
  const shown = scope
    .filter((p) =>
      (!needle || `${p.name} ${p.description}`.toLocaleLowerCase('pt').includes(needle)) &&
      (!category || p.category === category) &&
      (sharedOnly || ownership === 'all' || p.ownership === ownership) &&
      (!priority || p.priority === priority) &&
      (!pace || p.goal.pace === pace) &&
      (status === 'all' || (status === 'completed' ? p.goal.completed : p.status === status)))
    .sort((a, b) => {
      const x = sortValue[sort](a);
      const y = sortValue[sort](b);
      const byName = a.name.localeCompare(b.name, 'pt');
      if (x === null || y === null) return x === y ? byName : x === null ? 1 : -1;
      const order = x < y ? -1 : x > y ? 1 : byName;
      return descending ? -order : order;
    });

  const canCreate = snap.me.permissions.includes(sharedOnly ? 'createShared' : 'createPersonal')
    || (!sharedOnly && snap.me.permissions.includes('createShared'));
  const showCreate = canCreate && !(sharedOnly && snap.space.kind === 'personal');
  const applied = (Object.keys(NO_FILTERS) as (keyof typeof NO_FILTERS)[]).filter((k) => state[k] !== NO_FILTERS[k]);
  const filtered = applied.length > 0;
  // The search stays in sight, so the closed filters only count the others.
  const folded = applied.filter((k) => k !== 'query').length;

  return (
    <>
      <PageHeader
        title={sharedOnly ? 'Cofrinhos compartilhados' : 'Cofrinhos'}
        intro={`${shown.length} ${shown.length === 1 ? 'exibido' : 'exibidos'}, com ${money(sum(shown.map((p) => p.balanceMinor)))}`}
      >
        {showCreate && (
          <ActionButton action={{ type: 'piggy-new', ownership: sharedOnly ? 'shared' : 'personal' }} primary>
            <Plus aria-hidden="true" />Criar cofrinho
          </ActionButton>
        )}
      </PageHeader>

      {sharedOnly && snap.space.kind === 'personal' ? (
        <div className="panel">
          <Empty title="Este é o seu espaço pessoal" detail="Cofrinhos compartilhados ficam em um espaço familiar. Escolha um no topo da tela, ou crie um.">
            <ActionButton action={{ type: 'space-new' }}>Criar espaço familiar</ActionButton>
          </Empty>
        </div>
      ) : (
        <>
          <div className="filters">
            <label className="search">
              <Search aria-hidden="true" />
              <input type="search" placeholder="Buscar por nome" aria-label="Buscar cofrinhos" value={query} onChange={(e) => change({ query: e.target.value })} />
            </label>
            <button type="button" className="text-btn filters__toggle" aria-expanded={filtersOpen} aria-controls="piggy-filters"
              onClick={() => setFiltersOpen(!filtersOpen)}>
              Filtros
              {folded > 0 && <span className="filters__count">{folded}<span className="sr-only"> em uso</span></span>}
              <ChevronDown className="filters__chevron" aria-hidden="true" />
            </button>
            <div id="piggy-filters" className={`filters__body${filtersOpen ? ' filters__body--open' : ''}`}>
              <select aria-label="Categoria" value={category} onChange={(e) => change({ category: e.target.value })}>
                <option value="">Todas as categorias</option>
                {options(CATEGORIES)}
              </select>
              {!sharedOnly && (
                <select aria-label="Tipo" value={ownership} onChange={(e) => change({ ownership: e.target.value as typeof ownership })}>
                  <option value="all">Todos os tipos</option>
                  <option value="personal">Pessoais</option>
                  <option value="shared">Compartilhados</option>
                </select>
              )}
              <select aria-label="Situação" value={status} onChange={(e) => change({ status: e.target.value as typeof status })}>
                <option value="active">Ativos</option>
                <option value="completed">Concluídos</option>
                <option value="archived">Arquivados</option>
                <option value="all">Todas as situações</option>
              </select>
              <select aria-label="Prioridade" value={priority} onChange={(e) => change({ priority: e.target.value as typeof priority })}>
                <option value="">Todas as prioridades</option>
                {options(PRIORITIES)}
              </select>
              <select aria-label="Ritmo" value={pace} onChange={(e) => change({ pace: e.target.value as typeof pace })}>
                <option value="">Qualquer ritmo</option>
                {options(PACES)}
              </select>
              {filtered && (
                <button type="button" className="text-btn" onClick={() => change(NO_FILTERS)}>Limpar filtros</button>
              )}
              <div className="filters__sort">
                <select aria-label="Ordenar por" value={sort}
                  onChange={(e) => {
                    const next = e.target.value as Sort;
                    change({ sort: next, descending: !ASCENDING_FIRST.includes(next) });
                  }}>
                  {Object.entries(SORTS).map(([v, l]) => <option key={v} value={v}>Ordem: {l}</option>)}
                </select>
                <button type="button" className="icon-btn icon-btn--line" onClick={() => change({ descending: !descending })}
                  aria-label={descending ? 'Ordem decrescente. Mudar para crescente' : 'Ordem crescente. Mudar para decrescente'}>
                  {descending ? <ArrowDownWideNarrow aria-hidden="true" /> : <ArrowUpNarrowWide aria-hidden="true" />}
                </button>
                <Segmented label="Exibição" value={view}
                  onChange={(v) => {
                    localStorage.setItem('piggy.view', v);
                    withTransition(() => setView(v), 'fade');
                  }}
                  options={[['grid', <LayoutGrid key="g" aria-hidden="true" />, 'Ver em blocos'], ['list', <List key="l" aria-hidden="true" />, 'Ver em lista']]} />
              </div>
            </div>
          </div>

          {shown.length === 0 ? (
            <div className="panel">
              <Empty
                title={filtered ? 'Nenhum cofrinho corresponde' : 'Nenhum cofrinho ainda'}
                detail={filtered ? 'Mude a busca ou os filtros.' : 'Crie um para cada meta para a qual quer guardar dinheiro.'}
              />
            </div>
          ) : view === 'grid' ? (
            <div className="cards">{shown.map((p) => <PiggyCard key={p.id} piggy={p} heading="h2" />)}</div>
          ) : (
            <PiggyTable piggies={shown} />
          )}
        </>
      )}
    </>
  );
}
