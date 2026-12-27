// SPDX-License-Identifier: GPL-3.0-or-later
// The snow map as a layer of Leaflet. It loads the heights of the ground, only while it is on, and
// lets the calculator paint the tiles.
import * as L from 'leaflet';
import type { LatLon } from '../contract/types';
import { readLimited } from '../contract/download';
import { fieldReaches, type FieldPoint } from '../domain/snow-field';
import {
  createCalculator,
  type Calculator,
  type FieldCheck,
  type SnowPoint,
} from './snow-calculator';
import { HEIGHT_CREDITS } from './height-credits';
import { hatchTile, type SnowTheme } from './snow-paint';
import {
  heightTileOf,
  MAX_HEIGHT_ZOOM,
  MIN_SNOW_ZOOM,
  tileAt,
  tileBox,
  tileKey,
  type TileId,
} from './tiles';

/** Terrain Tiles on AWS. The security policy allows this path (config/csp.ts). */
export const HEIGHT_TILES = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/';

const CREDITS = HEIGHT_CREDITS.map(({ text, url }) =>
  url ? `<a href="${url}" target="_blank" rel="noopener">${text}</a>` : text,
).join(' · ');

const PANE = 'snow';
const DOWNLOADS = 4;
const PAINTINGS = 2;
/** A download that takes longer counts as failed: the same limit as for the data sources. */
const TIMEOUT_MS = 15_000;
/** A tile has 256 x 256 points with 3 bytes each: even without packing, 200 kB. */
const MAX_TILE_BYTES = 1_000_000;
/** Height tiles in memory, 256 kB each. A large screen shows about 12. */
const KEEP = 40;

export interface SnowLayerDeps {
  createWorker(): Worker;
  /** Heights are missing. Called once each time that the layer is switched on. */
  onProblem(): void;
  keep?: number;
}

/** "zoom" = the map is too far out for a value. */
export type SnowAnswer = Omit<SnowPoint, 'value'> & { value: SnowPoint['value'] | 'zoom' };

interface Shown {
  tile: TileId;
  /** What the picture was made of. It changes with the values, the theme and the heights. */
  look: string;
  /** The picture shows values. Without them it is hatched. */
  complete: boolean;
}

interface Heights {
  state: 'waiting' | 'loading' | 'ready' | 'failed';
  abort: AbortController;
  /** Ends when the download has ended, well or not. */
  end: Promise<void>;
}

const newHeights = (): Heights => ({
  state: 'waiting',
  abort: new AbortController(),
  end: Promise.resolve(),
});

/** The height tile of a map tile first, then the neighbours that its edges touch. */
function heightTiles(tile: TileId): [own: TileId, ...others: TileId[]] {
  const own = heightTileOf(tile);
  const size = 2 ** (tile.z - own.z);
  const sides = (position: number, start: number): number[] => {
    const inside = position - start * size;
    return [0, ...(inside === 0 ? [-1] : []), ...(inside === size - 1 ? [1] : [])];
  };
  const others = sides(tile.y, own.y).flatMap((y) =>
    sides(tile.x, own.x).map((x) => ({ z: own.z, x: own.x + x, y: own.y + y })),
  );
  return [own, ...others.slice(1)];
}

const NOT_CHECKED: FieldCheck = { quality: null, leftOut: [] };

const theme = (): SnowTheme =>
  document.documentElement.dataset['theme'] === 'dark' ? 'dark' : 'light';

export class SnowLayer extends L.GridLayer {
  private readonly shown = new Map<HTMLElement, Shown>();
  /** Insertion order is the order of the last use. */
  private readonly heights = new Map<string, Heights>();
  private readonly queue = new Set<HTMLElement>();
  private painting = 0;
  /** Counts the starts, so that a late error does not count for the new one. */
  private starts = 0;
  private points: FieldPoint[] = [];
  private pointsKey = '';
  /** Counts the fields that the calculator has; 0 = none yet. */
  private field = 0;
  private check: Promise<FieldCheck> = Promise.resolve(NOT_CHECKED);
  /** The height tile of the last point that somebody asked for. */
  private pointKey = '';
  /** null = switched off. Each switching on has its own one, so late answers find nothing. */
  private calculator: Calculator | null = null;
  private toldProblem = false;
  private hatching: { key: string; pixels: Uint8ClampedArray<ArrayBuffer> } | null = null;
  private readonly themes = new MutationObserver(() => this.refresh());

