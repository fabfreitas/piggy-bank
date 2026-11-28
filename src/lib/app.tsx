import { createContext, useContext } from 'react';
import { formatMoney, type Currency } from '../../shared/money.ts';
import type { Session, Snapshot, User } from '../../shared/types.ts';
import { useMask } from './privacy.ts';

export type Action =
  | { type: 'quick' }
  | { type: 'piggy-new'; ownership?: 'personal' | 'shared' }
  | { type: 'piggy-edit'; piggyId: string }
  | { type: 'piggy-duplicate'; piggyId: string }
  | { type: 'allocate'; piggyId?: string }
  | { type: 'withdraw'; piggyId?: string }
  | { type: 'transfer'; fromId?: string }
  | { type: 'spend'; piggyId: string }
  | { type: 'entry-edit'; seq: number }
  | { type: 'entry-delete'; seq: number }
  | { type: 'archive'; piggyId: string }
  | { type: 'access'; piggyId: string }
  | { type: 'source-new' }
  | { type: 'source-edit'; sourceId: string }
  | { type: 'source-balance'; sourceId?: string }
  | { type: 'source-archive'; sourceId: string }
  | { type: 'space-new' };

export interface AppState {
  session: Session;
  user: User;
  snap: Snapshot;
  open: (action: Action | null) => void;
  /** Runs a command, reloads the data and shows the confirmation. */
  command: (type: string, payload: Record<string, unknown>, done: string, opId?: string) => Promise<Record<string, any>>;
  refresh: () => Promise<void>;
  reloadSession: () => Promise<void>;
  setSpace: (spaceId: string) => void;
  openSupport: (grantId: string) => void;
  toast: (message: string) => void;
  signOut: () => void;
}

export const AppContext = createContext<AppState | null>(null);

export function useApp(): AppState {
  const state = useContext(AppContext);
  if (!state) throw new Error('useApp needs the app context');
  return state;
}

/** `reveal` writes amounts whole even while they are hidden, for what is not drawn on screen. */
export function useFormat({ reveal = false } = {}) {
  const { user, snap } = useApp();
  const mask = useMask();
  const locale = user.locale;
  return {
    money: (minor: number, currency: Currency = snap.space.currency, options?: { whole?: boolean; signed?: boolean }) => {
      const text = formatMoney(minor, currency, locale, options);
      return reveal ? text : mask(text);
    },
    date: (value: string, style: 'long' | 'short' | 'month' | 'month-year' = 'long') => {
      const parsed = new Date(value.length === 10 ? `${value}T00:00:00Z` : value);
      return new Intl.DateTimeFormat(locale, {
        ...(style === 'month' ? { month: 'short' }
          : style === 'month-year' ? { month: 'long', year: 'numeric' }
          : style === 'short' ? { day: '2-digit', month: '2-digit' }
          : { day: '2-digit', month: '2-digit', year: 'numeric' }),
        ...(value.length === 10 ? { timeZone: 'UTC' } : {}),
      }).format(parsed);
    },
    time: (value: string) =>
      new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short' })
        .format(new Date(value)),
  };
}
