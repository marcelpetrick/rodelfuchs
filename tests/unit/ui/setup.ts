// SPDX-License-Identifier: GPL-3.0-or-later
import { vi } from 'vitest';
import type { Snapshot } from '../../../src/contract/types';
import { startApp, type App, type AppDeps } from '../../../src/ui/app';
import {
  buildTrips,
  distanceKm,
  FixtureClient,
  NOW,
  REGISTRY,
  snapshot,
  sortTrips,
} from '../../fixtures/ui/fixture';

export const media = new Map<string, boolean>();
export const mediaListeners: (() => void)[] = [];

/** Adds the browser functions that jsdom does not have. */
export function polyfill(): void {
  window.matchMedia = ((query: string) => ({
    get matches() {
      return media.get(query) ?? false;
    },
    addEventListener: (_type: string, listener: () => void) => mediaListeners.push(listener),
    removeEventListener: (_type: string, listener: () => void) => {
      const index = mediaListeners.indexOf(listener);
      if (index >= 0) mediaListeners.splice(index, 1);
    },
  })) as unknown as typeof window.matchMedia;
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { value: 800, configurable: true });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { value: 600, configurable: true });
  // The visitor of the tests has a German browser, so the page offers no other language.
  Object.defineProperty(Navigator.prototype, 'languages', {
    get: () => ['de-DE', 'de'],
    configurable: true,
  });
  Element.prototype.getAnimations = () => [];
  HTMLCanvasElement.prototype.getContext = () => null;
  const dialog = HTMLDialogElement.prototype;
  dialog.showModal = function () {
    this.open = true;
  };
  dialog.close = function () {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
}

export const byId = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const element = document.querySelector<T>(`[data-testid="${id}"]`);
  if (!element) throw new Error(`no ${id}`);
  return element;
};
export const all = (id: string): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`),
];
export const click = (id: string): void => byId(id).click();
export function choose(id: string, value: string, type = 'change'): void {
  const field = byId<HTMLInputElement>(id);
  field.value = value;
  field.dispatchEvent(new Event(type, { bubbles: true }));
}

export interface Harness {
  app: App;
  client: FixtureClient;
  emit(next: Partial<Snapshot>): void;
}

/** A few stations are enough and keep the tests fast. */
export const small = (change: Partial<Snapshot> = {}): Snapshot =>
  snapshot({ stations: snapshot().stations.slice(0, 8), ...change });

/** Starts the page with invented data. Needs fake timers. */
export function start(deps: Partial<AppDeps> = {}, client = new FixtureClient(small())): Harness {
  document.body.innerHTML = '<div id="app"></div>';
  const root = document.querySelector<HTMLElement>('#app') as HTMLElement;
  const app = startApp(root, {
    createClient: () => client,
    loadRegistry: () => REGISTRY,
    buildTrips,
    sortTrips,
    distanceKm,
    now: () => NOW,
    ...deps,
  });
  vi.advanceTimersByTime(50);
  return {
    app,
    client,
    emit(next) {
      client.emit(small(next));
      vi.advanceTimersByTime(50);
    },
  };
}
