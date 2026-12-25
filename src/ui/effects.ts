// SPDX-License-Identifier: GPL-3.0-or-later
import { h } from './dom';
import type { ThemeChoice } from './settings';

const DARK = '(prefers-color-scheme: dark)';
const REDUCED = '(prefers-reduced-motion: reduce)';

export const prefersReducedMotion = (): boolean => window.matchMedia(REDUCED).matches;

/** Keeps <html data-theme> at "light" or "dark", also when the system changes. */
export function createTheme(initial: ThemeChoice): { set(choice: ThemeChoice): void } {
  const system = window.matchMedia(DARK);
  let choice = initial;
  const apply = (): void => {
    const dark = choice === 'dark' || (choice === 'system' && system.matches);
    document.documentElement.dataset['theme'] = dark ? 'dark' : 'light';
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
}

/** Decorative flakes above the page. They never take clicks and stop when the tab is hidden. */
export function createSnowfall(random: () => number = Math.random): Snowfall {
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
      document.body.append(canvas);
      resize();
    }
    if (document.hidden) return;
    last = performance.now();
    frame = requestAnimationFrame(draw);
  };

  window.addEventListener('resize', () => {
    if (wanted) resize();
  });
  document.addEventListener('visibilitychange', update);
  return {
    set(on) {
      wanted = on;
      update();
    },
  };
}

/** One shared tooltip for every element with data-tip: on mouse hover and on keyboard focus. */
export function installTooltips(): void {
  const tip = h('div', {
    class: 'tooltip',
    attrs: { id: 'tooltip', role: 'tooltip', popover: 'manual' },
  });
  document.body.append(tip);
  let owner: HTMLElement | null = null;

  const hide = (): void => {
    owner?.removeAttribute('aria-describedby');
    owner = null;
    tip.classList.remove('is-open');
    tip.hidePopover?.();
  };
  const show = (target: EventTarget | null): void => {
    const next = target instanceof Element ? target.closest<HTMLElement>('[data-tip]') : null;
    if (next === owner) return;
    hide();
    if (!next) return;
    owner = next;
    tip.textContent = next.dataset['tip'] ?? '';
    next.setAttribute('aria-describedby', 'tooltip');
    // The popover layer lies above open dialogs. Old browsers use the plain fixed box.
    tip.showPopover?.();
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
  };

  document.addEventListener('pointerover', (event) => {
    if (event.pointerType !== 'touch' && event.target !== tip) show(event.target);
  });
  document.addEventListener('focusin', (event) => {
    if (event.target instanceof Element && event.target.matches(':focus-visible'))
      show(event.target);
  });
  document.addEventListener('focusout', hide);
  document.addEventListener('pointerdown', hide);
  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape') hide();
    },
    true,
  );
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
    handle.addEventListener('pointerdown', (event) => {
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
      if (moved) this.set(this.nearest(startHeight + startY - event.clientY));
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
