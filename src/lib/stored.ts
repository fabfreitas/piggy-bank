import { useEffect, useState } from 'react';
import { useApp } from './app.tsx';

/**
 * State that survives going to another screen and back, kept for this browser
 * tab and for one person in one space. The setter changes only the keys given.
 */
export function useStored<T extends object>(name: string, initial: T) {
  const { user, snap } = useApp();
  const key = `piggy.view-state.${user.id}.${snap.space.id}.${name}`;
  const [value, setValue] = useState<T>(() => {
    try {
      return { ...initial, ...JSON.parse(sessionStorage.getItem(key) ?? '{}') };
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    sessionStorage.setItem(key, JSON.stringify(value));
  }, [key, value]);
  return [value, (change: Partial<T>) => setValue((v) => ({ ...v, ...change }))] as const;
}

/** Which list a piggy bank was opened from, so "back" returns there. */
export const LAST_LIST = 'piggy.last-list';
