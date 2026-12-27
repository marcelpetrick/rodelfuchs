// SPDX-License-Identifier: GPL-3.0-or-later
// Some answers of the page are for the keyboard only: a finger or a mouse sees where it points.

let keyboard = false;

/** True while the last input came from a key. */
export const isByKeyboard = (): boolean => keyboard;

/** Follows the last input, also for the style sheet. Returns the function that ends this. */
export function watchInput(): () => void {
  const end = new AbortController();
  const set = (now: boolean): void => {
    keyboard = now;
    document.documentElement.dataset['input'] = now ? 'keyboard' : 'pointer';
  };
  set(false);
  // Before every other listener, because these ask at once.
  const options = { signal: end.signal, capture: true };
  window.addEventListener('keydown', () => set(true), options);
  window.addEventListener('pointerdown', () => set(false), options);
  return () => end.abort();
}
