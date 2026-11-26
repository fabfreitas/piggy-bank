import {
  Archive, ArchiveRestore, ArrowDownLeft, ArrowLeftRight, ArrowUpRight, CalendarDays, CircleCheck, Landmark, PenLine,
  Plus, RotateCcw, ShoppingBag, Users, Wallet,
} from 'lucide-react';
import type { LedgerEntry, Piggy } from '../../shared/types.ts';
import { useApp, useFormat } from '../lib/app.tsx';
import { Link } from '../lib/router.tsx';
import {
  AvatarStack, CompletedBadge, Glyph, OwnershipBadge, PaceBadge, PaceNote, PIGGY_GLYPHS, PiggyProgress,
} from './ui.tsx';
import { atLeast } from '../../shared/permissions.ts';

export function PiggyCard({ piggy }: { piggy: Piggy }) {
  const { open } = useApp();
  const { money, date } = useFormat();
  const canAdd = piggy.status === 'active' && atLeast(piggy.myAccess, 'contribute');
  return (
    <article className={`piggy-card${piggy.status === 'archived' ? ' piggy-card--archived' : ''}`}>
      <div className="piggy-card__top">
        <Glyph icon={PIGGY_GLYPHS[piggy.icon]} />
        <div>
          <h3><Link to={`/piggy-banks/${piggy.id}`}>{piggy.name}</Link></h3>
          <div className="piggy-card__badges">
            <OwnershipBadge ownership={piggy.ownership} />
            {piggy.goal.completed && <CompletedBadge />}
            {piggy.status === 'archived' && <span className="badge">Arquivado</span>}
          </div>
        </div>
      </div>
      <p className="piggy-card__amount">{money(piggy.balanceMinor)}</p>
      {piggy.goal.spentMinor > 0 && <p className="muted piggy-card__spent">{money(piggy.goal.spentMinor)} gasto nesta meta</p>}
      <PiggyProgress piggy={piggy} />
      {piggy.goal.pace && (
        <div className="piggy-card__pace">
          <PaceBadge goal={piggy.goal} />
          <PaceNote goal={piggy.goal} />
        </div>
      )}
      <div className="piggy-card__foot">
        <span className="muted small">
          {piggy.targetDate ? <><CalendarDays aria-hidden="true" />Até {date(piggy.targetDate)}</> : 'Sem data da meta'}
        </span>
        {piggy.ownership === 'shared' && <AvatarStack names={piggy.members.map((m) => m.name)} />}
        {canAdd && (
          <button type="button" className="icon-btn icon-btn--line" aria-label={`Adicionar dinheiro a ${piggy.name}`}
            onClick={() => open({ type: 'allocate', piggyId: piggy.id })}>
            <Plus aria-hidden="true" />
          </button>
        )}
      </div>
    </article>
  );
}

export const ENTRY_GROUPS = {
  global: 'Saldo global',
  money: 'Entradas, retiradas e gastos',
  transfer: 'Transferências',
  source: 'Saldos das fontes',
  change: 'Edições e membros',
} as const;
export type EntryGroup = keyof typeof ENTRY_GROUPS;

export function entryGroup(entry: LedgerEntry): EntryGroup {
  if (entry.kind === 'global.set') return 'global';
  if (['piggy.allocate', 'piggy.withdraw', 'piggy.spend', 'piggy.draw'].includes(entry.kind)) return 'money';
  if (entry.kind === 'piggy.transfer') return 'transfer';
  if (entry.kind === 'source.balance' || entry.kind === 'source.created') return 'source';
  return 'change';
}

/** One ledger entry in words, with its icon, amount and where it links. */
export function useDescribe() {
  const { money } = useFormat();
  return (e: LedgerEntry) => {
    const amount = money(Math.abs(e.amountMinor ?? 0), e.currency);
    const balance = e.balanceMinor === null ? '' : money(e.balanceMinor, e.currency);
    const piggy = e.piggyName ?? '';
    const source = e.sourceName ?? '';
    const href = e.piggyId ? `/piggy-banks/${e.piggyId}` : e.counterPiggyId ? `/piggy-banks/${e.counterPiggyId}`
      : e.sourceId ? `/sources/${e.sourceId}` : null;
    const of = (icon: typeof Plus, text: string, value: string | null = null, tone: 'in' | 'out' | '' = '') =>
      ({ icon, text, value, tone, href });
    switch (e.kind) {
      case 'global.set': return of(Wallet, `Saldo global definido em ${balance}`, money(e.amountMinor ?? 0, e.currency, { signed: true }));
      case 'piggy.allocate': return of(ArrowDownLeft, `${amount} adicionado a ${piggy}`, `+${amount}`, 'in');
      case 'piggy.withdraw': return of(ArrowUpRight, `${amount} retirado de ${piggy}`, `−${amount}`, 'out');
      case 'piggy.transfer': return of(ArrowLeftRight, `${amount} transferido de ${piggy} para ${e.counterPiggyName}`, amount);
      case 'piggy.spend': return of(ShoppingBag, `${amount} gasto de ${piggy}`, `−${amount}`, 'out');
      case 'piggy.draw': return of(ShoppingBag, `${amount} gasto de ${piggy}, a repor`, `−${amount}`, 'out');
      case 'piggy.completed': return of(CircleCheck, `${piggy}: meta concluída`);
      case 'piggy.reopened': return of(RotateCcw, `${piggy}: meta reaberta`);
      case 'piggy.created': return of(Plus, `${piggy}: cofrinho criado`);
      case 'piggy.updated': return of(PenLine, `${piggy}: dados editados`);
      case 'piggy.access': return of(Users, `${piggy}: membros alterados`);
      case 'piggy.archived': return of(Archive, `${piggy}: cofrinho arquivado`);
      case 'piggy.restored': return of(ArchiveRestore, `${piggy}: cofrinho reativado`);
      case 'source.created': return of(Landmark, `${source}: fonte adicionada com ${balance}`, balance);
      case 'source.balance': return of(Landmark, `${source}: saldo atualizado para ${balance}`, money(e.amountMinor ?? 0, e.currency, { signed: true }));
      case 'source.updated': return of(PenLine, `${source}: fonte editada`);
      case 'source.archived': return of(Archive, `${source}: fonte arquivada`);
      case 'source.restored': return of(ArchiveRestore, `${source}: fonte reativada`);
      case 'space.created': return of(Plus, 'Espaço criado');
      case 'space.updated': return of(PenLine, 'Configurações do espaço alteradas');
      case 'member.added': return of(Users, 'Membro adicionado');
      case 'member.updated': return of(Users, 'Permissões alteradas');
      case 'member.removed': return of(Users, 'Membro removido');
    }
  };
}

export function Activity({ entries }: { entries: LedgerEntry[] }) {
  const describe = useDescribe();
  const { date } = useFormat();
  if (!entries.length) return <p className="muted">Nada aconteceu aqui ainda.</p>;
  return (
    <ol className="activity">
      {entries.map((e) => {
        const d = describe(e);
        return (
          <li key={e.seq}>
            <Glyph icon={d.icon} size="sm" />
            <div>
              <p>{d.href ? <Link to={d.href} className="quiet-link">{d.text}</Link> : d.text}</p>
              <p className="muted small">
                <time dateTime={e.effectiveDate}>{date(e.effectiveDate)}</time> · {e.actorName}
                {e.note && <> · {e.note}</>}
              </p>
              {e.changes.length > 0 && <p className="muted small">{e.changes.join('; ')}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
