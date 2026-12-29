// SPDX-License-Identifier: GPL-3.0-or-later
// The menu of the narrow layout. It is a popover. Browsers without popovers throw on
// ":popover-open" and get the class "is-open" instead, so only this file asks for the state.
import { isByKeyboard } from './input';

const hasPopover = (menu: HTMLElement): boolean => typeof menu.showPopover === 'function';

export function isMenuOpen(menu: HTMLElement | null): boolean {
  if (!menu) return false;
  return hasPopover(menu) ? menu.matches(':popover-open') : menu.classList.contains('is-open');
}

export function setMenu(menu: HTMLElement, open: boolean): void {
  if (hasPopover(menu)) {
    if (open) menu.showPopover();
    else menu.hidePopover();
    return;
  }
  menu.classList.toggle('is-open', open);
  // The browser says this on its own only for a real popover.
  document.querySelector(`[popovertarget="${menu.id}"]`)?.setAttribute('aria-expanded', `${open}`);
}

/** The click on the menu button. A browser with popovers opens the menu without help. */
export function toggleMenu(menu: HTMLElement): void {
  if (!hasPopover(menu)) setMenu(menu, !isMenuOpen(menu));
}

/**
 * Closes the open menu. A focus inside goes to the button of the menu: a real popover would give it
 * back to a button that a redraw has replaced.
 */
export function closeMenu(header: HTMLElement): void {
  const menu = header.querySelector<HTMLElement>('.more');
  if (!menu || !isMenuOpen(menu)) return;
  const inside = menu.contains(document.activeElement);
  setMenu(menu, false);
  if (inside) header.querySelector<HTMLElement>('[popovertarget]')?.focus();
}

/**
 * Closes the menu when the focus goes on to something else. Without popovers, Escape and a press
 * beside the menu close it too, as a real popover does on its own. Returns the function that ends
 * this.
 */
export function installMenu(header: HTMLElement): () => void {
  const end = new AbortController();
  const { signal } = end;
  const openMenu = (): HTMLElement | null => header.querySelector<HTMLElement>('.more.is-open');
  const isInside = (target: EventTarget | null): boolean =>
    [...header.querySelectorAll('.more, [popovertarget]')].some((part) =>
      part.contains(target as Node),
    );
  // Not "focusout": in some browsers a click takes the focus away and gives it to nothing.
  document.addEventListener(
    'focusin',
    ({ target }) => {
      // New data can give the focus back to the list while a finger uses the menu.
      if (!isByKeyboard()) return;
      const menu = header.querySelector<HTMLElement>('.more');
      if (menu && isMenuOpen(menu) && !isInside(target)) setMenu(menu, false);
    },
    { signal },
  );
  document.addEventListener(
    'pointerdown',
    ({ target }) => {
      const menu = openMenu();
      if (menu && !isInside(target)) setMenu(menu, false);
    },
    { signal },
  );
  document.addEventListener(
    'keydown',
    (event) => {
      // The language list inside the menu has used this Escape already.
      if (event.defaultPrevented || event.key !== 'Escape') return;
      if (document.querySelector('dialog[open]')) return;
      closeMenu(header);
    },
    { signal },
  );
  return () => end.abort();
}
