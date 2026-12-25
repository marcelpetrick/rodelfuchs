// SPDX-License-Identifier: GPL-3.0-or-later
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { START_VIEW, START_VIEW_PHONE } from '../../../src/ui/settings';
import { byId, click, media, polyfill, start } from './setup';

beforeEach(() => {
  vi.useFakeTimers();
  polyfill();
  media.clear();
  location.hash = '';
  localStorage.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('keeps a button in place while a finger presses it', () => {
  const { emit, app } = start();
  const button = byId('filters-open');
  const real = document.querySelector.bind(document);
  const pressed = vi
    .spyOn(document, 'querySelector')
    .mockImplementation((query: string) => (query.includes(':active') ? button : real(query)));
  emit({ loading: true });
  expect(byId('filters-open')).toBe(button);
  pressed.mockRestore();
  vi.advanceTimersByTime(150);
  expect(byId('filters-open')).not.toBe(button);
  app.dispose();
});

it.each([
  [true, START_VIEW],
  [false, START_VIEW_PHONE],
])('starts and returns to the mountains (wide screen: %s)', (wide, view) => {
  media.set('(min-width: 56.25em)', wide);
  media.set('(prefers-reduced-motion: reduce)', true);
  const { app } = start();
  expect(app.map.view().lat).toBeCloseTo(view.lat, 1);
  app.map.map.setView([48.5, 13], 9, { animate: false });
  click('home');
  expect(app.map.view().lat).toBeCloseTo(view.lat, 1);
  app.dispose();
});
