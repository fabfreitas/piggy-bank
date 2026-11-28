// Where a piggy bank's goal stands. Derived from the ledger, never stored.
import type { Objective } from './types.ts';

/** The window over which recent contributions are measured. */
export const RECENT_DAYS = 90;
/** A piggy bank with less history than this has none to judge its pace by. */
const NEW_FOR_DAYS = 30;
const DAYS_A_MONTH = 30;

export type Pace = 'on-track' | 'behind' | 'new';

export interface Goal {
  /**
   * What counts toward the target. Saving: the money inside plus what was spent on
   * the goal. Paying in installments: only what has been paid.
   */
  savedMinor: number;
  /** Spent on the goal; in installments, everything paid. */
  spentMinor: number;
  /** What the target still lacks. Zero once completed; null without a target. */
  remainingMinor: number | null;
  completed: boolean;
  /** Completed because a person said so, even if the target was not reached. */
  markedComplete: boolean;
  overdue: boolean;
  /** Null when there is nothing to judge: no target or date, completed, or archived. */
  pace: Pace | null;
  monthlyNeededMinor: number | null;
  /** Average monthly change in what counts toward the target over the recent window. */
  recentMonthlyMinor: number;
}

export interface GoalInput {
  objective: Objective;
  targetMinor: number | null;
  targetDate: string | null;
  active: boolean;
  balanceMinor: number;
  spentMinor: number;
  /** Change in what counts toward the target over the last RECENT_DAYS days. */
  recentMinor: number;
  markedComplete: boolean;
  /** The day its history begins: when it was created, or its first movement if dated earlier. */
  startedOn: string;
  today: string;
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Calendar months from this month to the target's month; at least one. */
export function monthsUntil(today: string, target: string): number {
  const [y1, m1] = today.split('-').map(Number) as [number, number];
  const [y2, m2] = target.split('-').map(Number) as [number, number];
  return Math.max((y2 - y1) * 12 + (m2 - m1), 1);
}

export function goalStatus(g: GoalInput): Goal {
  // Money waiting inside an installment piggy bank has paid nothing off yet.
  const savedMinor = g.objective === 'installment' ? g.spentMinor : g.balanceMinor + g.spentMinor;
  const completed = g.markedComplete || (g.targetMinor !== null && savedMinor >= g.targetMinor);
  const ageDays = Math.round((Date.parse(g.today) - Date.parse(g.startedOn)) / 86_400_000);
  const months = Math.min(Math.max(ageDays / DAYS_A_MONTH, 1), RECENT_DAYS / DAYS_A_MONTH);
  const recentMonthlyMinor = Math.round(g.recentMinor / months);

  const open = g.active && !completed && g.targetMinor !== null && g.targetDate !== null;
  const overdue = open && g.targetDate! < g.today;
  const monthlyNeededMinor = open && !overdue
    ? Math.ceil((g.targetMinor! - savedMinor) / monthsUntil(g.today, g.targetDate!))
    : null;
  let pace: Pace | null = null;
  if (overdue) pace = 'behind';
  else if (monthlyNeededMinor !== null) {
    if (ageDays < NEW_FOR_DAYS) pace = 'new';
    else pace = recentMonthlyMinor >= monthlyNeededMinor ? 'on-track' : 'behind';
  }

  const remainingMinor = g.targetMinor === null ? null : completed ? 0 : g.targetMinor - savedMinor;

  return {
    savedMinor, spentMinor: g.spentMinor, remainingMinor, completed, markedComplete: g.markedComplete,
    overdue, pace, monthlyNeededMinor, recentMonthlyMinor,
  };
}
