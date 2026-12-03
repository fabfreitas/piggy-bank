import {
  Archive, ArchiveRestore, ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Banknote, CircleCheck, Landmark, Lock, PenLine,
  Plus, RotateCcw, ShoppingBag, Trash2, Users, Wallet,
} from 'lucide-react';
import { monthName } from '../../shared/date.ts';
import { percentOf, percentText } from '../../shared/money.ts';
import { atLeast, mayCorrect, MONEY_MOVES } from '../../shared/permissions.ts';
import type { LedgerEntry, Piggy } from '../../shared/types.ts';
import { useApp, useFormat } from '../lib/app.tsx';
import { useMask } from '../lib/privacy.ts';
import { Link } from '../lib/router.tsx';
import {
  AvatarStack, CompletedBadge, Glyph, PaceBadge, PaceNote, paymentText, PIGGY_GLYPHS, Ticks,
} from './ui.tsx';

/**
 * One goal: what it holds, how far along it is as a row of ticks, where it
 * stands and, when this month's amount is missing, the way to add it. A goal
 * only its owner sees says so. One paid in installments also says what is still
 * owed. The caller says which heading level the name takes under its own headings.
 */
export function PiggyCard({ piggy, heading: Heading = 'h3' }: { piggy: Piggy; heading?: 'h2' | 'h3' | 'h4' }) {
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
  const month = monthName(snap.me.today);
  const paying = piggy.objective === 'installment';
  return (
    <article className={`goal${apart ? ' goal--private' : ''}${active ? '' : ' goal--archived'}`}>
      <div className="goal__head">
        <Heading className="goal__name">
          <Icon aria-hidden="true" />
          <Link to={`/piggy-banks/${piggy.id}`}>{piggy.name}</Link>
        </Heading>
        {canAdd && due === 0 && (
          <button type="button" className="goal__tool" aria-label={`Adicionar dinheiro a ${piggy.name}`} title="Adicionar dinheiro" onClick={add}>
            <Plus aria-hidden="true" />
          </button>
        )}
        <ArrowUpRight className="goal__open" aria-hidden="true" />
      </div>

      <div className="goal__summary">
        <p className="goal__figures">
          <span className="big">{money(piggy.balanceMinor)}</span>{' '}
          <small>
            {paying ? 'no cofrinho'
              : piggy.targetMinor === null ? 'sem meta' : `de ${money(piggy.targetMinor, undefined, { whole: true })}`}
          </small>
        </p>
        <div className="goal__status">
          {piggy.goal.completed && <CompletedBadge objective={piggy.objective} />}
          {!active && <span className="badge">Arquivado</span>}
          <PaceBadge goal={piggy.goal} />
          {piggy.goal.pace === 'new' && <span className="badge">Meta nova</span>}
          {apart && <span className="badge badge--private"><Lock aria-hidden="true" />{snap.me.readOnly ? 'Pessoal' : 'Só você'}</span>}
        </div>
      </div>

      {paying && piggy.targetMinor !== null && (
        <p className="goal__owed">
          <span>
            {piggy.goal.completed ? 'Pago' : 'Falta pagar'}{' '}
            <strong>{money(piggy.goal.completed ? piggy.goal.savedMinor : piggy.goal.remainingMinor!)}</strong>
          </span>
          <small>meta de {money(piggy.targetMinor, undefined, { whole: true })}</small>
        </p>
      )}

      {piggy.targetMinor === null ? <p className="goal__open-ended">Guarde no seu ritmo: não há valor a alcançar.</p> : (
        <Ticks percent={percentOf(piggy.goal.savedMinor, piggy.targetMinor)} text={percentText(piggy.goal.savedMinor, piggy.targetMinor)}
          label={`${paying ? 'Pagamento' : 'Progresso'} de ${piggy.name}`} done={piggy.goal.completed} />
      )}

      <div className="goal__meta">
        <p>{piggy.targetDate ? `Até ${date(piggy.targetDate)}` : 'Sem data da meta'}</p>
        {shared && <AvatarStack names={piggy.members.map((m) => m.name)} />}
      </div>
      {piggy.goal.payment && (
        <p className="muted small">{paymentText(piggy.goal.payment)}</p>
      )}
      {!paying && piggy.goal.spentMinor > 0 && <p className="muted small">{money(piggy.goal.spentMinor)} gasto nesta meta</p>}

      {/* one figure at a time: what this month lacks takes the place of the monthly pace */}
      <div className="goal__foot">
        {(due === 0 || piggy.goal.overdue) && <PaceNote goal={piggy.goal} />}
        {due > 0 && (canAdd ? (
          <button type="button" className="goal__due" aria-label={`Adicionar dinheiro a ${piggy.name}. Faltam ${money(due)} em ${month}`} onClick={add}>
            <span>{paying ? 'Adicionar' : 'Faltam'} <strong>{money(due)}</strong> em {month}</span><Plus aria-hidden="true" />
          </button>
        ) : <p className="muted small">Faltam <strong>{money(due)}</strong> em {month}</p>)}
      </div>
    </article>
  );
}

