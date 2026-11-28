// The calculation engine's reads and its single way of writing money.
import { withdrawableOn, type Movement } from '../shared/history.ts';
import type { Currency } from '../shared/money.ts';
import { assertMinor } from '../shared/money.ts';
import type { LedgerKind } from '../shared/types.ts';
import { all, get, run, type DB, type Row } from './db.ts';

export interface NewEntry {
  spaceId: string;
  kind: LedgerKind;
  currency: Currency;
  actorId: string;
  now: Date;
  piggyId?: string;
  counterPiggyId?: string;
  sourceId?: string;
  amountMinor?: number;
  balanceMinor?: number;
  counterBalanceMinor?: number;
  note?: string;
  effectiveDate?: string;
  changes?: string[];
}

export function localDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function append(db: DB, e: NewEntry): void {
  for (const value of [e.amountMinor, e.balanceMinor, e.counterBalanceMinor]) {
    if (value !== undefined) assertMinor(value);
  }
  run(db,
    `INSERT INTO ledger (space_id, kind, piggy_id, counter_piggy_id, source_id, amount_minor, balance_minor,
       counter_balance_minor, currency, note, effective_date, actor_id, changes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    e.spaceId, e.kind, e.piggyId ?? null, e.counterPiggyId ?? null, e.sourceId ?? null,
    e.amountMinor ?? null, e.balanceMinor ?? null, e.counterBalanceMinor ?? null, e.currency,
    e.note ?? '', e.effectiveDate ?? localDate(e.now), e.actorId, JSON.stringify(e.changes ?? []),
    e.now.toISOString());
}

export function piggyBalance(db: DB, piggyId: string): number {
  const row = get(db,
    `SELECT COALESCE(SUM(CASE
        WHEN kind = 'piggy.allocate' AND piggy_id = :id THEN amount_minor
        WHEN kind IN ('piggy.withdraw','piggy.spend','piggy.draw') AND piggy_id = :id THEN -amount_minor
        WHEN kind = 'piggy.transfer' AND piggy_id = :id THEN -amount_minor
        WHEN kind = 'piggy.transfer' AND counter_piggy_id = :id THEN amount_minor
        ELSE 0 END), 0) AS total
     FROM ledger WHERE piggy_id = :id OR counter_piggy_id = :id`,
    { id: piggyId })!;
  return assertMinor(row.total as number);
}

/** Every entry about a piggy bank, as the day by day balance reads them. */
export function piggyMovements(db: DB, piggyId: string): Movement[] {
  return all(db,
    `SELECT seq, kind, piggy_id AS piggyId, counter_piggy_id AS counterPiggyId, amount_minor AS amountMinor,
       balance_minor AS balanceMinor, counter_balance_minor AS counterBalanceMinor, effective_date AS effectiveDate
     FROM ledger WHERE piggy_id = :id OR counter_piggy_id = :id`,
    { id: piggyId }) as unknown as Movement[];
}

/** The most that can be taken out of a piggy bank with a given date. */
export function piggyWithdrawableOn(db: DB, piggyId: string, date: string): number {
  return assertMinor(withdrawableOn(piggyId, piggyMovements(db, piggyId), date));
}

/** Everything allocated in a space. Transfers move money between boxes, so they do not count. */
export function allocatedTotal(db: DB, spaceId: string): number {
  const row = get(db,
    `SELECT COALESCE(SUM(CASE kind WHEN 'piggy.allocate' THEN amount_minor
                                   WHEN 'piggy.withdraw' THEN -amount_minor
                                   WHEN 'piggy.spend' THEN -amount_minor
                                   WHEN 'piggy.draw' THEN -amount_minor ELSE 0 END), 0) AS total
     FROM ledger WHERE space_id = ?`,
    spaceId)!;
  return assertMinor(row.total as number);
}

/** The last global balance typed in an earlier version. Only shown, never counted. */
export function latestGlobal(db: DB, spaceId: string): Row | undefined {
  return get(db, `SELECT * FROM ledger WHERE space_id = ? AND kind = 'global.set' ORDER BY seq DESC LIMIT 1`, spaceId);
}

/** Whether someone marked the goal complete and nobody reopened it since. */
export function markedComplete(db: DB, piggyId: string): boolean {
  return get(db,
    `SELECT kind FROM ledger WHERE piggy_id = ? AND kind IN ('piggy.completed','piggy.reopened') ORDER BY seq DESC LIMIT 1`,
    piggyId)?.kind === 'piggy.completed';
}

/** The date of the last time money moved in or out of a piggy bank. */
export function lastMovementDate(db: DB, piggyId: string): string | undefined {
  return get(db,
    `SELECT MAX(effective_date) AS date FROM ledger
     WHERE (piggy_id = ? OR counter_piggy_id = ?) AND amount_minor IS NOT NULL`,
    piggyId, piggyId)?.date ?? undefined;
}

export function latestSourceBalance(db: DB, sourceId: string): Row {
  return get(db,
    `SELECT * FROM ledger WHERE source_id = ? AND kind IN ('source.created','source.balance')
     ORDER BY seq DESC LIMIT 1`,
    sourceId)!;
}

/**
 * The money a space has: the latest balance of every active source in its
 * currency, whoever may see it. Other currencies are not converted, so they do
 * not count.
 */
export function sourcesTotal(db: DB, spaceId: string): number {
  const row = get(db,
    `SELECT COALESCE(SUM(l.balance_minor), 0) AS total
     FROM sources s
     JOIN spaces sp ON sp.id = s.space_id AND sp.currency = s.currency
     JOIN ledger l ON l.seq = (SELECT MAX(seq) FROM ledger
       WHERE source_id = s.id AND kind IN ('source.created','source.balance'))
     WHERE s.space_id = ? AND s.status = 'active'`,
    spaceId)!;
  return assertMinor(row.total as number);
}

/** What can still be set aside: the sources less what the piggy banks hold. */
export function availableTotal(db: DB, spaceId: string): number {
  return assertMinor(sourcesTotal(db, spaceId) - allocatedTotal(db, spaceId));
}
