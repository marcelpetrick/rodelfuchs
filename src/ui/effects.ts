// SPDX-License-Identifier: GPL-3.0-or-later
import { h } from './dom';
import type { ThemeChoice } from './settings';

const DARK = '(prefers-color-scheme: dark)';
const REDUCED = '(prefers-reduced-motion: reduce)';

export const prefersReducedMotion = (): boolean => window.matchMedia(REDUCED).matches;

/** The bar of the browser. The same two colours stand in index.html. */
export const BAR_COLOURS = { light: '#f5f9fd', dark: '#101a28' } as const;

export interface Theme {
  set(choice: ThemeChoice): void;
  dispose(): void;
}

/** Keeps the page and the bar of the browser light or dark, also when the system changes. */
export function createTheme(initial: ThemeChoice): Theme {
  const system = window.matchMedia(DARK);
  let choice = initial;
  const apply = (): void => {
    const dark = choice === 'dark' || (choice === 'system' && system.matches);
    const look = dark ? 'dark' : 'light';
    document.documentElement.dataset['theme'] = look;
    // The tags follow the system. Both get the colour of the choice.
    for (const bar of document.querySelectorAll('meta[name="theme-color"]'))
      bar.setAttribute('content', BAR_COLOURS[look]);
  };
  system.addEventListener('change', apply);
  apply();
  return {
    set(next) {
      choice = next;
      if ('startViewTransition' in document && !prefersReducedMotion()) {
        // The browser may skip the effect, for example in a hidden tab. The theme changes anyway.
        document.startViewTransition(apply).ready.catch(() => undefined);
      } else apply();
    },
    dispose: () => system.removeEventListener('change', apply),
  };
}

interface Flake {
  x: number;
  y: number;
  radius: number;
  speed: number;
  phase: number;
}

export interface Snowfall {
  set(on: boolean): void;
  dispose(): void;
}

/** Decorative flakes inside "home". They never take clicks and stop when the tab is hidden. */
export function createSnowfall(
  random: () => number = Math.random,
  home: HTMLElement = document.body,
): Snowfall {
  const canvas = h('canvas', {
    class: 'snowfall',
    attrs: { 'aria-hidden': 'true', 'data-testid': 'snowfall-canvas' },
  });
  let wanted = false;
  let frame = 0;
  let last = 0;
  let flakes: Flake[] = [];

  const resize = (): void => {
    const scale = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(window.innerWidth * scale);
    canvas.height = Math.round(window.innerHeight * scale);
    canvas.getContext('2d')?.setTransform(scale, 0, 0, scale, 0, 0);
    const count = Math.min(90, Math.round((window.innerWidth * window.innerHeight) / 12_000));
    flakes = Array.from({ length: count }, () => ({
      x: random() * window.innerWidth,
      y: random() * window.innerHeight,
      radius: 1 + random() * 2.4,
      speed: 18 + random() * 34,
      phase: random() * Math.PI * 2,
    }));
  };

  const draw = (time: number): void => {
    const context = canvas.getContext('2d');
    if (!context) return;
    const seconds = Math.min(0.1, (time - last) / 1000);
    last = time;
    context.clearRect(0, 0, window.innerWidth, window.innerHeight);
    // On the dark map, many bright flakes look like stations.
    const dark = document.documentElement.dataset['theme'] === 'dark';
    context.fillStyle = dark ? 'rgba(255, 255, 255, 0.45)' : 'rgba(255, 255, 255, 0.95)';
    // The thin blue edge keeps the flakes visible on white surfaces.
    context.strokeStyle = 'rgba(70, 120, 180, 0.38)';
    context.lineWidth = 0.8;
    for (const flake of dark ? flakes.slice(0, Math.ceil(flakes.length / 2)) : flakes) {
      flake.y += flake.speed * seconds;
      if (flake.y > window.innerHeight + 5) flake.y = -5;
      const x = flake.x + Math.sin(time / 1600 + flake.phase) * 14;
      context.beginPath();
      context.arc(x, flake.y, flake.radius, 0, Math.PI * 2);
      context.fill();
      if (!dark) context.stroke();
    }
    frame = requestAnimationFrame(draw);
  };

  const update = (): void => {
    cancelAnimationFrame(frame);
    if (!wanted) {
      canvas.remove();
      return;
    }
    if (!canvas.isConnected) {
      home.append(canvas);
      resize();
    }
    if (document.hidden) return;
    last = performance.now();
    frame = requestAnimationFrame(draw);
  };

  const end = new AbortController();
  const { signal } = end;
  window.addEventListener(
    'resize',
    () => {
      if (wanted) resize();
    },
    { signal },
  );
  document.addEventListener('visibilitychange', update, { signal });
  return {
    set(on) {
      wanted = on;
      update();
    },
    dispose() {
      end.abort();
      wanted = false;
      update();
    },
  };
}

