// SPDX-License-Identifier: GPL-3.0-or-later
import * as L from 'leaflet';
import { MarkerClusterGroup, type MarkerCluster } from 'leaflet.markercluster';
import type { LatLon, Layers, MapViewState, Station, Trip } from '../contract/types';
import { MUNICH } from '../domain';
import type { Translator } from '../i18n';
import {
  clusterIcon,
  destinationIcon,
  destinationLabel,
  originIcon,
  stationDepth,
  stationIcon,
} from './markers';

export interface MapEvents {
  onDestination(id: string): void;
  onStation(station: Station): void;
  onPoint(point: LatLon): void;
  /** The Enter key on the map itself means its centre. */
  onEnter(point: LatLon): void;
  onMove(view: MapViewState): void;
  /** The pictures of the map stop loading, or load again. */
  onPictures(work: boolean): void;
}

export interface MapData {
  tr: Translator;
  now: Date;
  trips: Trip[];
  stations: Station[];
  layers: Layers;
  selectedId: string | null;
  selectedStationId: string | null;
  favourites: string[];
  origin: LatLon & { name: string };
}

export interface Measurement {
  from: LatLon;
  to: LatLon;
  label: string;
}

interface Entry {
  marker: L.Marker;
  /** Everything that the icon shows. The icon changes only when this text changes. */
  look: string;
}

type Kind = 'destination' | 'station';

const REDUCED = '(prefers-reduced-motion: reduce)';

type Box = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>;
/** Leaflet knows "reset", its types do not: the map goes exactly there and does not slide. */
const JUMP = { animate: false, reset: true } as L.ZoomPanOptions;
/** No step of the zoom is animated: not after two fingers, and none is small enough for a button. */
const STILL: L.MapOptions = { zoomAnimation: false, zoomAnimationThreshold: -1 };
const GAP = 8;
/** So many pictures of the map must fail before the page says so. One gap can be chance. */
const SEVERAL = 3;
/** At least this many pixels stay free for the points of "fit". */
const LEAST_ROOM = 40;

/** The signs grow with the text of the page up to this factor: --mark in main.css. */
const MAX_MARK = 1.25;

/** How much larger than normal the signs are. Their groups must keep the same distance. */
function markScale(): number {
  const text = parseFloat(getComputedStyle(document.documentElement).fontSize);
  return Math.min(Math.max(text / 16, 1), MAX_MARK);
}

/** So far must start and end move to lie between "from" and "to". The start counts most. */
function way(start: number, end: number, from: number, to: number): number {
  return start < from ? from - start : Math.max(Math.min(0, to - end), from - start);
}

/** So far must the map move that nothing hides a window: not its edge, the lid above, the credits. */
export function wayInto(box: Box, map: Box, lid: Box, credits: Box): { x: number; y: number } {
  const x = way(box.left, box.right, map.left + GAP, map.right - GAP);
  const isBelow = box.left + x < lid.right && lid.left < box.right + x;
  const top = isBelow ? Math.max(map.top, lid.bottom) : map.top;
  return { x, y: way(box.top, box.bottom, top + GAP, credits.top - GAP) };
}

/**
 * The shortest way for the map that frees a marker from the lids and brings it into the frame. null
 * = there is no free place. The best place touches an edge, so only the edges are tried.
 */
export function wayOut(box: Box, frame: Box, lids: Box[]): { x: number; y: number } | null {
  const isFree = (x: number, y: number, gap: number): boolean => {
    const [left, right] = [box.left + x - gap, box.right + x + gap];
    const [top, bottom] = [box.top + y - gap, box.bottom + y + gap];
    return (
      left >= frame.left &&
      right <= frame.right &&
      top >= frame.top &&
      bottom <= frame.bottom &&
      lids.every(
        (lid) => right <= lid.left || left >= lid.right || bottom <= lid.top || top >= lid.bottom,
      )
    );
  };
  if (isFree(0, 0, 0)) return { x: 0, y: 0 };
  const xs = [0, frame.left + GAP - box.left, frame.right - GAP - box.right];
  const ys = [0, frame.top + GAP - box.top, frame.bottom - GAP - box.bottom];
  for (const lid of lids) {
    xs.push(lid.left - GAP - box.right, lid.right + GAP - box.left);
    ys.push(lid.top - GAP - box.bottom, lid.bottom + GAP - box.top);
  }
  const [best] = xs
    .flatMap((x) => ys.map((y) => ({ x, y })))
    // Half a pixel less than the gap, because the sums are not exact.
    .filter(({ x, y }) => isFree(x, y, GAP - 0.5))
    .sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y));
  return best ?? null;
}

