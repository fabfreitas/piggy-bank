// Whether amounts of money are shown or written as asterisks, for looking at the
// app with someone beside you. The choice belongs to this browser. It only
// changes what is drawn: the figures themselves, and exported files, stay whole.
import { useCallback, useSyncExternalStore } from 'react';
import { maskAmounts } from '../../shared/money.ts';

const KEY = 'piggy.hide-values';
const listeners = new Set<() => void>();

function stored(): boolean {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
}

let hidden = stored();
const tell = () => listeners.forEach((l) => l());

export function setValuesHidden(next: boolean): void {
  hidden = next;
  try {
    if (next) localStorage.setItem(KEY, '1');
    else localStorage.removeItem(KEY);
  } catch {
    // The values stay as chosen for as long as the page is open.
  }
  tell();
}

// Another tab of the app may have changed it.
window.addEventListener('storage', (event) => {
  if (event.key !== KEY && event.key !== null) return;
  hidden = stored();
  tell();
});

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useValuesHidden = () => useSyncExternalStore(subscribe, () => hidden);

/** For text that may quote amounts, such as a notice, a note or a refusal from the server. */
export function useMask() {
  const hide = useValuesHidden();
  return useCallback((text: string) => (hide ? maskAmounts(text) : text), [hide]);
}