const LONG_PRESS_MS = 500;
/** A finger that moves further swipes or drags. */
const FINGER_SLOP_PX = 10;
const TOUCH_TIP_MS = 5000;
/** The browser sends the click of a release, if any, well within this time. */
const RELEASE_MS = 400;

/** The element that explains itself here. The words of a switch stand beside its data-tip. */
function tipped(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  const own = target.closest<HTMLElement>('[data-tip]');
  if (own) return own;
  const control = target.closest('label')?.control;
  return control?.dataset['tip'] === undefined ? null : control;
}

/**
 * One shared tooltip for every element with data-tip: on mouse hover, on keyboard focus and after
 * a long press of a finger. Returns the function that ends it.
 */
export function installTooltips(): () => void {
  const end = new AbortController();
  const { signal } = end;
  const tip = h('div', {
    class: 'tooltip',
    attrs: { id: 'tooltip', role: 'tooltip', popover: 'manual' },
  });
  document.body.append(tip);
  let owner: HTMLElement | null = null;
  /** The finger that may become a long press, or is one. */
  let press: { target: HTMLElement; x: number; y: number } | null = null;
  let pressTimer = 0;
  /** True while a finger has opened the tooltip. */
  let byTouch = false;
  let touchTimer = 0;
  /** The long press has shown the tooltip, so its release must not use the control as well. */
  let used = false;
  let usedTimer = 0;
  let retryTimer = 0;

  const hide = (): void => {
    byTouch = false;
    window.clearTimeout(touchTimer);
    window.clearTimeout(retryTimer);
    owner?.removeAttribute('aria-describedby');
    owner = null;
    tip.classList.remove('is-open');
    tip.hidePopover?.();
  };
  /** False when the browser refuses. */
  const place = (next: HTMLElement): boolean => {
    try {
      // The popover layer lies above open dialogs. Old browsers use the plain fixed box.
      tip.showPopover?.();
    } catch {
      return false;
    }
    tip.classList.add('is-open');
    const box = next.getBoundingClientRect();
    const own = tip.getBoundingClientRect();
    const below = box.bottom + 8 + own.height < window.innerHeight;
    const left = Math.min(
      window.innerWidth - own.width - 8,
      Math.max(8, box.left + box.width / 2 - own.width / 2),
    );
    tip.style.left = `${left}px`;
    tip.style.top = `${below ? box.bottom + 8 : box.top - own.height - 8}px`;
    return true;
  };
  const show = (target: EventTarget | null): void => {
    const next = tipped(target);
    if (next === owner) return;
    hide();
    if (!next) return;
    owner = next;
    tip.textContent = next.dataset['tip'] ?? '';
    next.setAttribute('aria-describedby', 'tooltip');
    if (place(next)) return;
    // A menu that closes gives the focus back before it is closed, and until then the browser
    // opens nothing else. "hide" ends this wait, so the owner is still the same one here.
    retryTimer = window.setTimeout(() => {
      if (!next.isConnected || !place(next)) hide();
    }, 0);
  };

  const endPress = (): void => {
    press = null;
    window.clearTimeout(pressTimer);
  };
  const longPress = (target: HTMLElement): void => {
    window.clearTimeout(pressTimer);
    // New data may have replaced the element under the finger.
    if (!target.isConnected) return;
    show(target);
    byTouch = true;
    used = true;
    touchTimer = window.setTimeout(hide, TOUCH_TIP_MS);
  };
  const release = (): void => {
    endPress();
    window.clearTimeout(usedTimer);
    usedTimer = window.setTimeout(() => (used = false), RELEASE_MS);
  };

  document.addEventListener(
    'pointerover',
    (event) => {
      if (event.pointerType !== 'touch' && event.target !== tip) show(event.target);
    },
    { signal },
  );
  document.addEventListener(
    'focusin',
    (event) => {
      if (event.target instanceof Element && event.target.matches(':focus-visible'))
        show(event.target);
    },
    { signal },
  );
  document.addEventListener(
    'focusout',
    () => {
      // The release of a long press can move the focus. The tooltip stays readable.
      if (!byTouch) hide();
    },
    { signal },
  );
  document.addEventListener(
    'pointerdown',
    (event) => {
      endPress();
      hide();
      used = false;
      window.clearTimeout(usedTimer);
      // A pen may have no hover, so it counts as a finger.
      const target = event.pointerType !== 'mouse' && event.isPrimary ? tipped(event.target) : null;
      if (!target) return;
      press = { target, x: event.clientX, y: event.clientY };
      pressTimer = window.setTimeout(() => longPress(target), LONG_PRESS_MS);
    },
    { signal },
  );
  document.addEventListener(
    'pointermove',
    (event) => {
      if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > FINGER_SLOP_PX)
        endPress();
    },
    { signal },
  );
  document.addEventListener('pointerup', release, { signal });
  document.addEventListener('pointercancel', release, { signal });
  // Scrolling does not bubble.
  document.addEventListener(
    'scroll',
    () => {
      endPress();
      if (byTouch) hide();
    },
    { signal, capture: true },
  );
  document.addEventListener(
    'contextmenu',
    (event) => {
      // Android asks while the finger is down, Windows after it. A mouse keeps its menu.
      if (!press && !used) return;
      event.preventDefault();
      if (press && !used) longPress(press.target);
    },
    { signal },
  );
  document.addEventListener(
    'click',
    (event) => {
      if (!used) return;
      used = false;
      event.preventDefault();
      event.stopImmediatePropagation();
    },
    { signal, capture: true },
  );
  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape') hide();
    },
    { signal, capture: true },
  );
  return () => {
    end.abort();
    endPress();
    hide();
    window.clearTimeout(usedTimer);
    tip.remove();
  };
}