/** A window whose content can change. It gives the focus back only when it has the focus. */
export class PointPopup extends L.Popup {
  override onRemove(map: L.Map): this {
    // Asked before Leaflet takes the window away, because the focus goes with it.
    const hadFocus = this.getElement()?.contains(document.activeElement);
    super.onRemove(map);
    if (hadFocus) map.getContainer().focus({ preventScroll: true });
    return this;
  }

  /** Fits the window to its new content. The map stays where the visitor has moved it. */
  resize(): void {
    this.options.autoPan = false;
    const focused = document.activeElement as HTMLElement;
    const isInside = this.getElement()?.contains(focused);
    // Leaflet takes the content out and puts it in again, and that drops the focus.
    this.update();
    if (isInside) focused.focus({ preventScroll: true });
  }
}

/** The Leaflet map with its two marker layers and the distance line. */
export class MapView {
  readonly map: L.Map;
  private data: MapData | null = null;
  private readonly groups: Record<Kind, L.Layer & MarkerClusterGroup>;
  private readonly entries: Record<Kind, Map<string, Entry>> = {
    destination: new Map(),
    station: new Map(),
  };
  /** The markers of the places that pass all filters. */
  private readonly matches = new WeakSet<L.Marker>();
  private readonly munich: L.Marker;
  private readonly origin: L.Marker;
  private readonly line = L.layerGroup();
  private readonly zoomControl = L.control.zoom({ position: 'topright' });
  private readonly pictures: L.TileLayer;
  private havePictures = true;
  /** The pictures since the map last began to load some. "before" = failed while none loaded. */
  private count = { failed: 0, loaded: 0, before: 0 };
  /** A picture has failed since all of them were asked for the last time. */
  private hasGaps = false;
  private readonly motion: L.MapOptions;
  /** How the map goes to a new view: undefined = as Leaflet likes. */
  private jump: L.ZoomPanOptions | undefined;

