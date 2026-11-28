// The pieces of the overview around the goals: the week and what moved in it,
// where the money is kept, three small charts and the search bar at the foot.
import {
  ArrowUpRight, CalendarCheck, Landmark, PiggyBank, Plus, Search, Wallet, X, type LucideIcon,
} from 'lucide-react';
import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { monthName } from '../../shared/date.ts';
import { percentOf, percentText, sum } from '../../shared/money.ts';
import { CATEGORIES, SOURCE_TYPES, type Category, type LedgerKind, type Source } from '../../shared/types.ts';
import { useApp, useFormat } from '../lib/app.tsx';
import { useMask } from '../lib/privacy.ts';
import { Link, navigate } from '../lib/router.tsx';
import { ActionButton, useQuickActions } from './actions.tsx';
import { Activity, useDescribe } from './cards.tsx';
import { Empty, Glyph, PIGGY_GLYPHS, SOURCE_GLYPHS, Ticks } from './ui.tsx';

/** A card's title, with the way to the screen that holds the rest. */
function CardHead({ id, title, to, label }: { id: string; title: string; to: string; label: string }) {
  return (
    <div className="card-head">
      <h2 id={id}>{title}</h2>
      <Link to={to} className="card-head__open" aria-label={label} title={label}><ArrowUpRight aria-hidden="true" /></Link>
    </div>
  );
}

