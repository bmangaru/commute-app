import { requireOptionalNativeModule } from 'expo';

export type DriveRoute = {
  seconds: number;
  /** Same trip with almost no traffic (3 AM). seconds - typicalSeconds = traffic delay. */
  typicalSeconds?: number;
  meters: number;
  coordinates: { latitude: number; longitude: number }[];
};

export type FoundPlace = { name: string; address: string; latitude: number; longitude: number };

export type Precip = 'none' | 'rain' | 'snow' | 'sleet' | 'hail' | 'mixed';

export type HourWeather = {
  time: number;
  tempF: number;
  condition: string;
  precip: Precip;
  chance: number;
  isDaylight: boolean;
  /** Wind (round 23). Older builds don't send these. */
  windMph?: number;
  gustMph?: number;
  /** Where the wind comes from, in degrees: 0 = from the north, 90 = from the east. */
  windDeg?: number;
  windDir?: string;
};

export type DayWeather = {
  date: number;
  highF: number;
  lowF: number;
  condition: string;
  precip: Precip;
  chance: number;
  windMph?: number;
  windDir?: string;
};

export type Weather = {
  temperatureF: number;
  feelsLikeF: number;
  windMph: number;
  condition: string;
  isDaylight: boolean;
  hourly: HourWeather[];
  daily: DayWeather[];
  alerts: string[];
  attributionLogo?: string;
  attributionUrl?: string;
};

export type MusicState = {
  isPlaying: boolean;
  position: number;
  title?: string;
  artist?: string;
  duration?: number;
  /** 1-based place in the no-repeat shuffle, and how many songs are in it. */
  index?: number;
  total?: number;
  artwork?: string;
  playlist?: string;
};

type NativeModule = {
  musicAuthorize?(): Promise<'authorized' | 'denied' | 'restricted' | 'notDetermined'>;
  musicPlaylists?(): string[];
  musicPlay?(playlist: string, restart: boolean): Promise<MusicState>;
  musicControl?(action: 'pause' | 'resume' | 'next' | 'previous'): Promise<MusicState>;
  musicState?(includeArtwork: boolean): Promise<MusicState>;
  addListener?(event: string, listener: (e: any) => void): { remove(): void };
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
    const w = await Native.getWeather(at.latitude, at.longitude);
    return { ...w, hourly: w.hourly ?? [], daily: w.daily ?? [], alerts: w.alerts ?? [] };
  } catch {
    return null;
  }
}

// ---------------- Music (songs stored on the phone) ----------------

export const isMusicAvailable = typeof Native?.musicPlay === 'function';

export async function musicAuthorize() {
  if (!Native?.musicAuthorize) return 'denied' as const;
  try {
    return await Native.musicAuthorize();
  } catch {
    return 'denied' as const;
  }
}

export function musicPlaylists(): string[] {
  try {
    return Native?.musicPlaylists?.() ?? [];
  } catch {
    return [];
  }
}

/** Starts the playlist where you left off. Returns an error message instead of throwing. */
export async function musicPlay(playlist: string, restart = false): Promise<{ state?: MusicState; error?: string }> {
  if (!Native?.musicPlay) return { error: 'Music needs the latest TestFlight build.' };
  try {
    return { state: await Native.musicPlay(playlist, restart) };
  } catch (e: any) {
    return { error: e?.message ?? "Couldn't start the music." };
  }
}

export async function musicControl(action: 'pause' | 'resume' | 'next' | 'previous') {
  try {
    return (await Native?.musicControl?.(action)) ?? null;
  } catch {
    return null;
  }
}

export async function musicState(includeArtwork = false) {
  try {
    return (await Native?.musicState?.(includeArtwork)) ?? null;
  } catch {
    return null;
  }
}

export function onMusicChange(listener: (s: MusicState) => void) {
  const sub = Native?.addListener?.('onMusicChange', listener);
  return () => sub?.remove();
}