  constructor(
    container: HTMLElement,
    view: MapViewState,
    private readonly events: MapEvents,
  ) {
    this.map = L.map(container, {
      center: [view.lat, view.lon],
      zoom: view.zoom,
      minZoom: 5,
      maxZoom: 18,
      zoomControl: false,
      fadeAnimation: !this.reducedMotion(),
      zoomAnimation: !this.reducedMotion(),
      markerZoomAnimation: !this.reducedMotion(),
    });
    const { zoomAnimation, zoomAnimationThreshold } = this.map.options;
    this.motion = { zoomAnimation, zoomAnimationThreshold } as L.MapOptions;
    this.map.attributionControl.setPrefix(
      '<a href="https://leafletjs.com/" target="_blank" rel="noopener">Leaflet</a>',
    );
    this.pictures = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution:
        '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> · ' +
        '<a href="https://open-meteo.com/" target="_blank" rel="noopener">Weather data by Open-Meteo.com</a>',
    });
    this.watchPictures();
    this.pictures.addTo(this.map);
    this.zoomControl.addTo(this.map);
    L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(this.map);
    // Sledding places always lie above the stations.
    this.map.createPane('destination').style.zIndex = '620';
    this.map.createPane('station').style.zIndex = '610';
    this.groups = { station: this.cluster('station'), destination: this.cluster('destination') };
    this.munich = this.point(MUNICH, 400).addTo(this.map);
    this.origin = this.point(MUNICH, 500).addTo(this.map);
    this.line.addTo(this.map);
    this.map.on('click', (event) =>
      this.events.onPoint({ lat: event.latlng.lat, lon: event.latlng.lng }),
    );
    this.map.on('moveend', () => this.events.onMove(this.view()));
    container.addEventListener('keydown', ({ key, target }) => {
      if (key === 'Enter' && target === container) this.events.onEnter(this.view());
    });
  }

  view(): MapViewState {
    const center = this.map.getCenter();
    return { lat: center.lat, lon: center.lng, zoom: this.map.getZoom() };
  }

  /** True when the point lies in the visible part of the map. */
  shows({ lat, lon }: LatLon): boolean {
    return this.map.getBounds().contains([lat, lon]);
  }

  update(data: MapData): void {
    this.data = data;
    const { tr } = data;
    this.sync(
      'destination',
      new Map(data.trips.map((trip) => [trip.destination.id, trip])),
      (trip) => trip.destination.location,
      (trip) =>
        [
          tr.lang,
          destinationLabel(tr, trip),
          trip.reasons.length === 0,
          trip.destination.id === data.selectedId,
          data.favourites.includes(trip.destination.id),
        ].join('|'),
      (trip) =>
        destinationIcon(tr, trip, {
          selected: trip.destination.id === data.selectedId,
          passes: trip.reasons.length === 0,
          favourite: data.favourites.includes(trip.destination.id),
        }),
      (id) => this.events.onDestination(id),
      (trip) => trip.reasons.length === 0,
    );
    const stations = data.stations.filter(
      (station) => station.depthCm !== null || data.layers.empty,
    );
    this.sync(
      'station',
      new Map(stations.map((station) => [station.id, station])),
      (station) => station.location,
      (station) =>
        `${tr.lang}|${station.name}|${stationDepth(tr, station, data.now)}|${station.id === data.selectedStationId}`,
      (station) => stationIcon(tr, station, station.id === data.selectedStationId, data.now),
      (id) => {
        // A marker goes in the same step as its station, and Leaflet takes no click for it then.
        const { stations: known } = this.data as MapData;
        this.events.onStation(known.find((entry) => entry.id === id) as Station);
      },
    );
    this.toggle(this.groups.destination, data.layers.destinations);
    this.toggle(this.groups.station, data.layers.stations);
    this.munich.setIcon(originIcon(tr.t('marker.munich'), 'pin'));
    this.origin.setLatLng([data.origin.lat, data.origin.lon]);
    this.origin.setIcon(originIcon(tr.t('marker.origin', { name: data.origin.name }), 'home'));
    this.label('.leaflet-control-zoom-in', tr.t('map.zoomIn'));
    this.label('.leaflet-control-zoom-out', tr.t('map.zoomOut'));
  }

  /**
   * While this is on, the map jumps. A slide ends up to a pixel beside its goal, and somebody can
   * stop it on its way. The end of an animated zoom brings its own centre back. In each case the
   * new view would still tell something about the one before.
   */
  setExact(on: boolean): void {
    this.jump = on ? JUMP : undefined;
    Object.assign(this.map.options, on ? STILL : this.motion);
  }

  focus({ lat, lon }: LatLon, zoom: number): void {
    this.map.setView([lat, lon], zoom, this.jump ?? { animate: !this.reducedMotion() });
  }

  home(view: MapViewState): void {
    this.map.setView([view.lat, view.lon], view.zoom, this.jump);
  }

  /** Shows all points beside or below the boxes that lie on the map. */
  fit(points: LatLon[], covered = { top: 0, right: 0 }): void {
    if (points.length === 0) return;
    // Without any free room Leaflet would zoom in as far as it can.
    const { x, y } = this.map.getSize();
    const top = Math.max(0, Math.min(covered.top, y - 90 - LEAST_ROOM));
    const right = Math.max(0, Math.min(covered.right, x - 100 - LEAST_ROOM));
    this.map.fitBounds(L.latLngBounds(points.map((point) => [point.lat, point.lon])), {
      paddingTopLeft: [50, 50 + top],
      paddingBottomRight: [50 + right, 40],
      maxZoom: 12,
      ...this.jump,
    });
  }

  measure(measurement: Measurement | null): void {
    this.line.clearLayers();
    if (!measurement) return;
    const { from, to, label } = measurement;
    const ends: L.LatLngTuple[] = [
      [from.lat, from.lon],
      [to.lat, to.lon],
    ];
    L.polyline(ends, { className: 'measure-halo', weight: 8, interactive: false }).addTo(this.line);
    L.polyline(ends, {
      className: 'measure-line',
      weight: 3,
      dashArray: '8 8',
      interactive: false,
    })
      .bindTooltip(document.createTextNode(label) as unknown as HTMLElement, {
        permanent: true,
        direction: 'center',
        className: 'measure-label',
      })
      .addTo(this.line);
  }

  /** A small window at a point of the map. "focus" moves the keyboard into it, and back later. */
  popup(
    at: LatLon,
    content: HTMLElement,
    closeLabel: string,
    focus: boolean,
    autoPan = !focus,
  ): PointPopup {
    const popup = new PointPopup({
      maxWidth: 240,
      autoPan,
      autoPanPadding: [12, 12],
      className: 'point-popup',
    })
      .setLatLng([at.lat, at.lon])
      .setContent(content)
      .openOn(this.map);
    const close = popup.getElement()?.querySelector('.leaflet-popup-close-button');
    close?.setAttribute('aria-label', closeLabel);
    if (!focus) return popup;
    content.focus({ preventScroll: true });
    // Leaflet listens to the keys only while the map itself has the focus.
    popup.getElement()?.addEventListener('keydown', ({ key }) => {
      if (key === 'Escape') this.closePopup();
    });
    return popup;
  }

  closePopup(): void {
    this.map.closePopup();
  }

  /** Moves the map until all of the window is free. "lid" lies on the map, above the windows. */
  reveal(popup: PointPopup, lid: HTMLElement): void {
    const container = this.map.getContainer();
    const [box, credits] = [
      popup.getElement(),
      container.querySelector('.leaflet-control-attribution'),
    ] as [Element, Element];
    const { x, y } = wayInto(
      box.getBoundingClientRect(),
      container.getBoundingClientRect(),
      lid.getBoundingClientRect(),
      credits.getBoundingClientRect(),
    );
    if (x !== 0 || y !== 0) this.map.stop().panBy([-x, -y], { animate: false });
  }

  /**
   * For the keyboard. Markers far out normally leave the page and come back at the end of the Tab
   * order. The map follows the focus, so the Tab key would go round for ever. Keeping them makes
   * each zoom slower, so this waits until a key brings the focus to the map.
   */
  keepMarkers(): void {
    for (const group of Object.values(this.groups)) {
      Object.assign(group.options, { removeOutsideVisibleBounds: false });
    }
  }

  /** Moves the map until nothing covers this marker. "lids" lie on the map beside its own buttons. */
  free(element: Element, lids: Element[]): void {
    if (!element.matches('.leaflet-marker-icon')) return;
    const container = this.map.getContainer();
    // The browser scrolls the box of the map to a marker outside. Leaflet undoes that only later.
    container.scrollTop = container.scrollLeft = 0;
    const controls = [...container.querySelectorAll('.leaflet-control')];
    const { left, right, top } = container.getBoundingClientRect();
    // On a phone the list covers the lower edge of the map. The credits stand above it.
    const { bottom } = this.map.attributionControl
      .getContainer()
      ?.getBoundingClientRect() as DOMRect;
    const way = wayOut(
      element.getBoundingClientRect(),
      { left, right, top, bottom },
      [...lids, ...controls].map((lid) => lid.getBoundingClientRect()),
    );
    if (way && (way.x !== 0 || way.y !== 0))
      this.map.stop().panBy([-way.x, -way.y], { animate: false });
  }

  /** Gives the focus to a marker, when the map shows it. */
  focusMarker(kind: Kind, id: string): void {
    this.entries[kind].get(id)?.marker.getElement()?.focus({ preventScroll: true });
  }

  /** Asks again for the pictures after a failure. Leaflet itself leaves the gaps. */
  reloadPictures(): void {
    if (!this.havePictures) this.redrawPictures();
  }

  private redrawPictures(): void {
    this.count = { failed: 0, loaded: 0, before: 0 };
    this.hasGaps = false;
    this.pictures.redraw();
  }

  resize(): void {
    this.map.invalidateSize({ animate: false });
  }

  private watchPictures(): void {
    const tell = (work: boolean): void => {
      if (work === this.havePictures) return;
      this.havePictures = work;
      this.events.onPictures(work);
    };
    this.pictures.on({
      loading: () => {
        // While none loads, the errors of several small moves count together.
        const { failed, loaded, before } = this.count;
        this.count = { failed: 0, loaded: 0, before: loaded > 0 ? 0 : before + failed };
      },
      tileerror: () => {
        this.count.failed += 1;
        this.hasGaps = true;
        if (this.count.before + this.count.failed >= SEVERAL) tell(false);
      },
      tileload: () => (this.count.loaded += 1),
      // All pictures in view have come or failed.
      load: () => {
        const { failed, loaded } = this.count;
        if (this.havePictures || loaded === 0 || failed >= SEVERAL) return;
        tell(true);
        // Leaflet leaves the gaps of the time before.
        if (this.hasGaps) this.redrawPictures();
      },
    });
  }

  private reducedMotion(): boolean {
    return window.matchMedia(REDUCED).matches;
  }

  private point(at: LatLon, zIndexOffset: number): L.Marker {
    return L.marker([at.lat, at.lon], {
      icon: originIcon('', 'pin'),
      interactive: false,
      keyboard: false,
      zIndexOffset,
    });
  }

  private label(selector: string, text: string): void {
    const button = this.map.getContainer().querySelector(selector);
    button?.setAttribute('title', text);
    button?.setAttribute('aria-label', text);
  }

  private toggle(layer: L.Layer, visible: boolean): void {
    if (visible === this.map.hasLayer(layer)) return;
    if (visible) this.map.addLayer(layer);
    else this.map.removeLayer(layer);
  }

  private cluster(kind: Kind): L.Layer & MarkerClusterGroup {
    const hasMatch = (cluster: MarkerCluster): boolean =>
      cluster.getAllChildMarkers().some((marker) => this.matches.has(marker));
    const label = (cluster: MarkerCluster): string => {
      // Only update() adds markers, so a cluster always has data.
      const { tr } = this.data as MapData;
      const text = tr.t(`marker.cluster.${kind}`, { count: cluster.getChildCount() });
      return hasMatch(cluster) ? tr.t('marker.matchGroup', { label: text }) : text;
    };
    const group = new MarkerClusterGroup({
      clusterPane: kind,
      maxClusterRadius: (kind === 'destination' ? 56 : 44) * markScale(),
      disableClusteringAtZoom: 11,
      spiderfyOnMaxZoom: false,
      showCoverageOnHover: false,
      animate: !this.reducedMotion(),
      clusterLabel: (cluster: MarkerCluster) => label(cluster),
      iconCreateFunction: (cluster: MarkerCluster) =>
        clusterIcon(kind, cluster.getChildCount(), label(cluster), hasMatch(cluster)),
    });
    // The plugin brings its own types, which do not name the Leaflet base class.
    return group as unknown as L.Layer & MarkerClusterGroup;
  }

  /** Adds, changes and removes only what is different, so that the map stays calm. */
  private sync<T>(
    kind: Kind,
    items: Map<string, T>,
    position: (item: T) => LatLon,
    look: (item: T) => string,
    draw: (item: T) => L.DivIcon,
    click: (id: string) => void,
    isMatch: (item: T) => boolean = () => false,
  ): void {
    const mark = (marker: L.Marker, item: T): void => {
      if (isMatch(item)) this.matches.add(marker);
      else this.matches.delete(marker);
    };
    const known = this.entries[kind];
    const group = this.groups[kind];
    const removed: L.Marker[] = [];
    const added: L.Marker[] = [];
    let changed = false;
    for (const [id, entry] of known) {
      if (items.has(id)) continue;
      removed.push(entry.marker);
      known.delete(id);
    }
    for (const [id, item] of items) {
      const text = look(item);
      const entry = known.get(id);
      if (entry) {
        if (entry.look === text) continue;
        entry.look = text;
        entry.marker.setIcon(draw(item));
        mark(entry.marker, item);
        changed = true;
        continue;
      }
      const point = position(item);
      const marker = L.marker([point.lat, point.lon], {
        icon: draw(item),
        riseOnHover: true,
        pane: kind,
      });
      marker.on('click', () => click(id));
      marker.on('keydown', (event) => {
        const { originalEvent } = event as unknown as { originalEvent: KeyboardEvent };
        if (originalEvent.key !== 'Enter' && originalEvent.key !== ' ') return;
        originalEvent.preventDefault();
        click(id);
      });
      mark(marker, item);
      known.set(id, { marker, look: text });
      added.push(marker);
    }
    if (removed.length > 0) group.removeLayers(removed);
    if (added.length > 0) group.addLayers(added);
    if (changed) group.refreshClusters();
  }
}
