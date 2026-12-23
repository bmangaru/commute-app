import type { PlaceIcon } from './types';

export const C = {
  bg: '#0E1116',
  card: '#1A1F27',
  line: '#262C36',
  text: '#F2F4F7',
  sub: '#9AA4B2',
  faint: '#C7CED8',
  blue: '#5AA9FF',
  blueDeep: '#16324F',
  blueChip: '#1F4570',
  blueSoft: '#BFDDFF',
  orange: '#FFB86B',
  orangeDeep: '#3A2A17',
  green: '#34C759',
  greenDeep: '#1E3A2A',
  purple: '#C59BFF',
  purpleDeep: '#2C2140',
  red: '#FF6B61',
};

/** Every place icon: `set` says which icon font has it ('mci' = Material Community Icons). */
export const ICONS: Record<PlaceIcon, { name: string; set?: 'mci'; color: string; deep: string; label: string }> = {
  school: { name: 'school-outline', color: C.blue, deep: C.blueDeep, label: 'School' },
  home: { name: 'home-outline', color: C.orange, deep: C.orangeDeep, label: 'Home' },
  cart: { name: 'cart-outline', color: '#5FD47E', deep: C.greenDeep, label: 'Store' },
  gas: { name: 'gas-station-outline', set: 'mci', color: '#4FD1C5', deep: '#173A38', label: 'Gas' },
  briefcase: { name: 'briefcase-outline', color: C.purple, deep: C.purpleDeep, label: 'Work' },
  barbell: { name: 'barbell-outline', color: C.purple, deep: C.purpleDeep, label: 'Gym' },
  karate: { name: 'karate', set: 'mci', color: '#FF7A59', deep: '#3D2219', label: 'Martial arts' },
  food: { name: 'restaurant-outline', color: '#FF9F45', deep: '#3A2814', label: 'Food' },
  coffee: { name: 'cafe-outline', color: '#C8A27A', deep: '#33281E', label: 'Coffee' },
  doctor: { name: 'stethoscope', set: 'mci', color: '#FF6B81', deep: '#3D1C23', label: 'Doctor' },
  friends: { name: 'people-outline', color: '#7FD3FF', deep: '#16303D', label: 'Friends' },
  family: { name: 'heart-outline', color: '#FF8FB1', deep: '#3D1F2A', label: 'Family' },
  park: { name: 'leaf-outline', color: C.green, deep: C.greenDeep, label: 'Park' },
  church: { name: 'church', set: 'mci', color: '#B9A6FF', deep: '#272140', label: 'Church' },
  parking: { name: 'car-outline', color: C.blue, deep: C.blueDeep, label: 'Parking' },
  pin: { name: 'location-outline', color: C.faint, deep: C.line, label: 'Other' },
};
