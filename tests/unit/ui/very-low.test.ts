// SPDX-License-Identifier: GPL-3.0-or-later
// A very low window, for example with 400 % zoom: the page scrolls (REQ-055, design review 41).
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { byId, media, polyfill, start, type Harness } from './setup';

const VERY_LOW = 'screen and (max-width: 56.24em) and (max-height: 300px)';
const scrolled = vi.fn();
let page: Harness | null = null;

beforeEach(() => {
  vi.useFakeTimers();
  polyfill();
  media.clear();
  localStorage.clear();
  history.replaceState(null, '', '/');
  scrolled.mockClear();
  Element.prototype.scrollIntoView = function () {
    scrolled(this);
  };
});
afterEach(() => {
  page?.app.dispose();
  page = null;
  vi.useRealTimers();
  document.body.replaceChildren();
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
});

it('brings an opened place into view, because it lies below the map', () => {
  media.set(VERY_LOW, true);
  page = start();
  scrolled.mockClear();
  byId('card').querySelector<HTMLElement>('button, a')?.click();
  expect(byId('detail')).toBeTruthy();
  expect(scrolled).toHaveBeenCalledWith(byId('panel'));
});

it('does not scroll the page in a higher window', () => {
  page = start();
  scrolled.mockClear();
  byId('card').querySelector<HTMLElement>('button, a')?.click();
  expect(byId('detail')).toBeTruthy();
  expect(scrolled).not.toHaveBeenCalledWith(byId('panel'));
});

it('uses the same limits as the style sheet', () => {
  expect(readFileSync('src/styles/main.css', 'utf8')).toContain(`@media ${VERY_LOW} {`);
});
