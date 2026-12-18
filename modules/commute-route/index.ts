import { requireOptionalNativeModule } from 'expo';

export type DriveRoute = {
  seconds: number;
  meters: number;
  coordinates: { latitude: number; longitude: number }[];
};

export type FoundPlace = { name: string; address: string; latitude: number; longitude: number };

export type Weather = {
  temperatureF: number;
  condition: string;
  hazard?: { kind: 'rain' | 'snow' | 'ice'; time: number; chance: number };
  alert?: string;
  attributionLogo?: string;
  attributionUrl?: string;
};

type NativeModule = {
  getDriveRoute?(fromLat: number, fromLng: number, toLat: number, toLng: number): Promise<DriveRoute>;
  searchPlaces?(query: string, lat: number, lng: number): Promise<FoundPlace[]>;
  getWeather?(lat: number, lng: number): Promise<Weather>;
};

// Missing in Expo Go (it only exists in your own TestFlight build), so the app
// still runs there: drive times show "—", search falls back to addresses, no weather.
const Native = requireOptionalNativeModule<NativeModule>('CommuteRoute');

export const isRouteAvailable = typeof Native?.getDriveRoute === 'function';
export const isSearchAvailable = typeof Native?.searchPlaces === 'function';
export const isWeatherAvailable = typeof Native?.getWeather === 'function';

type LatLng = { latitude: number; longitude: number };

export async function getDriveRoute(from: LatLng, to: LatLng): Promise<DriveRoute | null> {
  if (!Native?.getDriveRoute) return null;
  try {
    return await Native.getDriveRoute(from.latitude, from.longitude, to.latitude, to.longitude);
  } catch {
    return null;
  }
}

export async function searchPlaces(query: string, near: LatLng): Promise<FoundPlace[] | null> {
  if (!Native?.searchPlaces) return null;
  try {
    return await Native.searchPlaces(query, near.latitude, near.longitude);
  } catch {
    return [];
  }
}

export async function getWeather(at: LatLng): Promise<Weather | null> {
  if (!Native?.getWeather) return null;
  try {
    return await Native.getWeather(at.latitude, at.longitude);
  } catch {
    return null;
  }
}
