export type PlaceIcon =
  | 'school'
  | 'home'
  | 'cart'
  | 'gas'
  | 'briefcase'
  | 'barbell'
  | 'karate'
  | 'food'
  | 'coffee'
  | 'doctor'
  | 'friends'
  | 'family'
  | 'park'
  | 'church'
  | 'parking'
  | 'pin';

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
  /** Old check-in fields from before round 13 (texts are now chosen on the trip screen). Unused. */
  message?: string;
  onlyIfNearId?: string | null;
  /** What you picked on the trip summary last time, so next time is one tap. */
  prefs?: TripPrefs;
}

/** 'none' = Map only: follow the drive in Commute. ('apple' may still be in old saved choices; it's read as Waze.) */
export type NavChoice = 'waze' | 'none';

export interface TripPrefs {
  /** Text Mom & Dad when you tap Start (Messages opens; you tap Send). */
  text: boolean;
  music: boolean;
  nav: NavChoice;
}

export interface Contact {
  id: string;
  name: string;
  phone: string;
}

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
  /** Playlist on this iPhone that Commute plays. */
  playlistName: string;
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

