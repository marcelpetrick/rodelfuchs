// SPDX-License-Identifier: GPL-3.0-or-later
import { ICONS, type IconName } from './icons';

export type Child = Node | string | null | undefined | false;

export interface Props {
  class?: string;
  /** Any HTML attribute. null, undefined and false leave it out; true sets it empty. */
  attrs?: Record<string, string | number | boolean | null | undefined>;
  on?: Partial<{ [K in keyof HTMLElementEventMap]: (event: HTMLElementEventMap[K]) => void }>;
}

/** Creates an element. Strings always become text nodes, so upstream text can never become HTML. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (props.class) element.className = props.class;
  for (const [name, value] of Object.entries(props.attrs ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    element.setAttribute(name, value === true ? '' : String(value));
  }
  for (const [name, listener] of Object.entries(props.on ?? {})) {
    element.addEventListener(name, listener as EventListener);
  }
  element.append(...children.filter((child): child is Node | string => Boolean(child)));
  return element;
}

const SVG = 'http://www.w3.org/2000/svg';

/** A decorative line icon in the current text colour. */
export function icon(name: IconName, size = 20): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('icon');
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}

/** Returns the address only when it is a complete http(s) address, else null. */
export function safeUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null;
  } catch {
    return null;
  }
}

/** An external link in a new tab, or null when the address is missing or not safe. */
export function externalLink(
  url: string | null | undefined,
  props: Props,
  ...children: Child[]
): HTMLAnchorElement | null {
  const href = safeUrl(url);
  if (!href) return null;
  return h(
    'a',
    { ...props, attrs: { ...props.attrs, href, target: '_blank', rel: 'noopener' } },
    ...children,
  );
}

export function hiddenText(text: string): HTMLElement {
  return h('span', { class: 'sr-only' }, text);
}

/**
 * Moves the focus to the element with this data-focus key. When there is none, or when it takes no
 * focus (closed menu, inactive button), the title of the window or of the panel gets the focus.
 */
export function restoreFocus(container: ParentNode, key: string | undefined): void {
  const next = [...container.querySelectorAll<HTMLElement>('[data-focus]')].find(
    (element) => element.dataset['focus'] === key,
  );
  next?.focus({ preventScroll: true });
  if (next && document.activeElement === next) return;
  const area =
    (container instanceof Element && container.closest('dialog')) ||
    document.querySelector('.panel-body');
  const title = area?.querySelector<HTMLElement>('h2');
  if (!title) return;
  title.tabIndex = -1;
  title.focus({ preventScroll: true });
}

/** Replaces the content and keeps keyboard focus (by data-focus) and the scroll position. */
export function replaceContent(container: HTMLElement, ...children: Child[]): void {
  redraw(container, children);
}

/** Like replaceContent. "ready" runs before the focus returns, for example to open a menu. */
export function redraw(container: HTMLElement, children: Child[], ready?: () => void): void {
  const active = document.activeElement;
  const focused = active instanceof HTMLElement && container.contains(active) ? active : null;
  const scroll = container.scrollTop;
  container.replaceChildren(...children.filter((child): child is Node | string => Boolean(child)));
  container.scrollTop = scroll;
  ready?.();
  if (focused) restoreFocus(container, focused.dataset['focus']);
}
