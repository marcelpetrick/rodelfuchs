// SPDX-License-Identifier: GPL-3.0-or-later
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { h, replaceContent } from '../../../src/ui/dom';
import { byId, choose, click, media, polyfill, start, type Harness } from './setup';

let page: Harness | null = null;
const run = (...args: Parameters<typeof start>): Harness => (page = start(...args));
const active = (): HTMLElement => document.activeElement as HTMLElement;
/** Focus and click, like the Enter key. */
const press = (id: string): void => {
  byId(id).focus();
  click(id);
};

beforeEach(() => {
  vi.useFakeTimers();
  polyfill();
  media.clear();
  localStorage.clear();
  history.replaceState(null, '', '/');
});
afterEach(() => {
  page?.app.dispose();
  page = null;
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe('after a window closes', () => {
  it('the focus is on the new version of the button that opened it', () => {
    run();
    press('filters-open');
    byId('filter-done').focus();
    page?.emit({ loading: true });
    click('filter-done');
    expect(active().dataset['testid']).toBe('filters-open');
  });

  it('the focus is on the title when that button is gone', () => {
    run();
    click('filters-open');
    choose('filter-snow', '80', 'input');
    click('filter-done');
    press('empty-filters');
    byId('filter-done').focus();
    choose('filter-snow', '0', 'input');
    click('filter-done');
    expect(active().id).toBe('list-title');
  });

  it('the focus is on the title when nothing had the focus before', () => {
    run();
    active().blur();
    click('help');
    click('dialog-close');
    expect(active().id).toBe('list-title');
  });

  it('the focus stays where the browser put it', () => {
    run();
    click('help');
    byId('sort').focus();
    click('dialog-close');
    expect(active().dataset['testid']).toBe('sort');
  });
});

describe('a redraw that removes the focused control', () => {
  it('moves the focus to the title of the panel', () => {
    run();
    press('quick-free');
    press('quick-clear');
    expect(active().id).toBe('list-title');
  });

  it('moves it also when the control had no name', () => {
    run();
    document.querySelector<HTMLElement>('.card-open')?.click();
    click('compare-toggle');
    press('compare-clear');
    expect(active().tagName).toBe('H2');
  });

  it('moves it to the title of the window inside a window', () => {
    const box = h('div', {}, h('button', { attrs: { 'data-focus': 'x' } }));
    const title = h('h2');
    document.body.replaceChildren(h('dialog', { attrs: { open: true } }, title, box));
    box.querySelector('button')?.focus();
    replaceContent(box, 'empty');
    expect(active()).toBe(title);
  });

  it('keeps the focus on a link of the sources', () => {
    run();
    click('sources');
    byId('source').querySelector<HTMLElement>('a')?.focus();
    const { textContent } = active();
    page?.emit({ loading: true });
    expect(active().textContent).toBe(textContent);
    expect(active().tagName).toBe('A');
  });

  it('leaves a focus outside alone', () => {
    const box = h('div', {}, 'text');
    const outside = h('button');
    document.body.replaceChildren(h('dialog', {}, h('h2', { attrs: { tabindex: -1 } }), box));
    document.body.append(outside);
    outside.focus();
    replaceContent(box, 'new');
    expect(active()).toBe(outside);
  });
});

it('goes back to the distance tool when its box closes', () => {
  run();
  click('distance-tool');
  press('distance-close');
  expect(active().dataset['testid']).toBe('distance-tool');
});

it('stays in the family form when a button becomes inactive', () => {
  run();
  click('filters-open');
  press('adults-less');
  expect(active().dataset['testid']).toBe('adults-more');
});

it('opens the menu before the focus returns to the theme switch', () => {
  let open = true;
  const { matches } = Element.prototype;
  vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector) {
    return selector === ':popover-open' ? open : matches.call(this, selector);
  });
  // A browser gives no focus to a control in a closed menu. The style sheet makes jsdom show the
  // menu always, so this function decides.
  const { focus } = HTMLElement.prototype;
  vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function (this: HTMLElement, how) {
    if (open || !this.closest('.more')) focus.call(this, how);
  });
  Object.assign(HTMLElement.prototype, { showPopover: () => (open = true) });
  try {
    run();
    byId('panel').append(h('style', {}, '#more { display: grid; }'));
    byId('theme-switch').focus();
    const header = byId('more').closest('header') as HTMLElement;
    const replace = header.replaceChildren.bind(header);
    header.replaceChildren = (...nodes) => {
      open = false;
      replace(...nodes);
    };
    click('theme-switch');
    expect(active().dataset['testid']).toBe('theme-switch');
  } finally {
    Reflect.deleteProperty(HTMLElement.prototype, 'showPopover');
  }
});
