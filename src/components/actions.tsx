// Every money operation and edit, each as one dialog.
import { ArrowLeftRight, Landmark, PiggyBank, Plus } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { nextCycle } from '../../shared/duplicate.ts';
import { withdrawableOn } from '../../shared/history.ts';
import { CURRENCIES, parseAmount, sum, toInputString, type Currency } from '../../shared/money.ts';
import { ACCESS_LEVELS, atLeast, MONEY_MOVES, whyNotPersonal } from '../../shared/permissions.ts';
import {
  CATEGORIES, ICON_LABELS, OBJECTIVES, PIGGY_ICONS, PRIORITIES, SOURCE_ALREADY_UPDATED, SOURCE_TYPES,
  type AccessLevel, type LedgerEntry, type Member, type Piggy, type Source,
} from '../../shared/types.ts';
import { useApp, useFormat, type Action } from '../lib/app.tsx';
import { navigate } from '../lib/router.tsx';
import {
  Alert, AmountInput, Check, Dialog, Form, Input, options, Select, TextArea, useForm, type FormState,
} from './form.tsx';
import { useDescribe } from './cards.tsx';
import { PIGGY_GLYPHS } from './ui.tsx';

function amountOrNull(text: string, currency: Currency): number | null {
  try {
    return parseAmount(text, currency);
  } catch {
    return null;
  }
}

/** What each quick action needs before it can run; the reason is shown when it cannot. */
export function useQuickActions() {
  const { snap, open } = useApp();
  const { permissions, readOnly } = snap.me;
  const usable = snap.piggies.filter((p) => p.status === 'active' && atLeast(p.myAccess, 'contribute'));
  const sources = snap.sources.filter((s) => s.status === 'active' && s.canManage);
  const reason = (ok: boolean, why: string) => (readOnly ? 'Esta visão é somente leitura' : ok ? null : why);
  return [
    {
      id: 'piggy', label: 'Criar cofrinho', icon: PiggyBank, run: () => open({ type: 'piggy-new' }),
      blocked: reason(permissions.includes('createPersonal') || permissions.includes('createShared'), 'Você não pode criar cofrinhos aqui'),
    },
    {
      id: 'allocate', label: 'Adicionar dinheiro', icon: Plus, run: () => open({ type: 'allocate' }),
      blocked: reason(usable.length > 0, 'Não há cofrinho que você possa usar'),
    },
    {
      id: 'source', label: 'Atualizar uma fonte', icon: Landmark, run: () => open({ type: 'source-balance' }),
      blocked: reason(sources.length > 0, 'Não há fonte que você possa atualizar'),
    },
    {
      id: 'transfer', label: 'Transferir', icon: ArrowLeftRight, run: () => open({ type: 'transfer' }),
      blocked: reason(usable.length > 1, 'Uma transferência precisa de dois cofrinhos'),
    },
  ];
}

export function ActionDialog({ action }: { action: Action }) {
  const { open, snap } = useApp();
  const close = () => open(null);
  const piggy = (id: string) => snap.piggies.find((p) => p.id === id);
  const source = (id: string) => snap.sources.find((s) => s.id === id);

  switch (action.type) {
    case 'quick': return <QuickDialog close={close} />;
    case 'piggy-new': return <PiggyDialog close={close} ownership={action.ownership} />;
    case 'piggy-edit': {
      const found = piggy(action.piggyId);
      return found ? <PiggyDialog close={close} piggy={found} /> : <Gone close={close} />;
    }
    case 'allocate': return <MoveDialog close={close} mode="allocate" piggyId={action.piggyId} />;
    case 'withdraw': return <MoveDialog close={close} mode="withdraw" piggyId={action.piggyId} />;
    case 'transfer': return <TransferDialog close={close} fromId={action.fromId} />;
    case 'piggy-duplicate': {
      const found = piggy(action.piggyId);
      return found ? <PiggyDialog close={close} copyOf={found} /> : <Gone close={close} />;
    }
    case 'spend': {
      const found = piggy(action.piggyId);
      return found ? <SpendDialog close={close} piggy={found} /> : <Gone close={close} />;
    }
    case 'entry-edit': return <EntryDialog key={action.seq} close={close} seq={action.seq} mode="edit" />;
    case 'entry-delete': return <EntryDialog key={action.seq} close={close} seq={action.seq} mode="delete" />;
    case 'archive': {
      const found = piggy(action.piggyId);
      return found ? <ArchiveDialog close={close} piggy={found} /> : <Gone close={close} />;
    }
    case 'access': {
      const found = piggy(action.piggyId);
      return found ? <AccessDialog close={close} piggy={found} /> : <Gone close={close} />;
    }
    case 'source-new': return <SourceDialog close={close} />;
    case 'source-edit':
      return source(action.sourceId) ? <SourceDialog close={close} sourceId={action.sourceId} /> : <Gone close={close} />;
    case 'source-balance': return <BalanceDialog close={close} sourceId={action.sourceId} />;
    case 'source-archive': {
      const found = source(action.sourceId);
      return found ? <ArchiveSourceDialog close={close} source={found} /> : <Gone close={close} />;
    }
    case 'space-new': return <SpaceDialog close={close} />;
  }
}

type Close = { close: () => void };

/** What the dialog was about is no longer open to this person, so it closes and says so. */
function Gone({ close }: Close) {
  const { toast } = useApp();
  useEffect(() => {
    close();
    toast('Esse item não está mais disponível.');
  }, []);
  return null;
}

