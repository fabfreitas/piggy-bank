// A starting point for the next cycle of a goal that comes round again.

const MAX_NAME = 60;
const YEAR = /\b20\d{2}\b/;

/** The same day a number of years later; 29 February becomes the 28th. */
function addYears(date: string, years: number): string {
  const [y, m, d] = date.split('-') as [string, string, string];
  const day = m === '02' && d === '29' ? '28' : d;
  return `${Number(y) + years}-${m}-${day}`;
}

/**
 * "Natal 2026" due in December 2026 becomes "Natal 2027" a year later. A date
 * that has long passed moves forward by whole years until it is ahead again.
 */
export function nextCycle(piggy: { name: string; targetDate: string | null }, today: string) {
  let years = 1;
  let targetDate: string | null = null;
  if (piggy.targetDate) {
    while (addYears(piggy.targetDate, years) < today) years += 1;
    targetDate = addYears(piggy.targetDate, years);
  }
  const written = YEAR.exec(piggy.name)?.[0];
  if (written) return { name: piggy.name.replace(YEAR, String(Number(written) + years)), targetDate };
  const suffix = targetDate ? ` ${targetDate.slice(0, 4)}` : ' (cópia)';
  return { name: `${piggy.name.slice(0, MAX_NAME - suffix.length).trimEnd()}${suffix}`, targetDate };
}