  constructor(private readonly deps: SnowLayerDeps) {
    super({ pane: PANE, attribution: CREDITS, className: 'snow-tiles' });
    this.on('tileunload', ({ tile }: L.TileEvent) => {
      this.shown.delete(tile);
      this.queue.delete(tile);
      this.dropDownloads();
    });
  }

  override onAdd(map: L.Map): this {
    if (!map.getPane(PANE)) {
      // Above the base map (200), below the lines (400) and the markers.
      map.createPane(PANE).style.zIndex = '250';
    }
    this.toldProblem = false;
    this.start();
    this.themes.observe(document.documentElement, { attributeFilter: ['data-theme'] });
    super.onAdd(map);
    return this;
  }

  override onRemove(map: L.Map): this {
    this.themes.disconnect();
    this.calculator?.dispose();
    this.calculator = null;
    super.onRemove(map);
    this.shown.clear();
    this.queue.clear();
    this.forgetAll();
    return this;
  }

  /** New readings. The same readings again change nothing. */
  update(points: FieldPoint[]): Promise<FieldCheck> {
    const key = JSON.stringify(points);
    if (key !== this.pointsKey) {
      this.points = points;
      this.pointsKey = key;
      if (this.calculator) this.sendField();
    }
    return this.check;
  }

  /**
   * Height and depth at a point. The height comes from the finest tiles, also when the picture
   * uses coarser ones. "onWait" tells that it needs a download first. The answer is null when
   * nobody waits for it any more: the layer went off, or somebody asked for another point.
   */
  async ask(point: LatLon, onWait: () => void): Promise<SnowAnswer | null> {
    const { calculator, _map: map } = this as unknown as {
      calculator: Calculator | null;
      _map: L.Map;
    };
    if (!calculator) return null;
    if (map.getZoom() < MIN_SNOW_ZOOM) return { heightM: null, value: 'zoom' };
    if (!fieldReaches(this.points, pointBox(point))) return { heightM: null, value: 'far' };
    const key = tileKey(tileAt(point, MAX_HEIGHT_ZOOM));
    this.pointKey = key;
    let entry = this.heights.get(key);
    if (!entry || entry.state === 'failed') {
      entry = newHeights();
      this.heights.set(key, entry);
    }
    // Somebody waits for this one, so it does not queue behind the picture.
    if (entry.state === 'waiting') this.load(key, entry);
    if (entry.state === 'loading') {
      onWait();
      await entry.end;
      if (calculator !== this.calculator || key !== this.pointKey) return null;
    }
    return calculator
      .ask({ type: 'point', point })
      .catch(() => ({ heightM: null, value: 'no-height' }));
  }

  protected override createTile(coords: L.Coords, done: L.DoneCallback): HTMLElement {
    const canvas = document.createElement('canvas');
    // Quarter steps keep the hatching whole on screens with a scale such as 1.25.
    const sharp = Math.min(2, Math.max(1, Math.round((window.devicePixelRatio || 1) * 4) / 4));
    canvas.width = canvas.height = 256 * sharp;
    const { x, y, z } = coords;
    const tile = { x, y, z };
    this.shown.set(canvas, { tile, look: '', complete: false });
    // The hatching is a full picture. Leaflet knows the tile only after this function.
    queueMicrotask(() => done(undefined, canvas));
    const own = tileKey(heightTileOf(tile));
    // Somebody looks here again: a failed download gets another chance.
    if (this.heights.get(own)?.state === 'failed') this.heights.delete(own);
    this.prepare(canvas);
    return canvas;
  }

