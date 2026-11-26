import { flushSync } from 'react-dom';

/**
 * How the new content arrives: going deeper slides in from the right, going back
 * from the left, moving between sections rises a little, and a change of view
 * inside a page only fades.
 */
export type Motion = 'forward' | 'back' | 'switch' | 'fade';

/** The longest animation in motion.css, for browsers that cannot say when it ended. */
const FALLBACK_MS = 320;

let latest = 0;

/**
 * Applies a change to the screen with an animation. The change always happens;
 * the animation is left out when the person asks their system for less motion.
 */
export function withTransition(update: () => void, motion: Motion = 'switch'): void {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    update();
    return;
  }
  const root = document.documentElement;
  const ticket = ++latest;
  // A newer change takes over, so only the latest one cleans up.
  const finish = () => {
    if (ticket !== latest) return;
    delete root.dataset.transition;
    delete root.dataset.transitionFallback;
  };
  root.dataset.transition = motion;

  if (!document.startViewTransition) {
    // The old content leaves at once and the new content fades in.
    root.dataset.transitionFallback = '';
    flushSync(update);
    setTimeout(finish, FALLBACK_MS);
    return;
  }
  const transition = document.startViewTransition(() => flushSync(update));
  // Skipped transitions, as in a hidden tab, reject here; the change is applied all the same.
  transition.ready.catch(() => {});
  transition.finished.finally(finish);
}
