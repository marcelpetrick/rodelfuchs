// SPDX-License-Identifier: GPL-3.0-or-later
// The menu of the narrow layout. It is a popover. Browsers without popovers throw on
// ":popover-open" and get the class "is-open" instead, so only this file asks for the state.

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

/** Escape and a press beside the menu close it, as a real popover does on its own. */
export function installMenuFallback(header: HTMLElement): void {
  const openMenu = (): HTMLElement | null => header.querySelector<HTMLElement>('.more.is-open');
  document.addEventListener('pointerdown', (event) => {
    const menu = openMenu();
    const button = header.querySelector('[popovertarget]');
    const inside = [menu, button].some((part) => part?.contains(event.target as Node));
    if (menu && !inside) setMenu(menu, false);
  });
  document.addEventListener('keydown', (event) => {
    // The language list inside the menu has used this Escape already.
    if (event.defaultPrevented) return;
    const menu = openMenu();
    if (event.key !== 'Escape' || !menu || document.querySelector('dialog[open]')) return;
    const inside = menu.contains(document.activeElement);
    setMenu(menu, false);
    if (inside) header.querySelector<HTMLElement>('[popovertarget]')?.focus();
  });
}
