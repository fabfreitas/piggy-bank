// Light, dark or whatever the system uses. The choice belongs to this browser,
// so it also holds on the sign-in screen. public/theme.js applies it first.
import { useSyncExternalStore } from 'react';
import { withTransition } from './transition.ts';

export type Theme = 'system' | 'light' | 'dark';

const KEY = 'piggy.theme';
/** The browser's own bar takes the colour at the top of the wallpaper. */
const BAR = { light: '#2f9db9', dark: '#0f566b' };

const system = window.matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set<() => void>();

function stored(): Theme {
  try {
    const value = localStorage.getItem(KEY);
    return value === 'light' || value === 'dark' ? value : 'system';
  } catch {
    return 'system';
  }
}

let choice = stored();

function apply(): void {
  const look = choice === 'system' ? (system.matches ? 'dark' : 'light') : choice;
  document.documentElement.dataset.theme = look;
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content = BAR[look];
  listeners.forEach((l) => l());
}

export function setTheme(next: Theme): void {
  withTransition(() => {
    choice = next;
    try {
      if (next === 'system') localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, next);
    } catch {
      // The look still changes for as long as the page stays open.
    }
    apply();
  }, 'fade');
}

system.addEventListener('change', apply);
// Another tab of the app may have changed it.
window.addEventListener('storage', (event) => {
  if (event.key !== KEY && event.key !== null) return;
  choice = stored();
  apply();
});
apply();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useTheme = () => useSyncExternalStore(subscribe, () => choice);
