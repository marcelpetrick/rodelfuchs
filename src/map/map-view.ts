// SPDX-License-Identifier: GPL-3.0-or-later
import * as L from 'leaflet';
import { MarkerClusterGroup, type MarkerCluster } from 'leaflet.markercluster';
import type { LatLon, Station, Trip } from '../contract/types';
import { MUNICH } from '../domain';
import type { Translator } from '../i18n';
import type { Layers, MapViewState } from '../ui/settings';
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
  onMove(view: MapViewState): void;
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

/** The Leaflet map with its two marker layers and the distance line. */
export class MapView {
  readonly map: L.Map;
  private data: MapData | null = null;
  private readonly groups: Record<Kind, L.Layer & MarkerClusterGroup>;
  private readonly entries: Record<Kind, Map<string, Entry>> = {
    destination: new Map(),
    station: new Map(),
  };
  private readonly munich: L.Marker;
  private readonly origin: L.Marker;
  private readonly line = L.layerGroup();
  private readonly zoomControl = L.control.zoom({ position: 'topright' });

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
    this.map.attributionControl.setPrefix(
      '<a href="https://leafletjs.com/" target="_blank" rel="noopener">Leaflet</a>',
    );
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution:
        '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> · ' +
        '<a href="https://open-meteo.com/" target="_blank" rel="noopener">Weather data by Open-Meteo.com</a>',
    }).addTo(this.map);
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
        const station = this.data?.stations.find((entry) => entry.id === id);
        if (station) this.events.onStation(station);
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

  focus(point: LatLon, minZoom = 11): void {
    this.map.setView([point.lat, point.lon], Math.max(this.map.getZoom(), minZoom), {
      animate: !this.reducedMotion(),
    });
  }

  home(view: MapViewState): void {
    this.map.setView([view.lat, view.lon], view.zoom);
  }

  /** Shows all points beside or below the boxes that lie on the map. */
  fit(points: LatLon[], covered = { top: 0, right: 0 }): void {
    if (points.length === 0) return;
    this.map.fitBounds(L.latLngBounds(points.map((point) => [point.lat, point.lon])), {
      paddingTopLeft: [50, 50 + covered.top],
      paddingBottomRight: [50 + covered.right, 40],
      maxZoom: 12,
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

  resize(): void {
    this.map.invalidateSize({ animate: false });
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
    const label = (count: number): string =>
      this.data?.tr.t(`marker.cluster.${kind}`, { count }) ?? String(count);
    const group = new MarkerClusterGroup({
      clusterPane: kind,
      maxClusterRadius: kind === 'destination' ? 56 : 44,
      disableClusteringAtZoom: 11,
      spiderfyOnMaxZoom: false,
      showCoverageOnHover: false,
      animate: !this.reducedMotion(),
      clusterLabel: (cluster: MarkerCluster) => label(cluster.getChildCount()),
      iconCreateFunction: (cluster: MarkerCluster) => {
        const count = cluster.getChildCount();
        return clusterIcon(kind, count, label(count));
      },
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
  ): void {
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
      known.set(id, { marker, look: text });
      added.push(marker);
    }
    if (removed.length > 0) group.removeLayers(removed);
    if (added.length > 0) group.addLayers(added);
    if (changed) group.refreshClusters();
  }
}
