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
}

export interface Contact {
  id: string;
  name: string;
  phone: string;
}

export type NavApp = 'waze' | 'apple';

export interface Settings {
  places: Place[];
  contacts: Contact[];
  radiusMiles: number;
  musicOn: boolean;
  textOn: boolean;
  musicUrl: string;
  groupUrl: string;
  navApp: NavApp;
}