export type SheetState = 'peek' | 'half' | 'full';

const ORDER: SheetState[] = ['peek', 'half', 'full'];

/** The bottom sheet on phones. On wide screens the same panel is a fixed column. */
export class Sheet {
  state: SheetState = 'half';

  constructor(
    private readonly panel: HTMLElement,
    private readonly handle: HTMLElement,
    private readonly onChange: () => void,
  ) {
    let startY = 0;
    let startHeight = 0;
    let moved = false;
    let movedTimer = 0;
    handle.addEventListener('pointerdown', (event) => {
      window.clearTimeout(movedTimer);
      startY = event.clientY;
      startHeight = panel.getBoundingClientRect().height;
      moved = false;
      handle.setPointerCapture?.(event.pointerId);
      panel.classList.add('is-dragging');
    });
    handle.addEventListener('pointermove', (event) => {
      if (!panel.classList.contains('is-dragging')) return;
      if (Math.abs(event.clientY - startY) > 6) moved = true;
      if (moved) panel.style.height = `${startHeight + startY - event.clientY}px`;
    });
    const end = (event: PointerEvent): void => {
      if (!panel.classList.contains('is-dragging')) return;
      panel.classList.remove('is-dragging');
      panel.style.height = '';
      if (!moved) return;
      this.set(this.nearest(startHeight + startY - event.clientY));
      // A finger that drags makes no click. The next one, from the keyboard, must count.
      movedTimer = window.setTimeout(() => (moved = false), RELEASE_MS);
    };
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
    handle.addEventListener('click', () => {
      // The click that ends a drag must not move the sheet again.
      if (moved) moved = false;
      else this.set(this.state === 'half' ? 'full' : this.state === 'full' ? 'peek' : 'half');
    });
    this.set('half');
  }

  set(state: SheetState): void {
    this.state = state;
    this.panel.dataset['sheet'] = state;
    document.body.dataset['sheet'] = state;
    this.handle.setAttribute('aria-expanded', String(state !== 'peek'));
    this.onChange();
  }

  private nearest(height: number): SheetState {
    const part = height / window.innerHeight;
    return ORDER[part < 0.28 ? 0 : part < 0.68 ? 1 : 2] ?? 'half';
  }
}
