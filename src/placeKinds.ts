import type { FoundPlace } from '../modules/commute-route';
import type { PlaceIcon } from './types';

/** Icon and color for an Apple Maps place type, like the round icons in Apple Maps. */
export type Kind = { icon: string; color: string; placeIcon: PlaceIcon };

const STORE: Kind = { icon: 'bag-handle', color: '#F5B82E', placeIcon: 'cart' };
const PIN: Kind = { icon: 'location', color: '#E8506B', placeIcon: 'pin' };

const KINDS: Record<string, Kind> = {
  Store: STORE,
  FoodMarket: { icon: 'cart', color: '#F5B82E', placeIcon: 'cart' },
  Pharmacy: { icon: 'medkit', color: '#E8506B', placeIcon: 'doctor' },
  FitnessCenter: { icon: 'barbell', color: '#C59BFF', placeIcon: 'barbell' },
  School: { icon: 'school', color: '#8E7CFF', placeIcon: 'school' },
  University: { icon: 'school', color: '#8E7CFF', placeIcon: 'school' },
  GasStation: { icon: 'car', color: '#4FD1C5', placeIcon: 'gas' },
  EVCharger: { icon: 'flash', color: '#34C759', placeIcon: 'pin' },
  Restaurant: { icon: 'restaurant', color: '#FF9F45', placeIcon: 'food' },
  Cafe: { icon: 'cafe', color: '#C8A27A', placeIcon: 'coffee' },
  Bakery: { icon: 'cafe', color: '#C8A27A', placeIcon: 'coffee' },
  Park: { icon: 'leaf', color: '#34C759', placeIcon: 'park' },
  Hospital: { icon: 'medical', color: '#E8506B', placeIcon: 'doctor' },
  Bank: { icon: 'cash', color: '#8E9AAF', placeIcon: 'pin' },
  ATM: { icon: 'cash', color: '#8E9AAF', placeIcon: 'pin' },
  Parking: { icon: 'car', color: '#5AA9FF', placeIcon: 'parking' },
  MovieTheater: { icon: 'film', color: '#FF5FA2', placeIcon: 'pin' },
  Library: { icon: 'library', color: '#8E7CFF', placeIcon: 'pin' },
  PostOffice: { icon: 'mail', color: '#8E9AAF', placeIcon: 'pin' },
};

export function kindOf(f: Pick<FoundPlace, 'category'>): Kind {
  if (!f.category) return PIN;
  return KINDS[f.category.replace('MKPOICategory', '')] ?? STORE;
}

/** "1941 South Rd, Poughkeepsie, NY 12601, United States" → without the country. */
export function shortAddress(a: string) {
  return a.replace(/,\s*United States$/, '');
}