const utc = (iso: string) => new Date(`${iso}T00:00:00Z`);
const daysFrom = (iso: string, offset: number) => {
  const day = utc(iso);
  day.setUTCDate(day.getUTCDate() + offset);
  return day.toISOString().slice(0, 10);
};
const written = (iso: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('pt-BR', { ...options, timeZone: 'UTC' }).format(utc(iso));
const weekday = (iso: string) => written(iso, { weekday: 'short' }).replace('.', '');
const dayAndMonth = (iso: string) => written(iso, { day: 'numeric', month: 'long' });

const MONEY_KINDS: LedgerKind[] = [
  'global.set', 'piggy.allocate', 'piggy.withdraw', 'piggy.transfer', 'piggy.spend', 'piggy.draw',
  'source.created', 'source.balance',
];

/**
 * The days around today, and the latest things that moved money or a balance.
 * Choosing a day shows what moved on it instead.
 */
export function WeekAndRecent() {
  const { snap } = useApp();
  const { date } = useFormat();
  const describe = useDescribe();
  const today = snap.me.today;
  const days = [-3, -2, -1, 0, 1, 2, 3].map((n) => daysFrom(today, n));
  const month = monthName(today);
  const [picked, setPicked] = useState<string | null>(null);
  // Once the date turns, a day that has left the strip is no longer chosen.
  const chosen = picked !== null && days.includes(picked) ? picked : null;
  const strip = useRef<HTMLOListElement>(null);
  // The snapshot holds only the entries this person may see.
  const moves = snap.ledger.filter((e) => MONEY_KINDS.includes(e.kind));
  const onChosen = moves.filter((e) => e.effectiveDate === chosen);
  const close = () => {
    // The button that closes the day goes away with it, so focus returns to the day.
    strip.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
    setPicked(null);
  };
  return (
    <div className="week tray">
      <div className="week__head">
        <p>{month[0]!.toUpperCase() + month.slice(1)} de {today.slice(0, 4)}</p>
        <Link to="/plan" className="orb" aria-label="Ver o plano mensal" title="Plano mensal"><CalendarCheck aria-hidden="true" /></Link>
      </div>
      <ol ref={strip} className="week__days" aria-label="Semana atual">
        {days.map((d) => (
          <li key={d}>
            <button type="button" aria-pressed={d === chosen} aria-current={d === today ? 'date' : undefined}
              aria-label={`${written(d, { weekday: 'long' })}, ${dayAndMonth(d)}`}
              onClick={() => setPicked(d === chosen ? null : d)}>
              <span>{weekday(d)}</span>
              <time dateTime={d}>{Number(d.slice(8))}</time>
            </button>
          </li>
        ))}
      </ol>
      <p className="sr-only" role="status">
        {chosen && `${onChosen.length} ${onChosen.length === 1 ? 'movimentação' : 'movimentações'} em ${dayAndMonth(chosen)}`}
      </p>
      <section className="surface recent" aria-labelledby="recent">
        {chosen ? (
          <>
            <div className="card-head">
              <h2 id="recent">Em {dayAndMonth(chosen)}</h2>
              <button type="button" className="card-head__open" aria-label="Voltar às últimas movimentações"
                title="Voltar às últimas movimentações" onClick={close}>
                <X aria-hidden="true" />
              </button>
            </div>
            {onChosen.length > 0 ? <Activity entries={onChosen} /> : (
              <Empty title="Nenhuma movimentação neste dia"
                detail={chosen > today ? 'Esse dia ainda não chegou.' : 'Nenhum dinheiro ou saldo mudou.'} />
            )}
          </>
        ) : (
          <>
            <CardHead id="recent" title="Movimentações" to="/transactions" label="Ver todas as movimentações" />
            {moves.length === 0 ? <p className="muted small">Nada aconteceu aqui ainda.</p> : (
              <ul className="recent__list">
                {moves.slice(0, 3).map((e) => {
                  const d = describe(e);
                  const name = e.piggyName ?? e.sourceName ?? 'Saldo global';
                  return (
                    <li key={e.seq}>
                      <span className="recent__icon" aria-hidden="true"><d.icon /></span>
                      <div>
                        {d.href ? <Link to={d.href} className="quiet-link" title={d.text}>{name}</Link> : <span title={d.text}>{name}</span>}
                        <small><time dateTime={e.effectiveDate}>{date(e.effectiveDate, 'short')}</time></small>
                      </div>
                      <strong className={d.tone ? `tone-${d.tone}` : undefined}>{d.value}</strong>
                      <span className="sr-only">{d.text}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </section>
    </div>
  );
}

/** How many sources are named here; the rest are added up in one cell. */
const NAMED_SOURCES = 4;
const RULES = 26;

/** The most recent day any of these sources had its balance recorded. */
export const lastUpdate = (sources: readonly Source[]) => sources.map((x) => x.updatedOn).sort().at(-1);

/**
 * What the sources hold, how much of it is in the piggy banks, on a ruler, and
 * the largest of the sources this person may see.
 */
export function MoneyCard() {
  const { snap, open } = useApp();
  const { money, date } = useFormat();
  const s = snap.summary;
  const active = snap.sources.filter((x) => x.status === 'active');
  const local = active.filter((x) => x.currency === snap.space.currency).sort((a, b) => b.balanceMinor - a.balanceMinor);
  const named = local.length > NAMED_SOURCES ? local.slice(0, NAMED_SOURCES - 1) : local;
  const rest = local.slice(named.length);
  const top = Math.max(s.sourcesMinor, s.allocatedMinor, 1);
  const mark = Math.round((1 - s.allocatedMinor / top) * (RULES - 1));
  const updatedOn = lastUpdate(local);
  const canUpdate = !snap.me.readOnly && active.some((x) => x.canManage);

  return (
    <section className="surface money" aria-labelledby="money">
      <CardHead id="money" title="Total nas fontes" to="/sources" label="Ver todas as fontes" />
      <p className="big">{money(s.sourcesMinor)}</p>
      <p className="muted small money__when">
        {updatedOn ? `Atualizado em ${date(updatedOn)}` : 'Menos o que está nos cofrinhos, é o disponível'}
        {canUpdate && (
          <button type="button" className="text-btn" onClick={() => open({ type: 'source-balance' })}>Atualizar</button>
        )}
      </p>

      {s.sourcesMinor > 0 && (
        <div className="ruler" aria-hidden="true">
          {Array.from({ length: RULES }, (_, i) => (
            <div key={i} className={i === mark ? 'ruler__mark' : undefined}>
              {i === mark && <span>{money(s.allocatedMinor)}</span>}
              <i />
            </div>
          ))}
        </div>
      )}

      {!s.hasSources && active.length === 0 ? (
        <Empty title="Nenhuma fonte ainda" detail="Adicione as contas, carteiras e o dinheiro em espécie. A soma delas é o que pode ser separado.">
          {!snap.me.readOnly && snap.me.permissions.includes('manageSources')
            && <ActionButton action={{ type: 'source-new' }}>Adicionar fonte</ActionButton>}
        </Empty>
      ) : (
        <>
          <h3 className="money__label">Onde está o dinheiro</h3>
          <ul className="money__sources">
            {named.map((x) => {
              const Icon = SOURCE_GLYPHS[x.type];
              return (
                <li key={x.id}>
                  <small><Icon aria-hidden="true" /><Link to={`/sources/${x.id}`} title={`${x.name} · ${SOURCE_TYPES[x.type]}`}>{x.name}</Link></small>
                  <strong>{money(x.balanceMinor, x.currency)}</strong>
                </li>
              );
            })}
            {rest.length > 0 && (
              <li>
                <small><Landmark aria-hidden="true" /><Link to="/sources">Outras {rest.length}</Link></small>
                <strong>{money(sum(rest.map((x) => x.balanceMinor)))}</strong>
              </li>
            )}
            {s.hiddenSourcesMinor > 0 && (
              <li>
                <small><Landmark aria-hidden="true" />Que você não vê</small>
                <strong>{money(s.hiddenSourcesMinor)}</strong>
              </li>
            )}
            {s.otherCurrencies.map((c) => (
              <li key={c.currency}>
                <small><Landmark aria-hidden="true" /><Link to="/sources">Em {c.currency}, fora do total</Link></small>
                <strong>{money(c.totalMinor, c.currency)}</strong>
              </li>
            ))}
          </ul>
        </>
      )}
      {(s.hasSources || s.allocatedMinor > 0) && (
        <p className="money__compare">
          {s.availableMinor < 0
            ? <>Os cofrinhos passam deste total em <strong>{money(-s.availableMinor)}</strong>.</>
            : <>Nos cofrinhos: <strong>{money(s.allocatedMinor)}</strong>. Disponível: <strong>{money(s.availableMinor)}</strong>.</>}
        </p>
      )}
    </section>
  );
}

/** How much of what the sources hold is set aside. */
function AllocatedCard() {
  const { snap } = useApp();
  const { money } = useFormat();
  const s = snap.summary;
  const total = s.sourcesMinor;
  const share = total > 0 ? percentOf(s.allocatedMinor, total) : 0;
  return (
    <section className="surface stat" aria-labelledby="stat-allocated">
      <CardHead id="stat-allocated" title="Separado" to="/reports" label="Ver relatórios" />
      <div className="stat__line">
        <p><span className="big">{money(s.allocatedMinor)}</span>{total > 0 && <small> de {money(total, undefined, { whole: true })}</small>}</p>
        <ul className="legend">
          <li className="legend--in">Separado</li>
          <li className="legend--rest">Livre</li>
        </ul>
      </div>
      {total > 0 ? (
        <Ticks percent={share} text={percentText(s.allocatedMinor, total)} label="Parte do total nas fontes que está separada" over={s.availableMinor < 0} />
      ) : <p className="muted small stat__empty">Adicione uma fonte para comparar.</p>}
      <p className="muted small">
        {s.hiddenAllocatedMinor > 0
          ? `Inclui ${money(s.hiddenAllocatedMinor)} em cofrinhos privados de outras pessoas`
          : 'O que está nos cofrinhos'}
      </p>
    </section>
  );
}

/** Money put into piggy banks and taken out of them, day by day for a week. */
function WeekCard() {
  const { snap } = useApp();
  const { money } = useFormat();
  const days = [-6, -5, -4, -3, -2, -1, 0].map((n) => daysFrom(snap.me.today, n)).map((day) => {
    const entries = snap.ledger.filter((e) => e.effectiveDate === day);
    const total = (kinds: LedgerKind[]) => sum(entries.filter((e) => kinds.includes(e.kind)).map((e) => Math.abs(e.amountMinor ?? 0)));
    return {
      day, count: entries.filter((e) => MONEY_KINDS.includes(e.kind)).length,
      into: total(['piggy.allocate']), out: total(['piggy.withdraw', 'piggy.spend', 'piggy.draw']),
    };
  });
  const peak = Math.max(1, ...days.flatMap((d) => [d.into, d.out]));
  const count = days.reduce((n, d) => n + d.count, 0);
  const height = (v: number) => `${v === 0 ? 0 : Math.max((v / peak) * 100, 8)}%`;
  return (
    <section className="surface stat" aria-labelledby="stat-week">
      <CardHead id="stat-week" title="Últimos 7 dias" to="/transactions" label="Ver as movimentações" />
      <div className="stat__line">
        <p><span className="big">{count}</span><small> {count === 1 ? 'movimentação' : 'movimentações'}</small></p>
        <ul className="legend">
          <li className="legend--in">Entrou</li>
          <li className="legend--out">Saiu</li>
        </ul>
      </div>
      <ul className="weekbars">
        {days.map((d) => (
          <li key={d.day} title={`${weekday(d.day)}: entrou ${money(d.into)}, saiu ${money(d.out)}`}>
            <span aria-hidden="true">
              <i style={{ height: height(d.into) }} />
              <i style={{ height: height(d.out) }} />
            </span>
            <small aria-hidden="true">{weekday(d.day)}</small>
            <span className="sr-only">{weekday(d.day)}: entrou {money(d.into)}, saiu {money(d.out)}</span>
          </li>
        ))}
      </ul>
      <p className="muted small">Entradas e saídas dos cofrinhos</p>
    </section>
  );
}

/** How many categories get a colour of their own before the rest share one. */
const NAMED_CATEGORIES = 3;

/** What is set aside, by category, drawn as fields of dots. */
function CategoryCard() {
  const { snap } = useApp();
  const { money } = useFormat();
  const s = snap.summary;
  const live = snap.piggies.filter((p) => p.status === 'active');
  const ranked = (Object.keys(CATEGORIES) as Category[])
    .map((c) => ({ label: CATEGORIES[c] as string, value: sum(live.filter((p) => p.category === c).map((p) => p.balanceMinor)) }))
    .filter((r) => r.value > 0).sort((a, b) => b.value - a.value);
  const named = ranked.length > NAMED_CATEGORIES + 1 ? ranked.slice(0, NAMED_CATEGORIES) : ranked;
  const rest = ranked.slice(named.length);
  const parts = named.map((r, i) => ({ ...r, tone: `c${i + 1}` }));
  if (rest.length) parts.push({ label: 'Outras', value: sum(rest.map((r) => r.value)), tone: 'c4' });
  if (s.hiddenAllocatedMinor > 0) parts.push({ label: 'Privados de outros', value: s.hiddenAllocatedMinor, tone: 'private' });
  const total = sum(parts.map((p) => p.value));
  return (
    <section className="surface stat" aria-labelledby="stat-category">
      <CardHead id="stat-category" title="Por categoria" to="/reports" label="Ver relatórios" />
      <div className="stat__line">
        <p><span className="big">{money(total)}</span><small> separado</small></p>
      </div>
      {total === 0 ? <p className="muted small stat__empty">Nada separado ainda.</p> : (
        <>
          <div className="dots" aria-hidden="true">
            {parts.map((p) => (
              <div key={p.tone} className={`dots--${p.tone}`} style={{ flexGrow: p.value }}>
                <small>{Math.round(percentOf(p.value, total))}%</small>
                <i />
              </div>
            ))}
          </div>
          <ul className="legend legend--row">
            {parts.map((p) => (
              <li key={p.tone} className={`legend--${p.tone}`}>
                {p.label}<span className="sr-only">: {money(p.value)}, {percentText(p.value, total)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

export function StatCards() {
  return (
    <>
      <AllocatedCard />
      <WeekCard />
      <CategoryCard />
    </>
  );
}

interface Hit { to: string; label: string; kind: string; icon: LucideIcon }

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** The bar floating at the foot: shortcuts, and a search through what this person can open. */
export function Dock() {
  const { snap, open } = useApp();
  const canAct = useQuickActions().some((a) => a.blocked === null);
  const [query, setQuery] = useState('');
  const mask = useMask();
  const plan = snap.notices.find((n) => n.href === '/plan');
  const places: Hit[] = [
    ...snap.piggies.map((p) => ({ to: `/piggy-banks/${p.id}`, label: p.name, kind: 'Cofrinho', icon: PIGGY_GLYPHS[p.icon] })),
    ...snap.sources.map((x) => ({ to: `/sources/${x.id}`, label: x.name, kind: 'Fonte', icon: SOURCE_GLYPHS[x.type] })),
    ...([
      ['/piggy-banks', 'Meus cofrinhos', PiggyBank], ['/plan', 'Plano mensal', CalendarCheck], ['/sources', 'Fontes financeiras', Landmark],
      ['/transactions', 'Movimentações', Wallet], ['/reports', 'Relatórios', ArrowUpRight], ['/settings', 'Configurações', ArrowUpRight],
    ] as const).map(([to, label, icon]) => ({ to, label, kind: 'Tela', icon })),
  ];
  const needle = plain(query.trim());
  const hits = needle ? places.filter((p) => plain(p.label).includes(needle)).slice(0, 5) : [];
  const chip = (to: string, text: ReactNode, className?: string) => (
    <li><Link to={to} className={className}>{text}<ArrowUpRight aria-hidden="true" /></Link></li>
  );
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (hits[0]) navigate(hits[0].to);
  };
  return (
    <search className="dock" onKeyDown={(e) => e.key === 'Escape' && setQuery('')}>
      {needle ? (
        <div className="surface dock__results">
          {hits.length === 0 ? <p className="muted" role="status">Nada com esse nome.</p> : (
            <ul aria-label="Resultados">
              {hits.map((h) => (
                <li key={h.to}>
                  <Link to={h.to}><Glyph icon={h.icon} size="sm" /><span>{h.label}</span><small>{h.kind}</small></Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <ul className="dock__chips" aria-label="Atalhos">
          {chip('/plan', plan ? mask(plan.title) : 'Plano do mês', plan ? 'dock__due' : undefined)}
          {chip('/transactions', 'Últimas movimentações')}
          {chip('/sources', 'Fontes')}
        </ul>
      )}
      <form className="dock__bar" onSubmit={submit}>
        <span className="orb" aria-hidden="true"><Search /></span>
        <input type="search" placeholder="Buscar cofrinho, fonte ou tela" aria-label="Buscar cofrinho, fonte ou tela"
          value={query} onChange={(e) => setQuery(e.target.value)} />
        {canAct && (
          <button type="button" className="orb" aria-label="Ações rápidas" title="Ações rápidas" onClick={() => open({ type: 'quick' })}>
            <Plus aria-hidden="true" />
          </button>
        )}
      </form>
    </search>
  );
}
