import { percentText, sum } from '../../shared/money.ts';
import { CATEGORIES, SOURCE_TYPES, type Category, type SourceType } from '../../shared/types.ts';
import { BarList, MonthlyChange, TrendChart } from '../components/charts.tsx';
import { CompletedBadge, PaceBadge, PageHeader, Panel, paymentText } from '../components/ui.tsx';
import { useApp, useFormat } from '../lib/app.tsx';
import { Link } from '../lib/router.tsx';

export function Reports() {
  const { snap } = useApp();
  const { money, date } = useFormat();
  const { summary, trend } = snap;
  const today = snap.me.today;
  const active = snap.piggies.filter((p) => p.status === 'active');

  const categories: { label: string; value: number }[] = (Object.keys(CATEGORIES) as Category[])
    .map((c) => ({ label: CATEGORIES[c], value: sum(active.filter((p) => p.category === c).map((p) => p.balanceMinor)) }))
    .filter((r) => r.value > 0).sort((a, b) => b.value - a.value);
  if (summary.hiddenAllocatedMinor > 0) categories.push({ label: 'Cofrinhos privados de outras pessoas', value: summary.hiddenAllocatedMinor });

  const own = snap.sources.filter((s) => s.status === 'active' && s.currency === snap.space.currency);
  const types: { label: string; value: number }[] = (Object.keys(SOURCE_TYPES) as SourceType[])
    .map((t) => ({ label: SOURCE_TYPES[t], value: sum(own.filter((s) => s.type === t).map((s) => s.balanceMinor)) }))
    .filter((r) => r.value > 0).sort((a, b) => b.value - a.value);
  if (summary.hiddenSourcesMinor > 0) types.push({ label: 'Fontes que você não vê', value: summary.hiddenSourcesMinor });

  // The last six months: allocated at each month's end, less the month before.
  const [year, month] = today.split('-').map(Number) as [number, number];
  const keys = Array.from({ length: 7 }, (_, i) => new Date(Date.UTC(year, month - 7 + i, 1)).toISOString().slice(0, 7));
  const atEnd = (key: string) => [...trend].reverse().find((p) => p.date.slice(0, 7) <= key)?.allocatedMinor ?? 0;
  const months = keys.slice(1).map((key, i) => ({ key, label: date(`${key}-01`, 'month'), full: date(`${key}-01`, 'month-year'), value: atEnd(key) - atEnd(keys[i]!) }));

  const goals = active.filter((p) => p.targetMinor !== null)
    .sort((a, b) => (a.targetDate ?? '9').localeCompare(b.targetDate ?? '9'));

  return (
    <>
      <PageHeader title="Relatórios" intro={`${snap.space.name} · valores em ${snap.space.currency}`} />

      <Panel title="Total nas fontes e separado">
        <TrendChart trend={trend} today={today} />
      </Panel>

      <div className="columns">
        <Panel title="Alocação líquida por mês" className="span-12">
          <MonthlyChange months={months} />
        </Panel>
        <Panel title="Alocado por categoria" className="span-6">
          <BarList rows={categories.map((r) => ({
            ...r, display: `${money(r.value)} · ${percentText(r.value, summary.allocatedMinor)}`,
          }))} />
        </Panel>
        <Panel title="Dinheiro por tipo de fonte" className="span-6">
          <BarList rows={types.map((r) => ({
            ...r, display: `${money(r.value)} · ${percentText(r.value, summary.sourcesMinor)}`,
          }))} />
        </Panel>
      </div>

      <section className="block" aria-labelledby="goals">
        <div className="panel__head"><h2 id="goals">Metas e ritmo mensal</h2></div>
        <p className="muted small block__note">A média recente considera os últimos três meses, ou desde que o cofrinho começou, se for menos tempo.</p>
        <div className="panel panel--flush">
          {goals.length ? (
            <table className="table table--stack">
              <thead>
                <tr><th>Meta</th><th>Data da meta</th><th className="num">Progresso</th><th className="num">Necessário por mês</th><th className="num">Média recente</th></tr>
              </thead>
              <tbody>
                {goals.map((p) => {
                  const g = p.goal;
                  const paying = p.objective === 'installment';
                  return (
                    <tr key={p.id}>
                      <td data-label="Meta">
                        <div className="cell-pace">
                          <Link to={`/piggy-banks/${p.id}`} className="quiet-link">{p.name}</Link>
                          {g.completed ? <CompletedBadge objective={p.objective} /> : <PaceBadge goal={g} />}
                          {paying && <span className="muted small">Pagamento parcelado</span>}
                          {g.pace === 'new' && <span className="muted small">Recente demais para avaliar</span>}
                          {g.overdue && <span className="muted small">A data da meta passou</span>}
                          {g.payment && <span className="muted small">{paymentText(g.payment)}</span>}
                        </div>
                      </td>
                      <td data-label="Data da meta">{p.targetDate ? date(p.targetDate) : <span className="muted">Sem data</span>}</td>
                      <td data-label="Progresso" className="num">
                        <div className="cell-pace cell-pace--end">
                          <span>{percentText(g.savedMinor, p.targetMinor!)}</span>
                          {!g.completed && (
                            <span className="muted small">{paying ? 'Falta pagar' : 'Faltam'} {money(g.remainingMinor!)}</span>
                          )}
                        </div>
                      </td>
                      <td data-label="Necessário por mês" className="num">{g.monthlyNeededMinor !== null ? money(g.monthlyNeededMinor) : <span className="muted">Não se aplica</span>}</td>
                      <td data-label="Média recente" className="num">{money(g.recentMonthlyMinor)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : <p className="muted pad">Defina uma meta em um cofrinho para acompanhar o ritmo aqui.</p>}
        </div>
      </section>
    </>
  );
}
