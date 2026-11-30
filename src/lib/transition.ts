import { flushSync } from 'react-dom';

let latest = 0;

/**
 * Applies a change to the screen with a crossfade. The change always happens, and
 * is drawn before this returns or before the animation starts; the animation is
 * left out in a browser without View Transitions and when the person asks their
 * system for less motion.
 */
export function withTransition(update: () => void): void {
  if (!document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    flushSync(update);
    return;
  }
  const root = document.documentElement;
  const ticket = ++latest;
  root.dataset.transition = '';
  const transition = document.startViewTransition(() => flushSync(update));
  // Skipped transitions, as in a hidden tab, reject here; the change is applied all the same.
  transition.ready.catch(() => {});
  transition.finished.finally(() => {
    // A newer change takes over, so only the latest one cleans up.
    if (ticket === latest) delete root.dataset.transition;
  });
}
