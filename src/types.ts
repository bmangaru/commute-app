export type PlaceIcon = 'school' | 'home' | 'cart' | 'briefcase' | 'barbell' | 'pin';

export interface LatLng {
  latitude: number;
  longitude: number;
}

export interface Place {
  id: string;
  name: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  icon: PlaceIcon;
  /** Text sent to your contacts when you start a trip here. Empty = no text. */
  message: string;
  /** Only send the text if you're starting near this place (e.g. "I am going to school" only from Home). null = always. */
  onlyIfNearId: string | null;
  /** What you picked on the trip summary last time, so next time is one tap. */
  prefs?: TripPrefs;
}

/** 'none' = just watch the map in Commute. */
export type NavChoice = 'waze' | 'apple' | 'none';

export interface TripPrefs {
  text: boolean;
  music: boolean;
  nav: NavChoice;
}

export interface Contact {
  id: string;
  name: string;
  phone: string;
}

export type NavApp = 'waze' | 'apple';

/** Where road alerts come from. '511ny' gets added once the API key is approved. */
export type AlertsSource = 'off' | 'sample';

export interface Settings {
  places: Place[];
  /** Places you searched for and drove to (newest first, max 5). */
  recents: Place[];
  alertsSource: AlertsSource;
  contacts: Contact[];
  radiusMiles: number;
  /** Choices for searched places and saved places you haven't driven to yet. */
  tripDefaults: TripPrefs;
  musicUrl: string;
  /** 'library' = play a playlist from this iPhone inside Commute; 'link' = open musicUrl. */
  musicSource: MusicSource;
  playlistName: string;
  groupUrl: string;
  navApp: NavApp;
  /** Fuel tab */
  vehicles: Vehicle[];
  fillUps: FillUp[];
  activeVehicleId: string | null;
  /** Miles driven with Commute since each vehicle's last fill-up (vehicle id -> miles). */
  milesSinceFill: Record<string, number>;
  /** News tab: which kind of stories to show. */
  newsFilter: NewsFilter;
}

export type NewsFilter = 'roads' | 'weather';

export interface Vehicle {
  id: string;
  name: string;
  /** false = the gas gauge is broken, so Commute estimates how much is left. */
  gaugeWorks: boolean;
  tankGallons: number | null;
}

export interface FillUp {
  id: string;
  vehicleId: string;
  date: number;
  /** Trip B: miles since the last fill-up. Always a full tank. */
  miles: number;
  gallons: number;
}

export type MusicSource = 'library' | 'link';
