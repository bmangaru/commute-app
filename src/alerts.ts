import { milesBetween } from './geo';
import type { AlertsSource, LatLng } from './types';

export type AlertKind = 'crash' | 'roadwork' | 'closure' | 'hazard';

export interface RoadAlert {
  id: string;
  kind: AlertKind;
  title: string;
  road: string;
  latitude: number;
  longitude: number;
  source: string;
  updatedAt: number;
  /** True for made-up alerts used to test the screens. */
  sample?: boolean;
}

export interface AlertsResult {
  connected: boolean;
  alerts: RoadAlert[];
}

/**
 * One place to plug in alert sources. When 511NY approves the key, add a
 * '511ny' case here that calls its GetEvents API and maps each event to a
 * RoadAlert; the screens won't need to change.
 */
export async function getNearbyAlerts(source: AlertsSource, here: LatLng | null): Promise<AlertsResult> {
  if (source === 'sample' && here) {
    return { connected: true, alerts: sampleAlerts(here) };
  }
  return { connected: false, alerts: [] };
}

function sampleAlerts(here: LatLng): RoadAlert[] {
  const now = Date.now();
  const at = (dLat: number, dLng: number) => ({ latitude: here.latitude + dLat, longitude: here.longitude + dLng });
  return [
    { id: 's1', kind: 'crash', title: 'Crash · right lane closed', road: 'Sample road', ...at(0.018, 0.012), source: 'Sample', updatedAt: now - 12 * 60_000, sample: true },
    { id: 's2', kind: 'roadwork', title: 'Roadwork · shoulder closed', road: 'Sample road', ...at(-0.03, 0.035), source: 'Sample', updatedAt: now - 40 * 60_000, sample: true },
  ];
}

/** Alerts within `miles` of any point on the route line. */
export function alertsOnRoute(alerts: RoadAlert[], route: LatLng[], miles = 0.5): RoadAlert[] {
  if (!route.length) return [];
  return alerts.filter((a) => route.some((p) => milesBetween(a, p) <= miles));
}

export function sortByDistance(alerts: RoadAlert[], here: LatLng | null) {
  if (!here) return alerts;
  return [...alerts].sort((a, b) => milesBetween(here, a) - milesBetween(here, b));
}

export const ALERT_STYLE: Record<AlertKind, { color: string; deep: string; icon: string }> = {
  crash: { color: '#FFB86B', deep: '#3A2A17', icon: 'warning' },
  roadwork: { color: '#FFD60A', deep: '#3A3412', icon: 'construct' },
  closure: { color: '#FF6B61', deep: '#3A1D1D', icon: 'remove-circle' },
  hazard: { color: '#C59BFF', deep: '#2C2140', icon: 'alert-circle' },
};

export function minutesAgo(t: number) {
  const m = Math.max(1, Math.round((Date.now() - t) / 60_000));
  return m < 60 ? `${m} min ago` : `${Math.round(m / 60)} hr ago`;
}
