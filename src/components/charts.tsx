import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { TrendPoint } from '../../shared/types.ts';
import { useFormat } from '../lib/app.tsx';
import { useValuesHidden } from '../lib/privacy.ts';
import { Segmented } from './ui.tsx';

const decimal = (value: number) => String(value).replace('.', ',');

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => entry && setWidth(entry.contentRect.width));
    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

function niceStep(max: number): number {
  const rough = max / 4;
  const power = 10 ** Math.floor(Math.log10(rough || 1));
  return [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough)!;
}

export interface Series {
  key: string;
  label: string;
  tone: 'allocated' | 'sources';
  values: number[];
}

/**
 * Balances over time. They change on the day they are recorded, so the lines step.
 * A `target` is a level to reach, drawn across the chart; `extra` is one more
 * figure for each date, read in the tip and the table but not drawn.
 */
export function StepChart({ dates, series, label, currency, target, extra }: {
  dates: string[]; series: Series[]; label: string; currency?: Parameters<ReturnType<typeof useFormat>['money']>[1];
  target?: { label: string; value: number }; extra?: { label: string; values: number[] };
}) {
  const { money, date } = useFormat();
  const hidden = useValuesHidden();
  const [ref, width] = useWidth();
  const [index, setIndex] = useState<number | null>(null);
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const height = width < 480 ? 200 : 260;
  const left = width < 480 ? 56 : 72;
  const pad = { top: 12, right: 12, bottom: 28 };
  const times = dates.map((d) => Date.parse(`${d}T00:00:00Z`));
  const start = times[0] ?? 0;
  const span = Math.max((times[times.length - 1] ?? 1) - start, 1);
  // At least four units tall, so the axis of an empty history does not repeat labels.
  const peak = Math.max(...series.flatMap((s) => s.values), target?.value ?? 0, 400);
  const step = niceStep(peak);
  const top = Math.ceil(peak / step) * step;
  const x = (t: number) => left + ((t - start) / span) * (width - left - pad.right);
  const y = (v: number) => pad.top + (1 - v / top) * (height - pad.top - pad.bottom);
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const compact = (v: number) => {
    if (hidden) return '****';
    const major = v / (currency === 'JPY' ? 1 : 100);
    return major >= 1000 ? `${decimal(Number((major / 1000).toFixed(1)))} mil` : String(Math.round(major));
  };
  const path = (values: number[]) =>
    values.map((v, i) => (i === 0 ? `M${x(times[0]!)},${y(v)}` : `H${x(times[i]!)}V${y(v)}`)).join('');

  const pick = (clientX: number, box: DOMRect) => {
    const at = clientX - box.left;
    let found = 0;
    times.forEach((t, i) => { if (x(t) <= at) found = i; });
    setIndex(found);
  };
  const keys = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    setIndex((i) => Math.min(dates.length - 1, Math.max(0, (i ?? dates.length - 1) + (e.key === 'ArrowLeft' ? -1 : 1))));
  };
  const xTicks = [0, 0.5, 1].map((f) => start + span * f);

  return (
    <div className="chart">
      <div className="chart__bar">
        {series.length > 1 || target ? (
          <ul className="chart__legend">
            {series.map((s) => <li key={s.key}><i className={`key key--${s.tone}`} />{s.label}</li>)}
            {target && <li><i className="key key--target" />{target.label}: {money(target.value, currency)}</li>}
          </ul>
        ) : <span />}
        <Segmented label={`${label}: formato`} value={view} onChange={setView} options={[['chart', 'Gráfico'], ['table', 'Tabela']]} />
      </div>
      <div ref={ref}>
        {view === 'chart' ? (
          <div className="chart__plot">
            <svg width={width} height={height} role="img" tabIndex={0}
              aria-label={`${label}. Use as setas para a esquerda e para a direita para ler cada data.`}
              onPointerMove={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
              onPointerLeave={() => setIndex(null)} onKeyDown={keys} onBlur={() => setIndex(null)}>
              {ticks.map((t) => (
                <g key={t}>
                  <line x1={left} x2={width - pad.right} y1={y(t)} y2={y(t)} className="chart__grid" />
                  <text x={left - 8} y={y(t) + 4} textAnchor="end">{compact(t)}</text>
                </g>
              ))}
              {dates.length > 1 && xTicks.map((t, i) => (
                <text key={i} x={x(t)} y={height - 8} textAnchor={i === 0 ? 'start' : i === 2 ? 'end' : 'middle'}>
                  {date(new Date(t).toISOString().slice(0, 10), 'short')}
                </text>
              ))}
              {target && (
                <line x1={left} x2={width - pad.right} y1={y(target.value)} y2={y(target.value)} className="chart__target" />
              )}
              {series.map((s) => <path key={s.key} d={path(s.values)} className={`chart__line chart__line--${s.tone}`} />)}
              {/* Where it stands now, which a line with a single date would not show. */}
              {target && index === null && series.map((s) => (
                <circle key={s.key} cx={x(times[times.length - 1]!)} cy={y(s.values[s.values.length - 1]!)} r="5"
                  className={`chart__dot chart__dot--${s.tone}`} />
              ))}
              {index !== null && (
                <>
                  <line x1={x(times[index]!)} x2={x(times[index]!)} y1={pad.top} y2={height - pad.bottom} className="chart__cursor" />
                  {series.map((s) => (
                    <circle key={s.key} cx={x(times[index]!)} cy={y(s.values[index]!)} r="5" className={`chart__dot chart__dot--${s.tone}`} />
                  ))}
                </>
              )}
            </svg>
            {index !== null && (
              <div className="chart__tip" role="status"
                style={x(times[index]!) > width / 2 ? { right: width - x(times[index]!) + 12 } : { left: x(times[index]!) + 12 }}>
                <span>{date(dates[index]!)}</span>
                {series.map((s) => (
                  <p key={s.key}><i className={`key key--${s.tone}`} />{s.label}<strong>{money(s.values[index]!, currency)}</strong></p>
                ))}
                {extra && <p>{extra.label}<strong>{money(extra.values[index]!, currency)}</strong></p>}
              </div>
            )}
          </div>
        ) : (
          <div className="chart__table" style={{ maxHeight: height }} tabIndex={0}>
            <table className="table table--compact">
              <thead>
                <tr>
                  <th>Data</th>
                  {series.map((s) => <th key={s.key} className="num">{s.label}</th>)}
                  {extra && <th className="num">{extra.label}</th>}
                </tr>
              </thead>
              <tbody>
                {dates.map((d, i) => ({ d, i })).reverse().map(({ d, i }) => (
                  <tr key={d + i}>
                    <td>{date(d)}</td>
                    {series.map((s) => <td key={s.key} className="num">{money(s.values[i]!, currency)}</td>)}
                    {extra && <td className="num">{money(extra.values[i]!, currency)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

/** What the sources hold and what is set aside, carried forward to today. */
export function TrendChart({ trend, today }: { trend: TrendPoint[]; today: string }) {
  const last = trend[trend.length - 1];
  if (!last) return <p className="muted">O histórico aparece depois do primeiro saldo registrado.</p>;
  const points = last.date < today ? [...trend, { ...last, date: today }] : trend;
  return (
    <StepChart
      label="Total nas fontes e total separado ao longo do tempo"
      dates={points.map((p) => p.date)}
      series={[
        { key: 'sources', label: 'Total nas fontes', tone: 'sources', values: points.map((p) => p.sourcesMinor) },
        { key: 'allocated', label: 'Separado', tone: 'allocated', values: points.map((p) => p.allocatedMinor) },
      ]}
    />
  );
}

/** One measure across categories, as labelled horizontal bars. */
export function BarList({ rows }: { rows: { label: string; value: number; display: string; note?: string }[] }) {
  const max = Math.max(...rows.map((r) => r.value), 1);
  if (!rows.length) return <p className="muted">Ainda não há nada para mostrar.</p>;
  return (
    <ul className="barlist">
      {rows.map((r) => (
        <li key={r.label} title={`${r.label}: ${r.display}`}>
          <div><span>{r.label}</span><strong>{r.display}</strong></div>
          <div className="barlist__track">
            <span style={{ width: `${(Math.max(r.value, 0) / max) * 100}%` }} />
          </div>
          {r.note && <small className="muted">{r.note}</small>}
        </li>
      ))}
    </ul>
  );
}

/** Net change in the allocated total for each month: added above the line, released below. */
export function MonthlyChange({ months }: { months: { key: string; label: string; full: string; value: number }[] }) {
  const { money } = useFormat();
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(...months.map((m) => Math.abs(m.value)), 1);
  const negative = months.some((m) => m.value < 0);
  const shown = months[active ?? months.length - 1];
  return (
    <div className="months">
      <p className="months__readout" role="status">
        {shown && <><span className="muted">{shown.full}</span><strong>{money(shown.value, undefined, { signed: true })}</strong></>}
      </p>
      <ul className={`months__plot${negative ? ' months__plot--split' : ''}`}>
        {months.map((m, i) => (
          <li key={m.key}>
            <button type="button" aria-label={`${m.full}: ${money(m.value, undefined, { signed: true })}`}
              onPointerEnter={() => setActive(i)} onFocus={() => setActive(i)} onClick={() => setActive(i)}>
              <span className="months__up">
                {m.value > 0 && <i style={{ height: `${(m.value / max) * 100}%` }} />}
              </span>
              {negative && (
                <span className="months__down">
                  {m.value < 0 && <i style={{ height: `${(-m.value / max) * 100}%` }} />}
                </span>
              )}
            </button>
            <span aria-hidden="true">{m.label}</span>
          </li>
        ))}
      </ul>
      {negative && (
        <ul className="chart__legend">
          <li><i className="key key--allocated" />Adicionado</li>
          <li><i className="key key--available" />Liberado</li>
        </ul>
      )}
    </div>
  );
}
