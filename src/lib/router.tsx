import { useSyncExternalStore, type AnchorHTMLAttributes } from 'react';
import { withTransition, type Motion } from './transition.ts';

const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** The address on screen. It follows the browser's address once the transition begins. */
let shown = window.location.pathname;

export const usePath = () => useSyncExternalStore(subscribe, () => shown);

function show(path: string, scroll: number): void {
  shown = path;
  listeners.forEach((l) => l());
  window.scrollTo(0, scroll);
}

const depth = (path: string) => path.split('/').filter(Boolean).length;

function motionBetween(from: string, to: string): Motion {
  if (depth(to) > depth(from) && depth(to) > 1) return 'forward';
  if (depth(to) < depth(from) && depth(from) > 1) return 'back';
  return 'switch';
}

// Scroll is restored here, because the new screen is drawn after the browser would have done it.
window.history.scrollRestoration = 'manual';

window.addEventListener('popstate', (event) => {
  const to = window.location.pathname;
  if (to === shown) return;
  const apply = () => show(to, event.state?.scroll ?? 0);
  // A swipe back on a phone has already been animated by the browser.
  if (event.hasUAVisualTransition) apply();
  else withTransition(apply, motionBetween(shown, to));
});

function record(to: string): void {
  window.history.replaceState({ scroll: window.scrollY }, '');
  window.history.pushState(null, '', to);
}

export function navigate(to: string): void {
  if (to === window.location.pathname) {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  const motion = motionBetween(shown, to);
  record(to);
  withTransition(() => show(to, 0), motion);
}

/** Changes the address without an animation, for a change that brings its own. */
export function jumpTo(to: string): void {
  if (to !== window.location.pathname) record(to);
  show(to, 0);
}

export function Link({ to, onClick, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { to: string }) {
  return (
    <a
      {...rest}
      href={to}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        navigate(to);
      }}
    />
  );
}
