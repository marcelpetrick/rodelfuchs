// SPDX-License-Identifier: GPL-3.0-or-later
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installTooltips } from '../../../src/ui/effects';
import { all, byId, click, media, polyfill, start } from './setup';

interface Touch {
  x?: number;
  y?: number;
  pointerType?: string;
  isPrimary?: boolean;
}
const send = (target: EventTarget, type: string, touch: Touch = {}): MouseEvent => {
  const { x = 0, y = 0, pointerType = 'touch', isPrimary = true } = touch;
  const init = { bubbles: true, cancelable: true, clientX: x, clientY: y };
  const event = Object.assign(new MouseEvent(type, init), { pointerType, isPrimary, pointerId: 1 });
  target.dispatchEvent(event);
  return event;
};
const wait = (ms: number): void => void vi.advanceTimersByTime(ms);
const isOpen = (): boolean => document.querySelector('.tooltip.is-open') !== null;

beforeEach(() => {
  vi.useFakeTimers();
  polyfill();
  media.clear();
  localStorage.clear();
  history.replaceState(null, '', '/');
});
afterEach(() => {
  vi.useRealTimers();
});

describe('REQ-056: a long press', () => {
  let stop = (): void => undefined;
  let button: HTMLElement;
  let plain: HTMLElement;
  const clicked = vi.fn();

  beforeEach(() => {
    document.body.innerHTML =
      '<div id="row"><button id="tip" data-tip="Erklärung"><b>Wort</b></button></div>' +
      '<button id="plain">Ohne</button>';
    button = document.querySelector('#tip') as HTMLElement;
    plain = document.querySelector('#plain') as HTMLElement;
    clicked.mockClear();
    button.addEventListener('click', clicked);
    plain.addEventListener('click', clicked);
    stop = installTooltips();
  });
  afterEach(() => stop());

  const longPress = (): void => {
    send(button.firstElementChild as Element, 'pointerdown');
    wait(500);
  };

  it('shows the tooltip after half a second, and the click that follows does nothing', () => {
    send(button.firstElementChild as Element, 'pointerdown');
    wait(499);
    expect(isOpen()).toBe(false);
    wait(1);
    expect(document.querySelector('.tooltip')?.textContent).toBe('Erklärung');
    expect(isOpen()).toBe(true);
    send(button, 'pointerup');
    // The browser moves the focus when the finger leaves.
    button.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    expect(send(button, 'click').defaultPrevented).toBe(true);
    expect(clicked).not.toHaveBeenCalled();
    expect(isOpen()).toBe(true);
  });

  it('works with a pen, which may have no hover', () => {
    send(button, 'pointerdown', { pointerType: 'pen' });
    wait(500);
    expect(isOpen()).toBe(true);
    send(button, 'pointerup', { pointerType: 'pen' });
    send(button, 'pointerdown', { pointerType: 'mouse' });
    wait(500);
    expect(isOpen()).toBe(false);
  });

  it('works on the words of a switch, and does not flip it', () => {
    plain.outerHTML =
      '<label><input id="switch" type="checkbox" data-tip="Schalter"><span id="words">Wort</span></label>' +
      '<label><input type="checkbox"><span id="bare">Ohne</span></label>';
    const box = document.querySelector('#switch') as HTMLInputElement;
    const words = document.querySelector('#words') as HTMLElement;
    send(words, 'pointerdown');
    wait(500);
    expect(document.querySelector('.tooltip')?.textContent).toBe('Schalter');
    expect(box.getAttribute('aria-describedby')).toBe('tooltip');
    send(words, 'pointerup');
    send(words, 'click');
    expect(box.checked).toBe(false);
    send(document.querySelector('#bare') as HTMLElement, 'pointerdown');
    wait(500);
    expect(isOpen()).toBe(false);
  });

  it('goes with the next tap, which works as always', () => {
    longPress();
    send(button, 'pointerup');
    send(plain, 'pointerdown');
    expect(isOpen()).toBe(false);
    send(plain, 'pointerup');
    send(plain, 'click');
    expect(clicked).toHaveBeenCalledTimes(1);
  });

  it('goes on scroll and after some seconds', () => {
    longPress();
    document.querySelector('#row')?.dispatchEvent(new Event('scroll'));
    expect(isOpen()).toBe(false);
    longPress();
    wait(4999);
    expect(isOpen()).toBe(true);
    wait(1);
    expect(isOpen()).toBe(false);
  });

  it('swallows only the click of its own release', () => {
    longPress();
    send(button, 'pointerup');
    // Many browsers send no click after a long press. A later one comes from a keyboard.
    wait(400);
    button.click();
    expect(clicked).toHaveBeenCalledTimes(1);
  });

  it('is no long press when the finger leaves early: the tap clicks', () => {
    send(button, 'pointerdown');
    wait(200);
    send(button, 'pointerup');
    send(button, 'click');
    wait(1000);
    expect(isOpen()).toBe(false);
    expect(clicked).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['swipes', () => send(button, 'pointermove', { x: 11 })],
    ['scrolls', () => document.querySelector('#row')?.dispatchEvent(new Event('scroll'))],
    ['hands over to the browser', () => send(button, 'pointercancel')],
    ['gets a second one', () => send(button, 'pointerdown', { isPrimary: false })],
  ])('is no long press when the finger %s', (_what, happens) => {
    send(button, 'pointerdown');
    wait(100);
    happens();
    wait(1000);
    expect(isOpen()).toBe(false);
  });

  it('allows a finger to tremble', () => {
    send(button, 'pointerdown', { x: 50, y: 50 });
    send(button, 'pointermove', { x: 56, y: 45 });
    wait(500);
    expect(isOpen()).toBe(true);
  });

  it('needs an element with a tooltip, and a finger', () => {
    send(plain, 'pointerdown');
    wait(1000);
    expect(isOpen()).toBe(false);
    send(button, 'pointerdown', { pointerType: 'mouse' });
    wait(1000);
    expect(isOpen()).toBe(false);
    send(button, 'click');
    expect(clicked).toHaveBeenCalledTimes(1);
  });

  it('shows nothing when a redraw has replaced the element', () => {
    send(button, 'pointerdown');
    button.remove();
    wait(1000);
    expect(isOpen()).toBe(false);
  });

  it('opens no menu of the browser, whether it asks before, during or after', () => {
    send(button, 'pointerdown');
    wait(400);
    // A system with a shorter long press.
    expect(send(button, 'contextmenu').defaultPrevented).toBe(true);
    expect(isOpen()).toBe(true);
    expect(send(button, 'contextmenu').defaultPrevented).toBe(true);
    send(button, 'pointerup');
    expect(send(button, 'contextmenu').defaultPrevented).toBe(true);
    expect(isOpen()).toBe(true);
  });

  it('leaves every other menu of the browser alone', () => {
    expect(send(button, 'contextmenu').defaultPrevented).toBe(false);
    send(plain, 'pointerdown');
    expect(send(plain, 'contextmenu').defaultPrevented).toBe(false);
    send(button, 'pointerdown');
    send(button, 'pointermove', { y: 40 });
    expect(send(button, 'contextmenu').defaultPrevented).toBe(false);
  });

  it('is forgotten when the page ends', () => {
    send(button, 'pointerdown');
    stop();
    wait(1000);
    expect(document.querySelector('.tooltip')).toBeNull();
    send(button, 'click');
    expect(clicked).toHaveBeenCalledTimes(1);
  });
});

it('REQ-056: a long press on a tool explains it and does not use it', () => {
  const { app } = start();
  const tool = byId('filters-open');
  send(tool, 'pointerdown');
  wait(500);
  expect(document.querySelector('.tooltip.is-open')?.textContent).toContain('Schnee, Preis');
  send(tool, 'pointerup');
  send(tool, 'click');
  expect(all('filters')).toHaveLength(0);
  send(tool, 'pointerdown');
  send(tool, 'pointerup');
  click('filters-open');
  expect(all('filters')).toHaveLength(1);
  app.dispose();
});
