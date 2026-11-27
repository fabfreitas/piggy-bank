import {
  Archive, ArchiveRestore, ArrowDownLeft, ArrowLeftRight, ArrowUpRight, CircleCheck, Landmark, PenLine,
  Plus, RotateCcw, ShoppingBag, Users, Wallet,
} from 'lucide-react';
import { monthName } from '../../shared/date.ts';
import { atLeast } from '../../shared/permissions.ts';
import type { LedgerEntry, Piggy } from '../../shared/types.ts';
import { useApp, useFormat } from '../lib/app.tsx';
import { Link } from '../lib/router.tsx';
import {
  AvatarStack, CompletedBadge, Glyph, GoalRing, OwnershipBadge, PaceBadge, PaceNote, PIGGY_GLYPHS,
} from './ui.tsx';

/**
 * One goal: its ring, what it holds, where it stands, who sees it and, when this
 * month's amount is missing, the way to add it. A list that is already grouped
 * by ownership leaves the ownership badge out. The caller says which heading
 * level the name takes under its own headings.
 */
export function PiggyCard({ piggy, grouped = false, heading: Heading = 'h3' }: {
  piggy: Piggy; grouped?: boolean; heading?: 'h2' | 'h3' | 'h4';
}) {
  const { snap, open } = useApp();
  const { money, date } = useFormat();
  const active = piggy.status === 'active';
  const canAdd = active && atLeast(piggy.myAccess, 'contribute');
  const due = active ? piggy.plan.dueMinor : 0;
  const shared = piggy.ownership === 'shared';
  // In a space of one's own everything is private, so nothing needs setting apart.
  const apart = !shared && snap.space.kind === 'household';
  const add = () => open({ type: 'allocate', piggyId: piggy.id });
  const Icon = PIGGY_GLYPHS[piggy.icon];
  return (
    <article className={`goal${apart ? ' goal--private' : ''}${active ? '' : ' goal--archived'}`}>
      <Heading className="goal__name">
        {/* without a target the icon stands in the ring's place, so it is not repeated here */}
        {piggy.targetMinor !== null && <Icon aria-hidden="true" />}
        <Link to={`/piggy-banks/${piggy.id}`}>{piggy.name}</Link>
      </Heading>
      <GoalRing piggy={piggy} />
      <div className="goal__figures">
        <p className="goal__amount">{money(piggy.balanceMinor)}</p>
        <p className="goal__target">
          {piggy.targetMinor === null ? 'Sem meta' : `de ${money(piggy.targetMinor, undefined, { whole: true })}`}
        </p>
        <div className="goal__when">
          <p className="goal__date">{piggy.targetDate ? `Até ${date(piggy.targetDate)}` : 'Sem data da meta'}</p>
          <div className="goal__status">
            {!grouped && <OwnershipBadge ownership={piggy.ownership} />}
            {piggy.goal.completed && <CompletedBadge />}
            {!active && <span className="badge">Arquivado</span>}
            <PaceBadge goal={piggy.goal} />
            {piggy.goal.pace === 'new' && <span className="badge">Meta nova</span>}
          </div>
        </div>
        {piggy.goal.spentMinor > 0 && <p className="goal__date">{money(piggy.goal.spentMinor)} gasto nesta meta</p>}
      </div>
      <div className="goal__foot">
        {/* one figure at a time: what this month lacks takes the place of the monthly pace */}
        {(due === 0 || piggy.goal.overdue) && <PaceNote goal={piggy.goal} />}
        {due > 0 && (
          <div className={`goal__due${canAdd ? '' : ' goal__due--plain'}`}>
            <p>Faltam <strong>{money(due)}</strong> em {monthName(snap.me.today)}</p>
            {canAdd && (
              <button type="button" className="btn btn--sm" aria-label={`Adicionar dinheiro a ${piggy.name}`} onClick={add}>
                <Plus aria-hidden="true" /><span>Adicionar</span>
              </button>
            )}
          </div>
        )}
        {(shared || (canAdd && due === 0)) && (
          <div className="goal__people">
            {shared && <AvatarStack names={piggy.members.map((m) => m.name)} />}
            {canAdd && due === 0 && (
              <button type="button" className="icon-btn icon-btn--line goal__add" aria-label={`Adicionar dinheiro a ${piggy.name}`} onClick={add}>
                <Plus aria-hidden="true" />
              </button>
            )}
          </div>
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
