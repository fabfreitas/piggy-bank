// The monthly plan: what each piggy bank still asks for, a suggested share of
// the available balance, and nothing moved until it is confirmed.
import { PenLine } from 'lucide-react';
import { parseAmount, sum, toInputString } from '../../shared/money.ts';
import { atLeast } from '../../shared/permissions.ts';
import { suggestDistribution } from '../../shared/plan.ts';
import { PRIORITIES, type Piggy } from '../../shared/types.ts';
import { ActionButton } from '../components/actions.tsx';
import { Alert, AmountInput, Check, Form, useForm } from '../components/form.tsx';
import { Empty, Glyph, PageHeader, Panel, PIGGY_GLYPHS } from '../components/ui.tsx';
import { useApp, useFormat } from '../lib/app.tsx';
import { Link } from '../lib/router.tsx';

function Distribution({ due }: { due: Piggy[] }) {
  const { snap, command } = useApp();
  const { money } = useFormat();
  const { currency } = snap.space;
  const { availableMinor } = snap.summary;
  const suggestion = suggestDistribution(
    due.map((p) => ({ ...p, dueMinor: p.plan.dueMinor })), availableMinor,
  );
  const ordered = suggestion.map((s) => ({ ...s, piggy: due.find((p) => p.id === s.id)! }));
  const form = useForm(Object.fromEntries(ordered.flatMap(({ id, amountMinor }) => [
    [`pick_${id}`, amountMinor > 0],
    [`amount_${id}`, amountMinor > 0 ? toInputString(amountMinor, currency) : ''],
  ])));

  const read = (id: string) => {
    try {
      return parseAmount(form.values[`amount_${id}`], currency);
    } catch {
      return 0;
    }
  };
  const chosen = ordered.filter(({ id }) => form.values[`pick_${id}`]);
  const total = sum(chosen.map(({ id }) => read(id)));
  const over = total > availableMinor;

  return (
    <>
      {availableMinor <= 0 && (
        <Alert tone="warning">Não há saldo disponível para distribuir. Atualize o saldo global ou retire dinheiro de um cofrinho.</Alert>
      )}
      <Form form={form} submit="Confirmar distribuição" disabled={total === 0 || over}
        onSubmit={form.submit(async () => {
          await command('plan.apply', {
            spaceId: snap.space.id,
            items: chosen.map(({ id }) => ({ piggyId: id, amount: form.values[`amount_${id}`] })),
          }, 'Distribuição registrada', form.opId);
        })}>
        <ul className="plan-list">
          {ordered.map(({ id, piggy }) => (
            <li key={id}>
              <div className="plan-list__head">
                <Glyph icon={PIGGY_GLYPHS[piggy.icon]} size="sm" />
                <div>
                  <Link to={`/piggy-banks/${id}`} className="quiet-link">{piggy.name}</Link>
                  <p className="muted small">
                    Prioridade {PRIORITIES[piggy.priority].toLowerCase()} · faltam {money(piggy.plan.dueMinor)} de {money(piggy.plan.monthlyMinor!)} no mês
                  </p>
                </div>
              </div>
              <div className="plan-list__fields">
                <Check name={`pick_${id}`}>Incluir<span className="sr-only"> {piggy.name}</span></Check>
                <AmountInput name={`amount_${id}`} label={`Valor para ${piggy.name}`} currency={currency}
                  disabled={!form.values[`pick_${id}`]} />
              </div>
            </li>
          ))}
        </ul>
        <dl className="figures" aria-live="polite">
          <div><dt>Total da distribuição</dt><dd>{money(total)}</dd></div>
          <div><dt>Disponível agora</dt><dd>{money(availableMinor)}</dd></div>
          <div className={over ? 'figures__bad' : undefined}><dt>Disponível depois</dt><dd>{money(availableMinor - total)}</dd></div>
        </dl>
        {over && <Alert tone="warning">A soma passa do saldo disponível em {money(total - availableMinor)}.</Alert>}
      </Form>
    </>
  );
}

export function Plan() {
  const { snap } = useApp();
  const { money, date } = useFormat();
  const open = snap.piggies.filter((p) => p.status === 'active' && !p.goal.completed);
  const planned = open.filter((p) => p.plan.monthlyMinor !== null);
  const due = planned.filter((p) => p.plan.dueMinor > 0 && atLeast(p.myAccess, 'contribute'));
  const waiting = planned.filter((p) => p.plan.dueMinor > 0 && !atLeast(p.myAccess, 'contribute'));
  const met = planned.filter((p) => p.plan.dueMinor === 0);
  const without = open.filter((p) => p.plan.monthlyMinor === null && atLeast(p.myAccess, 'manage'));

  const row = (p: Piggy, detail: string, action?: boolean) => (
    <li key={p.id}>
      <Glyph icon={PIGGY_GLYPHS[p.icon]} size="sm" />
      <div>
        <Link to={`/piggy-banks/${p.id}`} className="quiet-link">{p.name}</Link>
        <small>{detail}</small>
      </div>
      {action && (
        <ActionButton action={{ type: 'piggy-edit', piggyId: p.id }} small><PenLine aria-hidden="true" />Definir valor</ActionButton>
      )}
    </li>
  );

  return (
    <>
      <PageHeader title="Plano mensal" intro={`${date(snap.me.today, 'month-year')} · nada é movido sem a sua confirmação`} />

      <dl className="figures">
        <div><dt>Planejado por mês</dt><dd>{money(sum(planned.map((p) => p.plan.monthlyMinor!)))}</dd></div>
        <div><dt>Falta neste mês</dt><dd>{money(sum(planned.map((p) => p.plan.dueMinor)))}</dd></div>
        <div className={snap.summary.availableMinor < 0 ? 'figures__bad' : undefined}>
          <dt>Saldo disponível</dt><dd>{money(snap.summary.availableMinor)}</dd>
        </div>
      </dl>

      <Panel title="Distribuição sugerida">
        {snap.me.readOnly ? <p className="muted">A distribuição não fica disponível na visão somente leitura.</p>
          : due.length ? (
            <>
              <p className="muted">Prioridade alta primeiro e, no empate, a data de meta mais próxima. Ajuste os valores se quiser.</p>
              {/* A new set of figures starts the form again. */}
              <Distribution key={snap.latestSeq} due={due} />
            </>
          ) : (
            <Empty
              title={planned.length ? 'Nada a distribuir agora' : 'Nenhum plano definido'}
              detail={planned.length
                ? 'Os cofrinhos com plano já receberam o valor deste mês.'
                : 'Defina quanto cada cofrinho deve receber por mês.'}
            />
          )}
      </Panel>

      <div className="columns">
        {without.length > 0 && (
          <Panel title="Sem valor mensal" className="span-6">
            <ul className="people">
              {without.map((p) => row(p, p.goal.monthlyNeededMinor !== null
                ? `Para chegar no prazo: ${money(p.goal.monthlyNeededMinor)} por mês`
                : 'Sem data de meta para calcular uma sugestão', true))}
            </ul>
          </Panel>
        )}
        {met.length + waiting.length > 0 && (
          <Panel title="Situação do mês" className="span-6">
            <ul className="people">
              {met.map((p) => row(p, `Em dia: plano de ${money(p.plan.monthlyMinor!)}`))}
              {waiting.map((p) => row(p, `Faltam ${money(p.plan.dueMinor)}. Você pode ver, mas não adicionar dinheiro.`))}
            </ul>
          </Panel>
        )}
      </div>
    </>
  );
}
