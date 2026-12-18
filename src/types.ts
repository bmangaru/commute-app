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
  groupUrl: string;
  navApp: NavApp;
}