  private start(): void {
    this.calculator = createCalculator(this.deps.createWorker, () => {
      this.forgetAll();
      this.resetPainting();
      this.sendField();
    });
    this.resetPainting();
    this.sendField();
  }

  private resetPainting(): void {
    this.painting = 0;
    this.starts += 1;
  }

  private sendField(): void {
    const { calculator } = this;
    const key = this.pointsKey;
    // A failed download may work by now.
    for (const [name, { state }] of this.heights) {
      if (state === 'failed') this.heights.delete(name);
    }
    const check = (calculator as Calculator).ask({ type: 'field', points: this.points });
    // After a broken worker the page has asked again by now, so its newer check counts.
    const checked: Promise<FieldCheck> = check.catch(() =>
      this.check === checked ? NOT_CHECKED : this.check,
    );
    this.check = checked;
    void check.then(
      () => {
        if (calculator !== this.calculator || key !== this.pointsKey || key === '') return;
        this.field += 1;
        this.refresh();
      },
      () => undefined,
    );
  }

  private refresh(): void {
    for (const canvas of this.shown.keys()) this.prepare(canvas);
  }

  private needsHeights(tile: TileId): boolean {
    return this.field > 0 && tile.z >= MIN_SNOW_ZOOM && fieldReaches(this.points, tileBox(tile));
  }

  /** Loads the heights for a tile, or queues its painting when it looks different now. */
  private prepare(canvas: HTMLElement): void {
    const shown = this.shown.get(canvas);
    if (!shown) return;
    if (!this.needsHeights(shown.tile)) {
      this.hatch(canvas, shown);
      return;
    }
    const own = tileKey(heightTileOf(shown.tile));
    const known = this.heights.get(own);
    if (known?.state !== 'ready') {
      // Old values stay until the new ones are there. Without any, the tile says "no data".
      if (!shown.complete || known?.state === 'failed') this.hatch(canvas, shown);
      if (known) return;
      this.heights.set(own, newHeights());
      this.download();
      return;
    }
    this.heights.delete(own);
    this.heights.set(own, known);
    if (this.lookOf(shown.tile) === shown.look) return;
    this.queue.add(canvas);
    this.paint();
  }

  /** No colour means "no snow", so a tile without values is hatched from the first moment on. */
  private hatch(canvas: HTMLElement, shown: Shown): void {
    this.queue.delete(canvas);
    const look = `hatch|${theme()}`;
    if (shown.look === look) return;
    shown.look = look;
    shown.complete = false;
    const { width: size } = canvas as HTMLCanvasElement;
    // Every tile has the same hatching, so one picture is enough for all.
    const key = `${size}|${look}`;
    if (this.hatching?.key !== key) this.hatching = { key, pixels: hatchTile(size, theme()) };
    draw(canvas, this.hatching.pixels);
  }

  private lookOf(tile: TileId): string {
    const ready = heightTiles(tile).map(
      (heights) => this.heights.get(tileKey(heights))?.state === 'ready',
    );
    return `${this.field}|${theme()}|${ready.join()}`;
  }

  private download(): void {
    const all = [...this.heights];
    let free = DOWNLOADS - all.filter(([, { state }]) => state === 'loading').length;
    for (const [key, entry] of all) {
      if (free <= 0) return;
      if (entry.state !== 'waiting') continue;
      free -= 1;
      this.load(key, entry);
    }
  }

  private load(key: string, entry: Heights): void {
    entry.state = 'loading';
    entry.end = this.loadFile(key, entry);
  }