/** A confirmation covers the figure on screen when it was given. If that changes, it is asked again. */
function useReconfirm(form: FormState, field: string, figure: number) {
  const seen = useRef(figure);
  const [withdrawn, setWithdrawn] = useState(false);
  useEffect(() => {
    if (seen.current === figure) return;
    seen.current = figure;
    if (!form.values[field]) return;
    form.set(field, false);
    setWithdrawn(true);
  });
  return withdrawn && !form.values[field] && (
    <p className="muted small" role="status">Os valores mudaram. Confira e confirme de novo.</p>
  );
}

function QuickDialog({ close }: Close) {
  const actions = useQuickActions();
  return (
    <Dialog title="Ações rápidas" onClose={close}>
      <ul className="action-list">
        {actions.map((a) => (
          <li key={a.id}>
            <button type="button" disabled={a.blocked !== null} onClick={a.run}>
              <a.icon aria-hidden="true" />
              <span>{a.label}{a.blocked && <small>{a.blocked}</small>}</span>
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

type FigureRow = [label: string, value: string, bad?: boolean];

function Figures({ rows }: { rows: FigureRow[] }) {
  return (
    <dl className="figures" aria-live="polite">
      {rows.map(([label, value, bad]) => (
        <div key={label} className={bad ? 'figures__bad' : undefined}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Shown when an amount is larger than the available balance. The server enforces the same rule. */
function Shortfall({ amount }: { amount: number | null }) {
  const { snap } = useApp();
  const { money } = useFormat();
  const available = snap.summary.availableMinor;
  if (amount === null || amount <= available) return null;
  return (
    <Alert tone="warning">
      <strong>{money(amount - available)} acima do disponível.</strong>{' '}
      {available > 0 ? `Reduza o valor para ${money(available)} ou menos.` : 'Não há nada disponível para separar.'}{' '}
      {snap.me.permissions.includes('manageSources')
        ? 'Se há mais dinheiro, atualize ou adicione uma fonte.'
        : 'Se há mais dinheiro, quem cuida das fontes pode atualizá-las.'}
    </Alert>
  );
}

/**
 * How much the piggy banks would hold beyond the sources after `takenMinor`
 * leaves one that counts toward the total; 0 when nothing would be missing.
 */
const missingAfter = (takenMinor: number, availableMinor: number, counts: boolean) =>
  (counts && takenMinor > 0 ? Math.max(takenMinor - availableMinor, 0) : 0);

/** Asks for a yes to the exact amount that will be missing. The server enforces the same rule. */
function ConfirmShortfall({ missing, reconfirm }: { missing: number; reconfirm: ReactNode }) {
  const { money } = useFormat();
  return (
    <>
      <Alert tone="warning">
        Os cofrinhos vão ficar com {money(missing)} a mais do que há nas fontes. Nada novo pode ser separado
        enquanto a diferença existir.
      </Alert>
      <Check name="acknowledgeShortfall">Confirmar que vão faltar {money(missing)}</Check>
      {reconfirm}
    </>
  );
}

function MoveDialog({ close, mode, piggyId }: Close & { mode: 'allocate' | 'withdraw'; piggyId?: string | undefined }) {
  const { snap, command } = useApp();
  const { money, date } = useFormat();
  const { currency } = snap.space;
  const choices = snap.piggies.filter((p) => p.status === 'active' && atLeast(p.myAccess, 'contribute'));
  const form = useForm({
    piggyId: piggyId ?? choices[0]?.id ?? '', amount: '', effectiveDate: snap.me.today, note: '',
  });
  const piggy = choices.find((p) => p.id === form.values.piggyId);
  const amount = form.values.amount ? amountOrNull(form.values.amount, currency) : null;
  const adding = mode === 'allocate';
  const { availableMinor } = snap.summary;
  const delta = adding ? (amount ?? 0) : -(amount ?? 0);
  const day = form.values.effectiveDate as string;
  // A withdrawal cannot take, on its date, money that was not there yet. The server enforces the same rule.
  const limit = !adding && piggy && day ? withdrawableOn(piggy.id, snap.ledger, day) : null;
  const tooEarly = limit !== null && amount !== null && amount <= piggy!.balanceMinor && amount > limit;
  const blocked = tooEarly || (adding && amount !== null && amount > availableMinor);

  return (
    <Dialog title={adding ? 'Adicionar dinheiro' : 'Retirar dinheiro'} onClose={close}>
      <Form form={form} submit={adding ? 'Adicionar' : 'Retirar'} onCancel={close}
        disabled={blocked || !piggy || !day}
        onSubmit={form.submit(async (v) => {
          await command(`piggy.${mode}`, v, adding ? `Adicionado a ${piggy!.name}` : `Retirado de ${piggy!.name}`, form.opId);
          close();
        })}>
        <Select name="piggyId" label="Cofrinho">
          {choices.map((p) => <option key={p.id} value={p.id}>{p.name} ({money(p.balanceMinor)})</option>)}
          {!piggy && <option value={form.values.piggyId}>Escolha um cofrinho</option>}
        </Select>
        <AmountInput name="amount" label="Valor" currency={currency} data-autofocus />
        {/* A date typed halfway reads as empty, which the server would take for today. */}
        <Input name="effectiveDate" label="Data do movimento" type="date" max={snap.me.today}
          hint={day ? undefined : 'Preencha a data completa para continuar.'} />
        {tooEarly && (
          <Alert tone="warning">
            <strong>Com a data de {date(day)}, dá para retirar no máximo {money(limit)}.</strong>{' '}
            Reduza o valor ou escolha uma data em que o dinheiro já estava no cofrinho.
          </Alert>
        )}
        {piggy && (
          <Figures rows={[
            [`${piggy.name}, depois`, money(piggy.balanceMinor + delta), piggy.balanceMinor + delta < 0],
            ['Disponível depois', money(availableMinor - delta), availableMinor - delta < 0],
          ]} />
        )}
        {adding && <Shortfall amount={amount} />}
        {!adding && (
          <p className="muted small">
            O dinheiro volta para o saldo disponível. Se ele já foi pago a alguém, use{' '}
            {piggy?.objective === 'installment' ? 'Pagar parcela' : 'Gastar'} no cofrinho.
          </p>
        )}
        <Input name="note" label="Observação (opcional)" maxLength={300} />
      </Form>
    </Dialog>
  );
}

/** Records money that was paid out of a piggy bank. The server lowers it and the source together. */
function SpendDialog({ close, piggy }: Close & { piggy: Piggy }) {
  const { snap, command } = useApp();
  const { money } = useFormat();
  const { currency, kind } = snap.space;
  const { availableMinor } = snap.summary;
  const choices = snap.sources.filter((s) => s.status === 'active' && s.canManage && s.currency === currency);
  const paying = piggy.objective === 'installment';
  const owed = piggy.goal.remainingMinor ?? 0;
  // An installment starts at the monthly amount, when there is one that can be paid.
  const monthly = piggy.plan.monthlyMinor;
  const usual = monthly !== null && monthly <= piggy.balanceMinor && monthly <= owed ? monthly : null;
  const start = paying ? usual : piggy.balanceMinor;
  const form = useForm({
    sourceId: '', amount: start === null ? '' : toInputString(start, currency), effectiveDate: snap.me.today, note: '',
    refill: !paying && piggy.category === 'emergency', completeGoal: false,
  });
  const source = choices.find((s) => s.id === form.values.sourceId);
  const updated = form.values.sourceId === SOURCE_ALREADY_UPDATED;
  // Not earlier than the last record this entry has to follow.
  const earliest = [
    source?.updatedOn,
    ...snap.ledger
      .filter((e) => e.amountMinor !== null && (e.piggyId === piggy.id || e.counterPiggyId === piggy.id))
      .map((e) => e.effectiveDate),
  ].filter((d): d is string => d !== undefined).sort().at(-1);
  const amount = amountOrNull(form.values.amount, currency) ?? 0;
  const left = piggy.balanceMinor - amount;
  const beyond = source !== undefined && amount > source.balanceMinor;
  const hint = updated ? 'Só o cofrinho diminui, então o disponível sobe. Use quando o saldo da fonte já não inclui este valor.'
    : choices.length === 0 ? 'Você não pode alterar nenhuma fonte. Se o saldo dela ainda não foi reduzido, peça a quem pode.'
      : kind === 'household' && piggy.ownership === 'personal' && source?.visibility === 'shared'
        ? 'Quem vê esta fonte verá a redução, sem o nome do cofrinho nem o motivo.' : undefined;
  return (
    <Dialog title={paying ? `Pagar parcela de ${piggy.name}` : `Gastar de ${piggy.name}`} onClose={close}>
      <p className="muted">
        {paying ? 'Para uma parcela' : 'Para dinheiro'} que já saiu das suas contas. O cofrinho e a fonte que pagou
        diminuem juntos, então o saldo disponível não muda{paying && ', e o que falta pagar diminui'}.
      </p>
      <Form form={form} submit={paying ? 'Registrar pagamento' : 'Registrar gasto'} onCancel={close}
        disabled={left < 0 || beyond || (!source && !updated)}
        onSubmit={form.submit(async (v) => {
          await command('piggy.spend', { piggyId: piggy.id, ...v, completeGoal: !v.refill && v.completeGoal },
            `${paying ? 'Pagamento' : 'Gasto'} registrado em ${piggy.name}`, form.opId);
          close();
        })}>
        <AmountInput name="amount" label={paying ? 'Valor pago' : 'Valor gasto'} currency={currency} data-autofocus />
        <Select name="sourceId" label="De que fonte saiu o dinheiro?" hint={hint}>
          <option value="">Escolha uma fonte</option>
          {choices.map((s) => <option key={s.id} value={s.id}>{s.name} ({money(s.balanceMinor)})</option>)}
          <option value={SOURCE_ALREADY_UPDATED}>Já atualizei a fonte</option>
          {/* A source that stopped being a choice while the form was open. */}
          {form.values.sourceId && !source && !updated && <option value={form.values.sourceId}>Escolha uma fonte</option>}
        </Select>
        {beyond && (
          <Alert tone="warning">
            {source.name} tem só {money(source.balanceMinor)}. Atualize o saldo dela primeiro ou escolha outra fonte.
          </Alert>
        )}
        <Figures rows={[
          [`${piggy.name}, depois`, money(left), left < 0],
          ...(paying ? [['Falta pagar, depois', money(Math.max(owed - amount, 0))]] satisfies FigureRow[] : []),
          ...(source ? [
            [`${source.name}, depois`, money(source.balanceMinor - amount), beyond],
            ['Disponível, sem mudança', money(availableMinor), availableMinor < 0],
          ] satisfies FigureRow[] : []),
          ...(updated ? [
            ['Disponível depois', money(availableMinor + amount), availableMinor + amount < 0],
          ] satisfies FigureRow[] : []),
        ]} />
        {paying && !piggy.goal.completed && amount > owed && (
          <Alert tone="info">{money(amount - owed)} acima do que falta. A dívida fica quitada.</Alert>
        )}
        <Input name="note" label={paying ? 'Descrição do pagamento' : 'Em que foi gasto?'} maxLength={300} />
        <Input name="effectiveDate" label="Data do pagamento" type="date" min={earliest} max={snap.me.today} />
        {!paying && <Check name="refill">Vou precisar juntar este valor de novo, então o progresso diminui</Check>}
        {!form.values.refill && !piggy.goal.completed && (
          <Check name="completeGoal">{paying ? 'Este pagamento quita a dívida' : 'Isto conclui a meta'}</Check>
        )}
      </Form>
    </Dialog>
  );
}

function TransferDialog({ close, fromId }: Close & { fromId?: string | undefined }) {
  const { snap, command } = useApp();
  const { money } = useFormat();
  const { currency } = snap.space;
  const choices = snap.piggies.filter((p) => p.status === 'active' && atLeast(p.myAccess, 'contribute'));
  const start = fromId ?? choices.find((p) => p.balanceMinor > 0)?.id ?? choices[0]?.id ?? '';
  const form = useForm({ fromId: start, toId: choices.find((p) => p.id !== start)?.id ?? '', amount: '', note: '' });
  const from = choices.find((p) => p.id === form.values.fromId);
  const to = choices.find((p) => p.id === form.values.toId);
  const amount = amountOrNull(form.values.amount, currency) ?? 0;
  return (
    <Dialog title="Transferir entre cofrinhos" onClose={close}>
      <p className="muted">Leva um valor de uma meta para outra. O total alocado e o saldo disponível não mudam.</p>
      <Form form={form} submit="Transferir" onCancel={close} onSubmit={form.submit(async (v) => {
        await command('piggy.transfer', v, `Transferido para ${to?.name}`, form.opId);
        close();
      })}>
        <Select name="fromId" label="De">
          {choices.map((p) => <option key={p.id} value={p.id}>{p.name} ({money(p.balanceMinor)})</option>)}
          {!from && <option value={form.values.fromId}>Escolha um cofrinho</option>}
        </Select>
        <Select name="toId" label="Para">
          {choices.filter((p) => p.id !== form.values.fromId).map((p) => (
            <option key={p.id} value={p.id}>{p.name} ({money(p.balanceMinor)})</option>
          ))}
          {to === undefined || to.id === form.values.fromId ? <option value={form.values.toId}>Escolha um cofrinho</option> : null}
        </Select>
        <AmountInput name="amount" label="Valor" currency={currency} data-autofocus />
        {from && to && from.id !== to.id && (
          <Figures rows={[
            [`${from.name}, depois`, money(from.balanceMinor - amount), from.balanceMinor < amount],
            [`${to.name}, depois`, money(to.balanceMinor + amount)],
          ]} />
        )}
        <Input name="note" label="Observação (opcional)" maxLength={300} />
      </Form>
    </Dialog>
  );
}

/**
 * Keeps the entry as it was last seen: deleting it takes it out of the data
 * before the dialog closes. If someone else deleted it, the server says so.
 */
function EntryDialog({ close, seq, mode }: Close & { seq: number; mode: 'edit' | 'delete' }) {
  const { snap } = useApp();
  const found = snap.ledger.find((e) => e.seq === seq);
  const last = useRef(found);
  if (found) last.current = found;
  const entry = last.current;
  if (!entry) return <Gone close={close} />;
  return mode === 'edit' ? <EditEntryDialog close={close} entry={entry} /> : <DeleteEntryDialog close={close} entry={entry} />;
}

/** The source balance a spend lowered, when this person can see that source. */
function usePaidFrom(entry: LedgerEntry): string | null {
  const { snap } = useApp();
  if (entry.kind !== 'piggy.spend' && entry.kind !== 'piggy.draw') return null;
  return snap.ledger.find((e) => e.seq === entry.seq + 1 && e.kind === 'source.balance'
    && e.createdAt === entry.createdAt && e.amountMinor === -entry.amountMinor!)?.sourceName ?? null;
}

function EditEntryDialog({ close, entry }: Close & { entry: LedgerEntry }) {
  const { snap, command } = useApp();
  const describe = useDescribe();
  const { date } = useFormat();
  const source = usePaidFrom(entry);
  const spend = entry.kind === 'piggy.spend' || entry.kind === 'piggy.draw';
  const paying = spend && snap.piggies.find((p) => p.id === entry.piggyId)?.objective === 'installment';
  const form = useForm({
    amount: toInputString(entry.amountMinor!, entry.currency), effectiveDate: entry.effectiveDate, note: entry.note,
    refill: entry.kind === 'piggy.draw',
  }, { follow: true });
  return (
    <Dialog title="Editar lançamento" onClose={close}>
      <p className="muted">{describe(entry).text}, em {date(entry.effectiveDate)}.</p>
      <Form form={form} submit="Salvar alterações" onCancel={close} disabled={!form.values.effectiveDate}
        onSubmit={form.submit(async (v) => {
          await command('entry.edit', { seq: entry.seq, ...v }, 'Lançamento corrigido', form.opId);
          close();
        })}>
        <AmountInput name="amount" label="Valor" currency={entry.currency} data-autofocus />
        {/* A date typed halfway reads as empty. */}
        <Input name="effectiveDate" label="Data" type="date" max={snap.me.today}
          hint={form.values.effectiveDate ? undefined : 'Preencha a data completa para continuar.'} />
        <Input name="note" maxLength={300}
          label={paying ? 'Descrição do pagamento' : spend ? 'Em que foi gasto?' : 'Observação (opcional)'} />
        {spend && !paying && <Check name="refill">Vou precisar juntar este valor de novo, então o progresso diminui</Check>}
        {source && (
          <p className="muted small">
            O saldo de {source} acompanha a mudança de valor ou data. Se ele foi atualizado depois deste{' '}
            {paying ? 'pagamento' : 'gasto'}, o saldo atual continua como está.
          </p>
        )}
        <p className="muted small">
          Para trocar de cofrinho{spend && ' ou de fonte'}, apague este lançamento e registre outro.
        </p>
      </Form>
    </Dialog>
  );
}

function DeleteEntryDialog({ close, entry }: Close & { entry: LedgerEntry }) {
  const { snap, command } = useApp();
  const describe = useDescribe();
  const { date } = useFormat();
  const source = usePaidFrom(entry);
  const form = useForm({});
  const piggy = entry.piggyName;
  const paying = snap.piggies.find((p) => p.id === entry.piggyId)?.objective === 'installment';
  const spendEffect = `O valor volta para ${piggy}${paying ? ' e deixa de contar como pago' : ''}.`;
  const effect = {
    'piggy.allocate': `O valor sai de ${piggy} e volta ao disponível.`,
    'piggy.withdraw': `O valor volta para ${piggy} e sai do disponível.`,
    'piggy.transfer': `O valor volta de ${entry.counterPiggyName} para ${piggy}.`,
    'piggy.spend': spendEffect,
    'piggy.draw': spendEffect,
  }[entry.kind as string];
  return (
    <Dialog title="Apagar lançamento" onClose={close}>
      <p><strong>{describe(entry).text}</strong>, em {date(entry.effectiveDate)}.</p>
      <p className="muted">
        {effect}
        {source && ` A redução em ${source} é desfeita; se o saldo dela foi atualizado depois, o saldo atual continua como está.`}
      </p>
      <p className="muted">Não dá para desfazer. O histórico guarda que o lançamento foi apagado, e por quem.</p>
      <Form form={form} submit="Apagar lançamento" pending="Apagando" danger onCancel={close}
        onSubmit={form.submit(async () => {
          await command('entry.delete', { seq: entry.seq }, 'Lançamento apagado', form.opId);
          close();
        })} />
    </Dialog>
  );
}

function AccessFields({ form, members, ownerId }: { form: FormState; members: Member[]; ownerId: string }) {
  const access = form.values.access as Record<string, AccessLevel | ''>;
  return (
    <fieldset className="access">
      <legend>Quem pode abrir</legend>
      {members.filter((m) => m.active).map((m) => {
        const fixed = m.userId === ownerId || m.role === 'owner';
        const id = `access-${m.userId}`;
        return (
          <div className="access__row" key={m.userId}>
            <label htmlFor={id}>{m.name}</label>
            <select id={id} name="access" disabled={fixed}
              value={fixed ? 'manage' : m.role === 'viewer' && access[m.userId] ? 'view' : access[m.userId] ?? ''}
              onChange={(e) => form.set('access', { ...access, [m.userId]: e.target.value })}>
              <option value="">Sem acesso</option>
              {(m.role === 'viewer' && !fixed ? [['view', ACCESS_LEVELS.view] as const] : Object.entries(ACCESS_LEVELS))
                .map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
        );
      })}
      {form.error?.field === 'access' && <p className="field__error">{form.error.message}</p>}
    </fieldset>
  );
}

/** Someone who left the space while the form was open is not sent. */
const accessList = (access: Record<string, string>, members: Member[]) =>
  Object.entries(access).filter(([userId, level]) => level && members.some((m) => m.userId === userId))
    .map(([userId, level]) => ({ userId, level }));

function AccessDialog({ close, piggy }: Close & { piggy: Piggy }) {
  const { snap, command } = useApp();
  const form = useForm({ access: Object.fromEntries(piggy.members.map((m) => [m.userId, m.level])) }, { follow: true });
  return (
    <Dialog title={`Membros de ${piggy.name}`} onClose={close}>
      <p className="muted">Quem criou o cofrinho e os proprietários do espaço sempre têm acesso total.</p>
      <Form form={form} submit="Salvar membros" onCancel={close} onSubmit={form.submit(async (v) => {
        await command('piggy.access', { piggyId: piggy.id, access: accessList(v.access, snap.members) }, 'Membros salvos', form.opId);
        close();
      })}>
        <AccessFields form={form} members={snap.members} ownerId={piggy.ownerId} />
      </Form>
    </Dialog>
  );
}

/** Brings into view something that appears below the field which called for it. */
const reveal = (element: HTMLElement | null) => element?.scrollIntoView({ block: 'nearest' });

function PiggyDialog({ close, piggy, copyOf, ownership }: Close & {
  piggy?: Piggy; copyOf?: Piggy; ownership?: 'personal' | 'shared' | undefined;
}) {
  const { snap, command } = useApp();
  const { currency, kind } = snap.space;
  const can = (p: 'createPersonal' | 'createShared') => snap.me.permissions.includes(p);
  const sharedAllowed = kind === 'household' && can('createShared');
  const wanted = copyOf?.ownership ?? ownership;
  const initialOwnership = piggy?.ownership
    ?? (wanted === 'shared' && sharedAllowed ? 'shared' : can('createPersonal') ? 'personal' : 'shared');
  // What the form starts with: the piggy bank being edited, or the one being copied.
  const base = piggy ?? copyOf;
  const next = copyOf ? nextCycle(copyOf, snap.me.today) : null;
  const amountText = (minor: number | null | undefined) => (minor ? toInputString(minor, currency) : '');
  const form = useForm({
    name: next?.name ?? piggy?.name ?? '', description: base?.description ?? '', icon: base?.icon ?? 'piggy-bank',
    category: base?.category ?? 'general', priority: base?.priority ?? 'medium', ownership: initialOwnership,
    objective: base?.objective ?? 'savings',
    paymentDay: base?.paymentDay ? String(base.paymentDay) : '',
    target: amountText(base?.targetMinor), targetDate: (next ? next.targetDate : piggy?.targetDate) ?? '',
    monthlyPlan: amountText(base?.plan.monthlyMinor), initialAmount: '',
    access: copyOf?.ownership === 'shared'
      ? Object.fromEntries(copyOf.members.map((m) => [m.userId, m.level]))
      : {},
    acknowledgePrivate: false,
  }, { follow: piggy !== undefined });
  const initial = form.values.initialAmount ? amountOrNull(form.values.initialAmount, currency) : null;
  // A shared piggy bank can go back to personal while only its creator has moved money in it.
  const keptShared = piggy?.ownership === 'shared' ? whyNotPersonal({
    isCreator: piggy.ownerId === snap.me.userId,
    mayCreatePersonal: can('createPersonal'),
    movedByOthers: snap.ledger.some((e) => MONEY_MOVES.includes(e.kind) && e.actorId !== piggy.ownerId
      && (e.piggyId === piggy.id || e.counterPiggyId === piggy.id)),
  }) : null;
  const paying = form.values.objective === 'installment';
  const becomingPersonal = piggy?.ownership === 'shared' && form.values.ownership === 'personal';
  const ownershipOptions = [
    (can('createPersonal') || piggy?.ownership === 'personal') && ['personal', 'Pessoal: só você'],
    (sharedAllowed || piggy?.ownership === 'shared') && ['shared', 'Compartilhado: membros que você escolher'],
  ].filter(Boolean) as [string, string][];

  return (
    <Dialog title={piggy ? `Editar ${piggy.name}` : copyOf ? `Duplicar ${copyOf.name}` : 'Criar um cofrinho'} onClose={close}>
      {copyOf && (
        <p className="muted">
          Um novo cofrinho com os mesmos dados, para o próximo ciclo. Começa sem dinheiro e sem histórico.
        </p>
      )}
      <Form form={form} submit={piggy ? 'Salvar alterações' : 'Criar cofrinho'} onCancel={close}
        disabled={!piggy && initial !== null && initial > snap.summary.availableMinor}
        onSubmit={form.submit(async (v) => {
          if (piggy) {
            await command('piggy.update', { piggyId: piggy.id, ...v }, 'Alterações salvas', form.opId);
            close();
            return;
          }
          const result = await command('piggy.create', {
            ...v, spaceId: snap.space.id, access: accessList(v.access, snap.members),
          }, `${v.name.trim()}: cofrinho criado`, form.opId);
          close();
          navigate(`/piggy-banks/${result.id}`);
        })}>
        <Input name="name" label="Nome" maxLength={60} data-autofocus />
        <TextArea name="description" label="Descrição (opcional)" />
        <fieldset className="icon-picker">
          <legend>Ícone</legend>
          {PIGGY_ICONS.map((key) => {
            const Icon = PIGGY_GLYPHS[key];
            return (
              <label key={key}>
                <input type="radio" name="icon" value={key} checked={form.values.icon === key}
                  onChange={() => form.set('icon', key)} aria-label={ICON_LABELS[key]} />
                <Icon aria-hidden="true" />
              </label>
            );
          })}
        </fieldset>
        <div className="form__row">
          <Select name="category" label="Categoria">{options(CATEGORIES)}</Select>
          <Select name="priority" label="Prioridade">{options(PRIORITIES)}</Select>
        </div>
        <Select name="objective" label="Objetivo" hint={paying
          ? 'A meta é o total a quitar. Cada pagamento feito pelo cofrinho diminui o que falta.' : undefined}>
          {options(OBJECTIVES)}
        </Select>
        <div className="form__row">
          <AmountInput name="target" label={paying ? 'Meta: total a quitar' : 'Meta (opcional)'} currency={currency} />
          <Input name="targetDate" label="Data da meta (opcional)" type="date" />
        </div>
        {paying && (
          <Input name="paymentDay" label="Dia do pagamento (opcional)" type="number" inputMode="numeric" min={1} max={31}
            hint="Dia do mês em que a parcela vence. Sem pagar até esse dia, o cofrinho aparece como atrasado; em meses mais curtos vale o último dia." />
        )}
        {piggy && form.values.objective !== piggy.objective && (
          <ObjectiveChange piggy={piggy} target={form.values.target ? amountOrNull(form.values.target, currency) : null} />
        )}
        <AmountInput name="monthlyPlan" label="Contribuição mensal (opcional)" currency={currency}
          hint="Entra no plano do mês, com lembrete. Nada é movido automaticamente." />
        {kind === 'household' && (
          <Select name="ownership" label="Tipo" disabled={keptShared !== null}
            hint={keptShared ?? (piggy?.ownership === 'personal' && form.values.ownership === 'shared'
              ? 'Os proprietários do espaço verão este cofrinho e o histórico. Ele só poderá voltar a ser pessoal se ninguém além de você movimentar dinheiro nele.'
              : undefined)}>
            {ownershipOptions.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </Select>
        )}
        {becomingPersonal && (
          <div className="form" ref={reveal}>
            <Alert tone="warning">
              Os outros membros perdem o acesso a este cofrinho e ao histórico dele. O valor passa a aparecer para eles
              apenas no total privado. O que já viram continua conhecido.
            </Alert>
            <Check name="acknowledgePrivate">Tornar este cofrinho visível só para mim</Check>
          </div>
        )}
        {!piggy && form.values.ownership === 'shared' && (
          <AccessFields form={form} members={snap.members} ownerId={snap.me.userId} />
        )}
        {!piggy && (
          <>
            <AmountInput name="initialAmount" label="Primeiro valor (opcional)" currency={currency} />
            <Shortfall amount={initial} />
          </>
        )}
      </Form>
    </Dialog>
  );
}

/** What changing a piggy bank's objective does to its progress, before it is saved. */
function ObjectiveChange({ piggy, target }: { piggy: Piggy; target: number | null }) {
  const { snap } = useApp();
  const { money } = useFormat();
  const unmark = piggy.goal.markedComplete;
  if (piggy.objective === 'installment') {
    return (
      <div ref={reveal}>
        <Alert tone="info">
          O progresso volta a contar o dinheiro no cofrinho mais o que foi gasto. Gastos marcados antes como “a repor”
          deixam de contar.{unmark && ' A marca de quitado é retirada.'}
        </Alert>
      </div>
    );
  }
  const spends = snap.ledger.filter((e) => e.piggyId === piggy.id && (e.kind === 'piggy.spend' || e.kind === 'piggy.draw'));
  const paid = sum(spends.map((e) => e.amountMinor!));
  return (
    <div ref={reveal}>
      <Alert tone="info">
        {spends.length === 0 ? 'Nada conta como pago ainda: o dinheiro no cofrinho só conta quando for pago.'
          : `Já contam como pagos ${money(paid)}, de ${spends.length === 1 ? '1 gasto registrado' : `${spends.length} gastos registrados`}.`}
        {target !== null && target > 0 && (paid >= target
          ? ' Com essa meta, a dívida já fica quitada.' : ` Falta pagar ${money(target - paid)}.`)}
        {unmark && ' A marca de concluído é retirada.'}
      </Alert>
    </div>
  );
}

function ArchiveDialog({ close, piggy }: Close & { piggy: Piggy }) {
  const { command } = useApp();
  const { money } = useFormat();
  const form = useForm({ releaseFunds: false });
  const reconfirm = useReconfirm(form, 'releaseFunds', piggy.balanceMinor);
  return (
    <Dialog title={`Arquivar ${piggy.name}`} onClose={close}>
      <p className="muted">Ele sai da lista de ativos e mantém o histórico. Você pode reativá-lo depois.</p>
      <Form form={form} submit="Arquivar cofrinho" danger onCancel={close}
        disabled={piggy.balanceMinor > 0 && !form.values.releaseFunds}
        onSubmit={form.submit(async (v) => {
          await command('piggy.archive', { piggyId: piggy.id, ...v }, `${piggy.name}: cofrinho arquivado`, form.opId);
          close();
        })}>
        {piggy.balanceMinor > 0 && (
          <Check name="releaseFunds">Devolver {money(piggy.balanceMinor)} ao saldo disponível</Check>
        )}
        {reconfirm}
      </Form>
    </Dialog>
  );
}

function SourceDialog({ close, sourceId }: Close & { sourceId?: string }) {
  const { snap, command } = useApp();
  const source = snap.sources.find((s) => s.id === sourceId);
  const household = snap.space.kind === 'household';
  const canShare = snap.me.permissions.includes('viewSources');
  const form = useForm({
    name: source?.name ?? '', institution: source?.institution ?? '', type: source?.type ?? 'bank',
    currency: source?.currency ?? snap.space.currency, balance: '', effectiveDate: snap.me.today,
    description: source?.description ?? '', notes: source?.notes ?? '',
    visibility: source?.visibility ?? (household && canShare ? 'shared' : 'personal'),
  }, { follow: source !== undefined });
  return (
    <Dialog title={source ? `Editar ${source.name}` : 'Adicionar uma fonte financeira'} onClose={close}>
      <Form form={form} submit={source ? 'Salvar alterações' : 'Adicionar fonte'} onCancel={close} onSubmit={form.submit(async (v) => {
        if (source) await command('source.update', { sourceId: source.id, ...v }, 'Alterações salvas', form.opId);
        else await command('source.create', { spaceId: snap.space.id, ...v }, `${v.name.trim()}: fonte adicionada`, form.opId);
        close();
      })}>
        <Input name="name" label="Nome" maxLength={60} data-autofocus />
        <div className="form__row">
          <Input name="institution" label="Instituição (opcional)" maxLength={60} />
          <Select name="type" label="Tipo de fonte">{options(SOURCE_TYPES)}</Select>
        </div>
        {!source && (
          <>
            <div className="form__row">
              <Select name="currency" label="Moeda" hint={form.values.currency === snap.space.currency
                ? 'Fica fixa depois que a fonte é criada.'
                : `Fica fixa depois que a fonte é criada. Fora de ${snap.space.currency}, não entra no disponível.`}>
                {Object.entries(CURRENCIES).map(([code, c]) => <option key={code} value={code}>{code}: {c.name}</option>)}
              </Select>
              <AmountInput name="balance" label="Saldo atual" currency={form.values.currency} />
            </div>
            <Input name="effectiveDate" label="Data deste saldo" type="date" max={snap.me.today} />
          </>
        )}
        {household && (
          <Select name="visibility" label="Quem pode ver" disabled={source !== undefined && source.ownerId !== snap.me.userId}
            hint={form.values.visibility === 'personal' && form.values.currency === snap.space.currency
              ? 'O saldo entra no disponível da casa: os outros veem a soma, sem o nome. Se for a única fonte escondida deles, dá para deduzir o valor.'
              : undefined}>
            {canShare && <option value="shared">Membros que veem fontes</option>}
            <option value="personal">Só você</option>
          </Select>
        )}
        <Input name="description" label="Descrição (opcional)" maxLength={300} />
        <TextArea name="notes" label="Anotações (opcional)" rows={3} />
      </Form>
    </Dialog>
  );
}

function BalanceDialog({ close, sourceId }: Close & { sourceId?: string | undefined }) {
  const { snap, command } = useApp();
  const { money, date } = useFormat();
  const choices = snap.sources.filter((s) => s.status === 'active' && s.canManage);
  const [first] = useState(() => choices.find((s) => s.id === sourceId) ?? choices[0]);
  const form = useForm({
    sourceId: first?.id ?? '', balance: '', effectiveDate: snap.me.today, note: '', acknowledgeShortfall: false,
  });
  const source = choices.find((s) => s.id === form.values.sourceId);
  const next = source && form.values.balance ? amountOrNull(form.values.balance, source.currency) : null;
  const { availableMinor } = snap.summary;
  const counts = source?.currency === snap.space.currency;
  const change = source && next !== null ? next - source.balanceMinor : 0;
  const missing = missingAfter(-change, availableMinor, counts);
  const reconfirm = useReconfirm(form, 'acknowledgeShortfall', missing);
  return (
    <Dialog title="Atualizar o saldo de uma fonte" onClose={close}>
      <Form form={form} submit="Salvar saldo" onCancel={close}
        disabled={!source || (missing > 0 && !form.values.acknowledgeShortfall)}
        onSubmit={form.submit(async ({ acknowledgeShortfall, ...v }) => {
          await command('source.balance', {
            ...v, acknowledgedShortfallMinor: acknowledgeShortfall && missing > 0 ? missing : undefined,
          }, `${source!.name}: saldo atualizado`, form.opId);
          close();
        })}>
        <Select name="sourceId" label="Fonte">
          {choices.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          {!source && <option value={form.values.sourceId}>Escolha uma fonte</option>}
        </Select>
        {source && (
          <>
            <AmountInput name="balance" label="Novo saldo" currency={source.currency} data-autofocus />
            <Figures rows={[
              [`Registrado em ${date(source.updatedOn)}`, money(source.balanceMinor, source.currency)],
              ['Diferença', next === null ? 'Informe um valor' : money(change, source.currency, { signed: true })],
              ...(counts ? [[
                'Disponível depois de salvar', next === null ? 'Informe um valor' : money(availableMinor + change),
                next !== null && availableMinor + change < 0,
              ]] satisfies FigureRow[] : []),
            ]} />
            <Input name="effectiveDate" label="Data deste saldo" type="date" min={source.updatedOn} max={snap.me.today} />
            <Input name="note" label="Observação (opcional)" maxLength={300} />
            {missing > 0 && <ConfirmShortfall missing={missing} reconfirm={reconfirm} />}
            <p className="muted small">
              {counts ? 'Isto muda o disponível. Os cofrinhos continuam como estão.'
                : `Fontes fora de ${snap.space.currency} não entram no disponível.`}
            </p>
          </>
        )}
      </Form>
    </Dialog>
  );
}

/** Archiving takes a source out of the total, so it may leave the piggy banks holding more than there is. */
function ArchiveSourceDialog({ close, source }: Close & { source: Source }) {
  const { snap, command } = useApp();
  const { money } = useFormat();
  const form = useForm({ note: '', acknowledgeShortfall: false });
  const { availableMinor } = snap.summary;
  const counts = source.currency === snap.space.currency;
  const missing = missingAfter(source.balanceMinor, availableMinor, counts);
  const reconfirm = useReconfirm(form, 'acknowledgeShortfall', missing);
  return (
    <Dialog title={`Arquivar ${source.name}`} onClose={close}>
      <p className="muted">Ela sai do total nas fontes e mantém o histórico. Você pode reativá-la depois.</p>
      <Form form={form} submit="Arquivar fonte" danger onCancel={close}
        disabled={missing > 0 && !form.values.acknowledgeShortfall}
        onSubmit={form.submit(async (v) => {
          await command('source.archive', {
            sourceId: source.id, note: v.note,
            acknowledgedShortfallMinor: v.acknowledgeShortfall && missing > 0 ? missing : undefined,
          }, `${source.name}: fonte arquivada`, form.opId);
          close();
        })}>
        <Figures rows={[
          ['Saldo que sai do total', money(source.balanceMinor, source.currency)],
          ...(counts ? [[
            'Disponível depois', money(availableMinor - source.balanceMinor), availableMinor - source.balanceMinor < 0,
          ]] satisfies FigureRow[] : []),
        ]} />
        <Input name="note" label="Observação (opcional)" maxLength={300} />
        {missing > 0 && <ConfirmShortfall missing={missing} reconfirm={reconfirm} />}
      </Form>
    </Dialog>
  );
}

function SpaceDialog({ close }: Close) {
  const { command, setSpace, reloadSession } = useApp();
  const form = useForm({ name: '', currency: 'EUR' });
  return (
    <Dialog title="Criar um espaço familiar" onClose={close}>
      <p className="muted">Um espaço compartilhado, com cofrinhos e fontes próprios. Convide pessoas em Configurações.</p>
      <Form form={form} submit="Criar espaço" onCancel={close} onSubmit={form.submit(async (v) => {
        const result = await command('space.create', v, 'Espaço criado', form.opId);
        await reloadSession();
        close();
        setSpace(result.id);
        navigate('/settings');
      })}>
        <Input name="name" label="Nome" maxLength={60} data-autofocus />
        <Select name="currency" label="Moeda">
          {Object.entries(CURRENCIES).map(([code, c]) => <option key={code} value={code}>{code}: {c.name}</option>)}
        </Select>
      </Form>
    </Dialog>
  );
}

export function ActionButton({ action, children, primary, small }: {
  action: Action; children: ReactNode; primary?: boolean; small?: boolean;
}) {
  const { open } = useApp();
  return (
    <button type="button" className={`btn${primary ? ' btn--primary' : ''}${small ? ' btn--sm' : ''}`} onClick={() => open(action)}>
      {children}
    </button>
  );
}
