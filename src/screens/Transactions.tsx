import { Download, Search } from 'lucide-react';
import { useState } from 'react';
import { toInputString } from '../../shared/money.ts';
import type { LedgerEntry } from '../../shared/types.ts';
import { ENTRY_GROUPS, entryGroup, useDescribe } from '../components/cards.tsx';
import { options } from '../components/form.tsx';
import { Empty, Glyph, PageHeader } from '../components/ui.tsx';
import { useApp, useFormat } from '../lib/app.tsx';
import { useMask } from '../lib/privacy.ts';
import { Link } from '../lib/router.tsx';
import { useStored } from '../lib/stored.ts';

const PAGE = 50;

/** Spreadsheet programs run cells that start with these characters as formulas. */
const cell = (value: string) => {
  const safe = /^[=+\-@\t\r]/.test(value) && !/^-?\d+(,\d+)?$/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
};

export function Transactions() {
  const { snap } = useApp();
  const { date } = useFormat();
  const describe = useDescribe();
  // Searching and the file go by the whole figures, hidden or not.
  const whole = useDescribe({ reveal: true });
  const mask = useMask();
  const none = { query: '', group: '', piggy: '', person: '', from: '', to: '' };
  const [{ query, group, piggy, person, from, to }, filter] = useStored('transactions', none);
  const [limit, setLimit] = useState(PAGE);

  const needle = query.trim().toLowerCase();
  const shown = snap.ledger.filter((e) => {
    if (group && entryGroup(e) !== group) return false;
    if (piggy && e.piggyId !== piggy && e.counterPiggyId !== piggy) return false;
    if (person && e.actorId !== person) return false;
    if (from && e.effectiveDate < from) return false;
    if (to && e.effectiveDate > to) return false;
    return !needle || `${whole(e).text} ${e.note} ${e.changes.join(' ')} ${e.actorName}`.toLowerCase().includes(needle);
  });
  const people = [...new Map(snap.ledger.map((e) => [e.actorId, e.actorName]))];
  const filtered = needle || group || piggy || person || from || to;
  // The global balance is only history, so its filter shows where there is some.
  const groups = Object.fromEntries(Object.entries(ENTRY_GROUPS)
    .filter(([key]) => key !== 'global' || snap.ledger.some((e) => entryGroup(e) === 'global')));

  const download = () => {
    // Semicolons and decimal commas open cleanly in a Brazilian spreadsheet.
    const decimal = (v: number | null, e: LedgerEntry) => (v === null ? '' : toInputString(v, e.currency));
    const lines = [
      ['Lançamento', 'Data', 'Registrado em', 'Operação', 'Descrição', 'Valor', 'Saldo resultante', 'Moeda', 'Por', 'Observação', 'Alterações'],
      ...shown.map((e) => [
        String(e.seq), date(e.effectiveDate), e.createdAt, ENTRY_GROUPS[entryGroup(e)], whole(e).text, decimal(e.amountMinor, e),
        decimal(e.balanceMinor, e), e.currency, e.actorName, e.note, e.changes.join('; '),
      ]),
    ];
    const blob = new Blob(['﻿' + lines.map((l) => l.map(cell).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `piggy-bank-movimentacoes-${snap.me.today}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  return (
    <>
      <PageHeader title="Movimentações" intro="Tudo o que mudou, na ordem do registro. Um lançamento de dinheiro pode ser editado ou apagado no histórico do cofrinho, e a mudança fica registrada aqui.">
        <button type="button" className="btn" onClick={download} disabled={!shown.length}><Download aria-hidden="true" />Baixar CSV</button>
      </PageHeader>

      <div className="filters">
        <label className="search">
          <Search aria-hidden="true" />
          <input type="search" placeholder="Buscar lançamentos e observações" aria-label="Buscar movimentações" value={query} onChange={(e) => filter({ query: e.target.value })} />
        </label>
        <select aria-label="Tipo" value={group} onChange={(e) => filter({ group: e.target.value })}>
          <option value="">Todos os tipos</option>
          {options(groups)}
        </select>
        <select aria-label="Cofrinho" value={piggy} onChange={(e) => filter({ piggy: e.target.value })}>
          <option value="">Todos os cofrinhos</option>
          {snap.piggies.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <select aria-label="Pessoa" value={person} onChange={(e) => filter({ person: e.target.value })}>
          <option value="">Todas as pessoas</option>
          {people.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
        <label className="range">De<input type="date" value={from} max={to || undefined} onChange={(e) => filter({ from: e.target.value })} /></label>
        <label className="range">Até<input type="date" value={to} min={from || undefined} onChange={(e) => filter({ to: e.target.value })} /></label>
        {filtered && (
          <button type="button" className="text-btn" onClick={() => filter(none)}>
            Limpar filtros
          </button>
        )}
      </div>

      <p className="muted small" role="status">{shown.length} {shown.length === 1 ? 'lançamento' : 'lançamentos'}</p>

      <div className="panel panel--flush">
        {shown.length ? (
          <table className="table table--ledger">
            <thead><tr><th>Data</th><th>Operação</th><th>Por</th><th className="num">Valor</th></tr></thead>
            <tbody>
              {shown.slice(0, limit).map((e) => {
                const d = describe(e);
                return (
                  <tr key={e.seq}>
                    <td className="ledger-date"><time dateTime={e.effectiveDate}>{date(e.effectiveDate)}</time></td>
                    <td className="cell-main">
                      <Glyph icon={d.icon} size="sm" />
                      <div>
                        {d.href ? <Link to={d.href} className="quiet-link">{d.text}</Link> : <span>{d.text}</span>}
                        {e.note && <small>{mask(e.note)}</small>}
                        {e.changes.length > 0 && <small>{mask(e.changes.join('; '))}</small>}
                      </div>
                    </td>
                    <td className="ledger-by">{e.actorName}</td>
                    <td className={`num ledger-amount ${d.tone ? `tone-${d.tone}` : ''}`}>{d.value}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : <Empty title="Nenhum lançamento corresponde" detail="Mude a busca ou os filtros." />}
      </div>
      {shown.length > limit && (
        <button type="button" className="btn center" onClick={() => setLimit(limit + PAGE)}>Mostrar mais lançamentos</button>
      )}
    </>
  );
}
