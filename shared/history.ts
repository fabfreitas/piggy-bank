// A piggy bank's balance day by day. An entry may be dated before ones recorded
// earlier, so the balance it stored (the one at the moment of recording) does not
// say what the piggy bank held on its date: the amounts are added up by date.
import type { LedgerEntry } from './types.ts';

export type Movement = Pick<LedgerEntry,
  'seq' | 'kind' | 'piggyId' | 'counterPiggyId' | 'amountMinor' | 'balanceMinor' | 'counterBalanceMinor' | 'effectiveDate'>;

/** What an entry did to one piggy bank's balance. */
function change(piggyId: string, e: Movement): number {
  const amount = e.amountMinor ?? 0;
  if (e.piggyId === piggyId) {
    if (e.kind === 'piggy.allocate') return amount;
    if (['piggy.withdraw', 'piggy.spend', 'piggy.draw', 'piggy.transfer'].includes(e.kind)) return -amount;
  }
  if (e.counterPiggyId === piggyId && e.kind === 'piggy.transfer') return amount;
  return 0;
}

/** The balance at the end of each day the ledger has one for, oldest first. */
export function balanceHistory(piggyId: string, entries: readonly Movement[]): [date: string, balanceMinor: number][] {
  const ordered = entries
    // Entries such as an edit carry no balance and add no day to the history.
    .filter((e) => (e.piggyId === piggyId ? e.balanceMinor : e.counterPiggyId === piggyId ? e.counterBalanceMinor : null) !== null)
    .sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate) || a.seq - b.seq);
  const days = new Map<string, number>();
  let balance = 0;
  for (const e of ordered) {
    balance += change(piggyId, e);
    days.set(e.effectiveDate, balance);
  }
  return [...days];
}

/** What had been paid out by the end of each day with a payment, oldest first. */
export function paidHistory(piggyId: string, entries: readonly Movement[]): [date: string, paidMinor: number][] {
  const payments = entries
    .filter((e) => e.piggyId === piggyId && (e.kind === 'piggy.spend' || e.kind === 'piggy.draw'))
    .sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate) || a.seq - b.seq);
  const days = new Map<string, number>();
  let paid = 0;
  for (const e of payments) {
    paid += e.amountMinor ?? 0;
    days.set(e.effectiveDate, paid);
  }
  return [...days];
}

/**
 * The most that can be taken out with a given date: the lowest the piggy bank
 * held at the end of that day or of any later one. More than this would leave it
 * below zero somewhere along its history.
 */
export function withdrawableOn(piggyId: string, entries: readonly Movement[], date: string): number {
  let onDate = 0;
  let later = Infinity;
  for (const [day, balance] of balanceHistory(piggyId, entries)) {
    if (day <= date) onDate = balance;
    else later = Math.min(later, balance);
  }
  return Math.min(onDate, later);
}
