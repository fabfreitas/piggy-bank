// The monthly plan: what each piggy bank still asks for this month, and a
// suggested way to share the available balance among them. Suggestions only;
// money moves when a person confirms.
import type { Priority } from './types.ts';

export interface PlanState {
  /** The amount set aside each month, if one was chosen. */
  monthlyMinor: number | null;
  /** Added this calendar month, less what was taken back or transferred out. */
  addedMinor: number;
  /** What is still missing this month. */
  dueMinor: number;
}

export function planState(input: {
  monthlyMinor: number | null;
  addedMinor: number;
  /** What the target still lacks; null without a target. */
  remainingMinor: number | null;
  /** Active and not completed. */
  open: boolean;
}): PlanState {
  const { monthlyMinor, addedMinor, remainingMinor, open } = input;
  if (monthlyMinor === null || !open) return { monthlyMinor, addedMinor, dueMinor: 0 };
  const due = monthlyMinor - Math.max(addedMinor, 0);
  return { monthlyMinor, addedMinor, dueMinor: Math.max(Math.min(due, remainingMinor ?? due), 0) };
}

export interface Wanting {
  id: string;
  name: string;
  priority: Priority;
  targetDate: string | null;
  dueMinor: number;
}

const RANK: Record<Priority, number> = { high: 0, medium: 1, low: 2 };

/**
 * Shares the available balance: higher priority first, then the nearer target
 * date. Each is filled up to what it lacks this month before the next.
 */
export function suggestDistribution(list: readonly Wanting[], availableMinor: number): { id: string; amountMinor: number }[] {
  let left = Math.max(availableMinor, 0);
  return [...list]
    .sort((a, b) => RANK[a.priority] - RANK[b.priority]
      || (a.targetDate ?? '9999').localeCompare(b.targetDate ?? '9999')
      || a.name.localeCompare(b.name, 'pt'))
    .map((p) => {
      const amountMinor = Math.min(p.dueMinor, left);
      left -= amountMinor;
      return { id: p.id, amountMinor };
    });
}
