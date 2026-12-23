import * as SMS from 'expo-sms';
import { Linking } from 'react-native';
import { searchPlaces } from '../modules/commute-route';
import { coordsOf, geocode } from './geo';
import type { Contact, LatLng, Place, Settings } from './types';

/**
 * Returns the place's coordinates, looking them up (and saving the result) if needed.
 * Street addresses go through the address lookup; names like "Pace University,
 * Pleasantville" often fail there, so those fall back to Apple Maps place search.
 */
export async function ensureCoords(
  place: Place,
  update: (fn: (s: Settings) => Settings) => void,
  near?: LatLng | null,
): Promise<LatLng | null> {
  const known = coordsOf(place);
  if (known) return known;
  let found = await geocode(place.address);
  if (!found && near) {
    const hits = await searchPlaces(place.address || place.name, near);
    const first = hits?.[0];
    if (first) found = { latitude: first.latitude, longitude: first.longitude };
  }
  if (found) {
    update((s) => ({
      ...s,
      places: s.places.map((p) => (p.id === place.id ? { ...p, ...found } : p)),
    }));
  }
  return found;
}

export type TextResult = 'sent' | 'cancelled' | 'unavailable' | 'no-contacts';

/**
 * Opens iPhone's own Messages sheet with your default people and the message filled in.
 * You can change anything there (+ adds someone from Contacts) and nothing sends until you tap Send.
 */
export async function sendCheckIn(contacts: Contact[], message: string): Promise<TextResult> {
  const phones = contacts.map((c) => c.phone.trim()).filter(Boolean);
  if (!(await SMS.isAvailableAsync())) return 'unavailable';
  const { result } = await SMS.sendSMSAsync(phones, message);
  return result === 'cancelled' ? 'cancelled' : 'sent';
}

// ---- The message Commute guesses for the Messages sheet (you can change it there) ----
// School and Home read naturally ("I am at school", "I am home"); other places use their name.
// Places named like their kind read naturally too: "the gym", "work", "the store".
const NATURAL: Record<string, string> = { school: 'school', gym: 'the gym', work: 'work', store: 'the store', grocery: 'the grocery store' };
const spoken = (p: Place) => (p.id === 'school' ? 'school' : NATURAL[p.name.trim().toLowerCase()] ?? p.name.trim());

export function arrivedText(p: Place) {
  return p.id === 'home' ? 'I am home' : `I am at ${spoken(p)}`;
}

export function leavingText(p: Place) {
  return p.id === 'home' ? "I'm leaving home" : `I'm leaving ${spoken(p)}`;
}

export function onMyWayText(p: Place) {
  return p.id === 'home' ? "I'm on my way home" : `I'm on my way to ${spoken(p)}`;
}

export async function openUrl(url: string): Promise<boolean> {
  try {
    await Linking.openURL(url.trim());
    return true;
  } catch {
    return false;
  }
}

/** A clock time like "1:10 PM", rounded to the nearest minute (same as the Lock Screen card). */
export function clockAt(ms: number) {
  const t = Math.round(ms / 60000) * 60000;
  return new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

export function arrivalTime(seconds: number) {
  // Rounded to the nearest minute, the same way the Lock Screen card does it.
  const t = Math.round((Date.now() + seconds * 1000) / 60000) * 60000;
  return new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

/** Light / Moderate / Heavy from how much longer the drive is than with no traffic. */
export function trafficLevel(seconds: number, typicalSeconds?: number) {
  if (!typicalSeconds) return null;
  const delayMin = Math.max(0, Math.round((seconds - typicalSeconds) / 60));
  const ratio = seconds / typicalSeconds;
  if (ratio < 1.1 || delayMin < 3) return { label: 'Light', color: '#5FD47E', delayMin };
  if (ratio < 1.3) return { label: 'Moderate', color: '#FFE08A', delayMin };
  return { label: 'Heavy', color: '#FF8A80', delayMin };
}

/** Opens Waze with directions to the place. */
export function wazeUrl(place: Place): string {
  const c = coordsOf(place);
  return c
    ? `https://waze.com/ul?ll=${c.latitude},${c.longitude}&navigate=yes`
    : `https://waze.com/ul?q=${encodeURIComponent(place.address || place.name)}&navigate=yes`;
}
