import { requireOptionalNativeModule } from 'expo';

export type DriveRoute = {
  seconds: number;
  /** Same trip with almost no traffic (3 AM). seconds - typicalSeconds = traffic delay. */
  typicalSeconds?: number;
  meters: number;
  coordinates: { latitude: number; longitude: number }[];
};

export type FoundPlace = {
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  /** Round 24: lets Apple's place card open this exact place. */
  key?: string;
  /** Apple's place type, e.g. "MKPOICategoryStore", "MKPOICategoryFitnessCenter". */
  category?: string;
  phone?: string;
  url?: string;
};

/** One Apple Maps suggestion as you type. "query" rows are "Lowe's · Search Nearby". */
export type Suggestion = { index: number; title: string; subtitle: string; kind: 'place' | 'query' };

/** An official weather warning (National Weather Service in the US). */
export type WeatherAlert = { summary: string; source?: string; region?: string; severity?: string; url?: string };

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

/** One hour for the day pages (round 27). */
export type ChartHour = {
  time: number;
  tempF: number;
  feelsF: number;
  condition: string;
  precip: Precip;
  chance: number;
  isDaylight: boolean;
  windMph: number;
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
  /** Round 27: every hour for ~10 days (empty in older builds). */
  allHours: ChartHour[];
  alerts: WeatherAlert[];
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
  searchSuggest?(fragment: string, lat: number, lng: number): Promise<{ query: string; items: Suggestion[] }>;
  searchResolve?(title: string, subtitle: string, lat: number, lng: number): Promise<FoundPlace[]>;
  showPlaceCard?(key: string | null, name: string, lat: number, lng: number): Promise<string>;
  icloudIsOn?(): boolean;
  icloudSave?(text: string): Promise<number>;
  icloudLoad?(): Promise<{ text: string; savedAt: number } | null>;
};

// Missing in Expo Go (it only exists in your own TestFlight build), so the app
// still runs there: drive times show "—", search falls back to addresses, no weather.
const Native = requireOptionalNativeModule<NativeModule>('CommuteRoute');

export const isRouteAvailable = typeof Native?.getDriveRoute === 'function';
export const isSearchAvailable = typeof Native?.searchPlaces === 'function';
export const isWeatherAvailable = typeof Native?.getWeather === 'function';
export const isSuggestAvailable = typeof Native?.searchSuggest === 'function';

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

/** Apple Maps suggestions for what you've typed so far. null = not in this build. */
export async function searchSuggest(fragment: string, near: LatLng): Promise<{ query: string; items: Suggestion[] } | null> {
  if (!Native?.searchSuggest) return null;
  try {
    return await Native.searchSuggest(fragment, near.latitude, near.longitude);
  } catch {
    return { query: fragment, items: [] };
  }
}

/** The places behind a suggestion: one place, or every nearby location for "Search Nearby". */
export async function searchResolve(s: { title: string; subtitle: string }, near: LatLng): Promise<FoundPlace[]> {
  try {
    if (Native?.searchResolve) return await Native.searchResolve(s.title, s.subtitle, near.latitude, near.longitude);
    return (await searchPlaces(s.title, near)) ?? [];
  } catch {
    return [];
  }
}

/** Apple's place card with Start trip / Save as place. 'unavailable' before iOS 18 or in older builds. */
export async function showPlaceCard(p: { key?: string; name: string; latitude: number; longitude: number }): Promise<'trip' | 'save' | 'close' | 'unavailable'> {
  if (!Native?.showPlaceCard) return 'unavailable';
  try {
    return (await Native.showPlaceCard(p.key ?? null, p.name, p.latitude, p.longitude)) as any;
  } catch {
    return 'unavailable';
  }
}

export async function getWeather(at: LatLng): Promise<Weather | null> {
  if (!Native?.getWeather) return null;
  try {
    const w = await Native.getWeather(at.latitude, at.longitude);
    // Builds before round 24 sent warnings as plain text.
    const alerts = (w.alerts ?? []).map((a: WeatherAlert | string) => (typeof a === 'string' ? { summary: a } : a));
    return { ...w, hourly: w.hourly ?? [], daily: w.daily ?? [], allHours: w.allHours ?? [], alerts };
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

// ---- iCloud backup (round 28) ----

/** Is iCloud signed in and on for Commute? false in older builds. */
export function icloudIsOn(): boolean {
  try {
    return !!Native?.icloudIsOn?.();
  } catch {
    return false;
  }
}

/** Saves the backup file to iCloud Drive › Commute. Returns when it was saved (ms). Throws if iCloud is off. */
export async function icloudSave(text: string): Promise<number> {
  if (!Native?.icloudSave) throw new Error('Needs the latest build');
  return Native.icloudSave(text);
}

/** Reads the backup file from iCloud Drive (waits up to 15 s on a new phone). null = no backup. */
export async function icloudLoad(): Promise<{ text: string; savedAt: number } | null> {
  try {
    return (await Native?.icloudLoad?.()) ?? null;
  } catch {
    return null;
  }
}
