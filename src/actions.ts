import * as SMS from 'expo-sms';
import { Linking } from 'react-native';
import { coordsOf, geocode } from './geo';
import type { Contact, LatLng, NavApp, Place, Settings } from './types';

/** Returns the place's coordinates, looking the address up (and saving the result) if needed. */
export async function ensureCoords(
  place: Place,
  update: (fn: (s: Settings) => Settings) => void,
): Promise<LatLng | null> {
  const known = coordsOf(place);
  if (known) return known;
  const found = await geocode(place.address);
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
 * Opens the Messages sheet already filled in. iOS never lets an app send a text
 * silently, so you tap Send (this is the one difference from the Shortcut).
 */
export async function sendCheckIn(contacts: Contact[], message: string): Promise<TextResult> {
  const phones = contacts.map((c) => c.phone.trim()).filter(Boolean);
  if (!phones.length) return 'no-contacts';
  if (!(await SMS.isAvailableAsync())) return 'unavailable';
  const { result } = await SMS.sendSMSAsync(phones, message);
  return result === 'cancelled' ? 'cancelled' : 'sent';
}

export async function openUrl(url: string): Promise<boolean> {
  try {
    await Linking.openURL(url.trim());
    return true;
  } catch {
    return false;
  }
}

export function navAppName(app: NavApp) {
  return app === 'waze' ? 'Waze' : 'Apple Maps';
}

export function navigationUrl(place: Place, app: NavApp): string {
  const c = coordsOf(place);
  const q = encodeURIComponent(place.address || place.name);
  if (app === 'waze') {
    return c
      ? `https://waze.com/ul?ll=${c.latitude},${c.longitude}&navigate=yes`
      : `https://waze.com/ul?q=${q}&navigate=yes`;
  }
  const dest = c ? `${c.latitude},${c.longitude}` : q;
  return `http://maps.apple.com/?daddr=${dest}&dirflg=d`;
}
