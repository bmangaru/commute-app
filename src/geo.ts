import * as Location from 'expo-location';
import type { LatLng, Place } from './types';

export function milesBetween(a: LatLng, b: LatLng): number {
  const R = 3958.8;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLon = rad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function coordsOf(p: Place): LatLng | null {
  return p.latitude != null && p.longitude != null ? { latitude: p.latitude, longitude: p.longitude } : null;
}

/** Where the phone is now, or null if location is off or denied. */
export async function getHere(): Promise<LatLng | null> {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') return null;
    const last = await Location.getLastKnownPositionAsync({ maxAge: 60_000 });
    const pos = last ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
    return { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
  } catch {
    return null;
  }
}

export async function geocode(address: string): Promise<LatLng | null> {
  if (!address.trim()) return null;
  try {
    const results = await Location.geocodeAsync(address);
    const first = results[0];
    return first ? { latitude: first.latitude, longitude: first.longitude } : null;
  } catch {
    return null;
  }
}

/** The saved place you're closest to, if it's within the radius. */
export function nearPlace(here: LatLng | null, places: Place[], radiusMiles: number): Place | null {
  if (!here) return null;
  let best: Place | null = null;
  let bestDist = Infinity;
  for (const p of places) {
    const c = coordsOf(p);
    if (!c) continue;
    const d = milesBetween(here, c);
    if (d <= radiusMiles && d < bestDist) {
      best = p;
      bestDist = d;
    }
  }
  return best;
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null) return '—';
  const mins = Math.max(1, Math.round(seconds / 60));
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h} hr ${m} min` : `${h} hr`;
}
