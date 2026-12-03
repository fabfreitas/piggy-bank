import {
  Archive, ArchiveRestore, ArrowLeft, ArrowLeftRight, Banknote, Copy, Minus, PenLine, Plus, RotateCcw, ShoppingBag, Users,
} from 'lucide-react';
import { balanceHistory, paidHistory } from '../../shared/history.ts';
import { percentText } from '../../shared/money.ts';
import { ACCESS_LEVELS, atLeast } from '../../shared/permissions.ts';
import { CATEGORIES, OBJECTIVES, PRIORITIES } from '../../shared/types.ts';
import { ActionButton } from '../components/actions.tsx';
import { Activity } from '../components/cards.tsx';
import { StepChart } from '../components/charts.tsx';
import {
  Avatar, CompletedBadge, Empty, Glyph, OwnershipBadge, PaceBadge, PageHeader, Panel, paymentText, PIGGY_GLYPHS, Progress,
} from '../components/ui.tsx';
import { useApp, useFormat } from '../lib/app.tsx';
import { useMask } from '../lib/privacy.ts';
import { Link } from '../lib/router.tsx';
import { LAST_LIST } from '../lib/stored.ts';

export function PiggyDetail({ id }: { id: string }) {
  const mask = useMask();
  const { snap, command, toast } = useApp();
  const { money, date } = useFormat();
  const list = sessionStorage.getItem(LAST_LIST) ?? '/piggy-banks';
  const piggy = snap.piggies.find((p) => p.id === id);
  if (!piggy) {
    return (
      <div className="panel">
        <Empty title="Cofrinho não encontrado" detail="Ele não está neste espaço, ou você não tem acesso.">
          <Link to="/piggy-banks" className="btn">Ver cofrinhos</Link>
        </Empty>
      </div>
    );
  }
  const entries = snap.ledger.filter((e) => e.piggyId === id || e.counterPiggyId === id);
  const history = balanceHistory(id, entries);
  const today = snap.me.today;
  if (history.length && history[history.length - 1]![0] < today) history.push([today, piggy.balanceMinor]);
  const active = piggy.status === 'active';
  const contribute = active && atLeast(piggy.myAccess, 'contribute');
  const manage = atLeast(piggy.myAccess, 'manage');
  const spend = contribute && piggy.balanceMinor > 0;
  const duplicate = snap.me.permissions.includes('createPersonal') || snap.me.permissions.includes('createShared');
  const { goal, plan } = piggy;
  const paying = piggy.objective === 'installment';
  const remaining = goal.remainingMinor;

  // What had been paid by each day, from the first entry up to today.
  const payments = [...new Map<string, number>([
    [entries.map((e) => e.effectiveDate).sort()[0] ?? today, 0],
    ...paidHistory(id, entries),
  ])];
  const [lastDay, paidSoFar] = payments[payments.length - 1]!;
  if (lastDay < today) payments.push([today, paidSoFar]);
  // A debt marked as paid off owes nothing from that day on, even below the target.
  const settledOn = goal.markedComplete ? entries.find((e) => e.kind === 'piggy.completed')?.effectiveDate : undefined;
  const run = (type: string, done: string) => command(type, { piggyId: id }, done).catch((e) => toast(e.message));

  const facts: [string, string][] = [
    ['Objetivo', OBJECTIVES[piggy.objective]],
    ['Categoria', CATEGORIES[piggy.category]],
    ['Prioridade', PRIORITIES[piggy.priority]],
    ['Situação', !active ? 'Arquivado' : !goal.completed ? 'Ativo' : paying ? 'Quitado' : 'Concluído'],
    ['Criado em', date(piggy.createdAt)],
    ['Criado por', piggy.ownerName],
    ['Data da meta', piggy.targetDate ? date(piggy.targetDate) : 'Sem data'],
    ...(paying ? [['Dia do pagamento', piggy.paymentDay === null ? 'Não definido' : `Dia ${piggy.paymentDay}`] as [string, string]] : []),
    ['Contribuição mensal', plan.monthlyMinor === null ? 'Não definida' : money(plan.monthlyMinor)],
  ];
  if (goal.spentMinor > 0) facts.push([paying ? 'Total pago' : 'Gasto nesta meta', money(goal.spentMinor)]);

  return (
    <>
      <Link to={list} className="back"><ArrowLeft aria-hidden="true" />{list === '/shared' ? 'Cofrinhos compartilhados' : 'Cofrinhos'}</Link>
      <PageHeader title={piggy.name} intro={mask(piggy.description) || undefined}>
        {contribute && (
          <>
            <ActionButton action={{ type: 'allocate', piggyId: id }} primary><Plus aria-hidden="true" />Adicionar</ActionButton>
            {spend && (
              <ActionButton action={{ type: 'spend', piggyId: id }}>
                {paying ? <><Banknote aria-hidden="true" />Pagar parcela</> : <><ShoppingBag aria-hidden="true" />Gastar</>}
              </ActionButton>
            )}
            <ActionButton action={{ type: 'withdraw', piggyId: id }}><Minus aria-hidden="true" />Retirar</ActionButton>
            <ActionButton action={{ type: 'transfer', fromId: id }}><ArrowLeftRight aria-hidden="true" />Transferir</ActionButton>
          </>
        )}
      </PageHeader>

      <div className="columns">
        <section className="panel span-5 hero-card" aria-label="Valor atual">
          <div className="hero-card__top">
            <Glyph icon={PIGGY_GLYPHS[piggy.icon]} size="lg" />
            <div className="pace-row">
              {goal.completed && <CompletedBadge objective={piggy.objective} />}
              <PaceBadge goal={goal} />
              <OwnershipBadge ownership={piggy.ownership} />
            </div>
          </div>
          <p className="hero-card__amount">{money(piggy.balanceMinor)}</p>
          {paying && piggy.targetMinor !== null ? (
            <>
              <p className="muted">no cofrinho</p>
              <dl className="owed">
                <dt>Falta pagar</dt>
                <dd>{money(remaining!)}</dd>
              </dl>
              <Progress value={goal.savedMinor} target={piggy.targetMinor} label={`Pagamento de ${piggy.name}`} />
              <p><strong>{percentText(goal.savedMinor, piggy.targetMinor)}</strong> pago: {money(goal.savedMinor)} de {money(piggy.targetMinor)}</p>
              {goal.completed ? (
                <p className="muted">
                  Dívida quitada.{piggy.balanceMinor > 0 && ` Ainda há ${money(piggy.balanceMinor)} no cofrinho.`}
                </p>
              ) : (
                <p className="muted">
                  {goal.overdue && 'A data da meta já passou. '}
                  {goal.monthlyNeededMinor !== null && `Para quitar no prazo são ${money(goal.monthlyNeededMinor)} por mês. `}
                  {goal.payment && `${paymentText(goal.payment)}. `}
                  {!goal.payment && goal.pace && goal.pace !== 'new' && `Média recente paga: ${money(goal.recentMonthlyMinor)} por mês. `}
                  {contribute && piggy.balanceMinor === 0 && 'Adicione dinheiro para registrar o próximo pagamento.'}
                </p>
              )}
            </>
          ) : (
            <>
              {goal.spentMinor > 0 && <p className="muted">{money(goal.spentMinor)} gasto nesta meta</p>}
              {piggy.targetMinor !== null ? (
                <>
                  <Progress value={goal.savedMinor} target={piggy.targetMinor} label={`Progresso de ${piggy.name}`} />
                  <p><strong>{percentText(goal.savedMinor, piggy.targetMinor)}</strong> de {money(piggy.targetMinor)}</p>
                </>
              ) : !goal.completed && <p className="muted">Sem meta definida.</p>}
              {goal.completed ? (
                <p className="muted">
                  Meta concluída.{piggy.balanceMinor > 0 && goal.spentMinor > 0 && ` Ainda há ${money(piggy.balanceMinor)} no cofrinho.`}
                </p>
              ) : remaining !== null && (
                <p className="muted">
                  Faltam {money(remaining)}.
                  {goal.overdue && ' A data da meta já passou.'}
                  {goal.monthlyNeededMinor !== null && ` Para chegar no prazo são ${money(goal.monthlyNeededMinor)} por mês.`}
                  {goal.pace && goal.pace !== 'new' && ` Média recente: ${money(goal.recentMonthlyMinor)} por mês.`}
                </p>
              )}
            </>
          )}
          {plan.dueMinor > 0 && (
            <p>
              <strong>Faltam {money(plan.dueMinor)} do plano deste mês.</strong>{' '}
              <Link to="/plan">Ver o plano mensal</Link>
            </p>
          )}
          {(manage || duplicate) && !snap.me.readOnly && (
            <div className="btn-row">
              {manage && <ActionButton action={{ type: 'piggy-edit', piggyId: id }} small><PenLine aria-hidden="true" />Editar</ActionButton>}
              {duplicate && <ActionButton action={{ type: 'piggy-duplicate', piggyId: id }} small><Copy aria-hidden="true" />Duplicar</ActionButton>}
              {manage && active && goal.markedComplete && (
                <button type="button" className="btn btn--sm" onClick={() => run('piggy.reopen', `${piggy.name}: meta reaberta`)}>
                  <RotateCcw aria-hidden="true" />Reabrir meta
                </button>
              )}
              {manage && (active ? (
                <ActionButton action={{ type: 'archive', piggyId: id }} small><Archive aria-hidden="true" />Arquivar</ActionButton>
              ) : (
                <button type="button" className="btn btn--sm" onClick={() => run('piggy.restore', `${piggy.name}: cofrinho reativado`)}>
                  <ArchiveRestore aria-hidden="true" />Reativar
                </button>
              ))}
            </div>
          )}
        </section>

        {paying && piggy.targetMinor !== null ? (
          <Panel title="Progresso do pagamento" className="span-7">
            <StepChart label={`Pagamento de ${piggy.name} até a meta`} dates={payments.map(([d]) => d)}
              series={[{ key: 'paid', label: 'Pago', tone: 'allocated', values: payments.map(([, v]) => v) }]}
              target={{ label: 'Meta', value: piggy.targetMinor }}
              extra={{
                label: 'Falta pagar',
                values: payments.map(([d, v]) => (settledOn && d >= settledOn ? 0 : Math.max(piggy.targetMinor! - v, 0))),
              }} />
          </Panel>
        ) : (
          <Panel title="Saldo ao longo do tempo" className="span-7">
            {history.length ? (
              <StepChart label={`Saldo de ${piggy.name} ao longo do tempo`} dates={history.map(([d]) => d)}
                series={[{ key: 'balance', label: 'Alocado', tone: 'allocated', values: history.map(([, v]) => v) }]} />
            ) : <p className="muted">Nenhum dinheiro foi adicionado ainda.</p>}
          </Panel>
        )}
      </div>

      <div className="columns">
        <Panel title="Histórico" className="span-7">
          <Activity entries={entries} editable />
        </Panel>
        <div className="span-5 stack">
          <Panel title="Detalhes">
            <dl className="facts">
              {facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
            </dl>
          </Panel>
          <Panel title="Membros" action={manage && piggy.ownership === 'shared'
            ? <ActionButton action={{ type: 'access', piggyId: id }} small><Users aria-hidden="true" />Editar membros</ActionButton> : null}>
            <ul className="people">
              {piggy.members.map((m) => (
                <li key={m.userId}>
                  <Avatar name={m.name} />
                  <div><strong>{m.name}</strong><small>{ACCESS_LEVELS[m.level]}</small></div>
                </li>
              ))}
            </ul>
            {piggy.ownership === 'personal' && <p className="muted small">Só {piggy.ownerName} pode abrir este cofrinho.</p>}
          </Panel>
        </div>
      </div>
    </>
  );
}