  private async loadFile(key: string, entry: Heights): Promise<void> {
    const calculator = this.calculator as Calculator;
    const isCurrent = (): boolean => this.heights.get(key) === entry;
    try {
      const file = await fetchFile(`${HEIGHT_TILES}${key}.png`, entry.abort);
      if (!isCurrent()) return;
      await calculator.ask({ type: 'heights', key, file });
      if (isCurrent()) entry.state = 'ready';
      // Nobody waits for them any more, so the calculator need not keep them.
      else if (!this.heights.has(key)) this.forget(key);
    } catch {
      if (!isCurrent()) return;
      entry.state = 'failed';
      if (!this.toldProblem) this.deps.onProblem();
      this.toldProblem = true;
    }
    if (!isCurrent()) return;
    this.trim();
    for (const [canvas, { tile, complete }] of this.shown) {
      // A complete picture waits for the last download: it only gets better edges.
      if (!complete && tileKey(heightTileOf(tile)) === key) this.prepare(canvas);
    }
    this.download();
    if (![...this.heights.values()].some(({ state }) => state === 'loading')) this.refresh();
  }

  private paint(): void {
    const { calculator } = this;
    for (const canvas of this.queue) {
      if (!calculator || this.painting >= PAINTINGS) return;
      this.queue.delete(canvas);
      const shown = this.shown.get(canvas) as Shown;
      const { tile } = shown;
      const { width: size } = canvas as HTMLCanvasElement;
      const look = this.lookOf(tile);
      shown.look = look;
      const { starts } = this;
      this.painting += 1;
      calculator.ask({ type: 'paint', tile, size, theme: theme() }).then(
        (pixels) => {
          this.painting -= 1;
          // The look has changed when the tile was hatched meanwhile, or will be painted again.
          if (this.shown.get(canvas) === shown && shown.look === look) {
            shown.complete = true;
            draw(canvas, pixels);
          }
          this.paint();
        },
        () => {
          // After a broken worker the new start paints everything again.
          if (starts !== this.starts) return;
          this.painting -= 1;
          this.paint();
        },
      );
    }
  }

  /** The height tiles that the view needs, also for its edges, and the one of the open point. */
  private neededKeys(): Set<string> {
    const tiles = [...this.shown.values()].flatMap(({ tile }) => heightTiles(tile).map(tileKey));
    return new Set([this.pointKey, ...tiles]);
  }

  private dropDownloads(): void {
    const tiles = [...this.shown.values()].map(({ tile }) => tileKey(heightTileOf(tile)));
    const own = new Set([this.pointKey, ...tiles]);
    for (const [key, { state, abort }] of this.heights) {
      if (own.has(key) || state === 'ready' || state === 'failed') continue;
      this.heights.delete(key);
      abort.abort();
    }
    if (this.calculator) this.download();
  }

  private trim(): void {
    const needed = this.neededKeys();
    for (const key of this.heights.keys()) {
      if (this.heights.size <= (this.deps.keep ?? KEEP)) return;
      if (needed.has(key)) continue;
      this.heights.delete(key);
      this.forget(key);
    }
  }

  private forget(key: string): void {
    // A broken worker has forgotten everything anyway.
    this.calculator?.ask({ type: 'forget', key }).catch(() => undefined);
  }

  private forgetAll(): void {
    const all = [...this.heights.values()];
    this.heights.clear();
    for (const { abort } of all) abort.abort();
  }
}

/** Loads a file. The time limit covers all of it, not only its first byte. */
async function fetchFile(url: string, abort: AbortController): Promise<ArrayBuffer> {
  const limit = setTimeout(() => abort.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal: abort.signal, credentials: 'omit' });
    if (!response.ok) throw new Error('No height tile');
    return (await readLimited(response, MAX_TILE_BYTES)).buffer;
  } finally {
    clearTimeout(limit);
  }
}

function draw(canvas: HTMLElement, pixels: Uint8ClampedArray<ArrayBuffer>): void {
  const { width } = canvas as HTMLCanvasElement;
  const context = (canvas as HTMLCanvasElement).getContext('2d');
  context?.putImageData(new ImageData(pixels, width), 0, 0);
}

/** A box around a single point. */
const pointBox = ({ lat, lon }: LatLon) => ({ north: lat, south: lat, west: lon, east: lon });