export const ENTRY_GROUPS = {
  global: 'Saldo global (antigo)',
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
export function useDescribe(format?: Parameters<typeof useFormat>[0]) {
  const { money } = useFormat(format);
  const { snap } = useApp();
  return (e: LedgerEntry) => {
    // A spend of a piggy bank that pays something off reads as an installment.
    const paying = snap.piggies.find((p) => p.id === e.piggyId)?.objective === 'installment';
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
      case 'piggy.spend':
      case 'piggy.draw': return paying
        ? of(Banknote, `Parcela de ${amount} paga com ${piggy}`, `−${amount}`, 'out')
        : of(ShoppingBag, `${amount} gasto de ${piggy}${e.kind === 'piggy.draw' ? ', a repor' : ''}`, `−${amount}`, 'out');
      case 'piggy.entry_edited': return of(PenLine, `${piggy}: lançamento corrigido`);
      case 'piggy.entry_deleted': return of(Trash2, `${piggy}: lançamento apagado`);
      case 'piggy.completed': return of(CircleCheck, `${piggy}: ${paying ? 'dívida quitada' : 'meta concluída'}`);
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

/** Whether this person may edit or delete the entry. The server enforces the same rule. */
function useCorrectable() {
  const { snap } = useApp();
  return (e: LedgerEntry) => {
    if (!MONEY_MOVES.includes(e.kind)) return false;
    const ids = e.kind === 'piggy.transfer' ? [e.piggyId, e.counterPiggyId] : [e.piggyId];
    const touched = ids.map((id) => snap.piggies.find((p) => p.id === id));
    return touched.every((p) => p?.status === 'active')
      && mayCorrect({ own: e.actorId === snap.me.userId, access: touched.map((p) => p!.myAccess) });
  };
}

/** `editable` offers to edit or delete the money movements this person may change. */
export function Activity({ entries, editable = false }: { entries: LedgerEntry[]; editable?: boolean }) {
  const { open } = useApp();
  const correctable = useCorrectable();
  const describe = useDescribe();
  const { date } = useFormat();
  const mask = useMask();
  if (!entries.length) return <p className="muted">Nada aconteceu aqui ainda.</p>;
  return (
    <ol className="activity">
      {entries.map((e) => {
        const d = describe(e);
        return (
          <li key={e.seq}>
            <Glyph icon={d.icon} size="sm" />
            <div className="activity__text">
              <p>{d.href ? <Link to={d.href} className="quiet-link">{d.text}</Link> : d.text}</p>
              <p className="muted small">
                <time dateTime={e.effectiveDate}>{date(e.effectiveDate)}</time> · {e.actorName}
                {e.note && <> · {mask(e.note)}</>}
              </p>
              {e.changes.length > 0 && <p className="muted small">{mask(e.changes.join('; '))}</p>}
            </div>
            {editable && correctable(e) && (
              <div className="activity__tools">
                <button type="button" className="icon-btn" title="Editar" aria-label={`Editar lançamento: ${d.text}, ${date(e.effectiveDate)}`}
                  onClick={() => open({ type: 'entry-edit', seq: e.seq })}>
                  <PenLine aria-hidden="true" />
                </button>
                <button type="button" className="icon-btn" title="Apagar" aria-label={`Apagar lançamento: ${d.text}, ${date(e.effectiveDate)}`}
                  onClick={() => open({ type: 'entry-delete', seq: e.seq })}>
                  <Trash2 aria-hidden="true" />
                </button>
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
