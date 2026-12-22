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

export const ICONS: Record<PlaceIcon, { name: string; color: string; deep: string; label: string }> = {
  school: { name: 'school-outline', color: C.blue, deep: C.blueDeep, label: 'School' },
  home: { name: 'home-outline', color: C.orange, deep: C.orangeDeep, label: 'Home' },
  cart: { name: 'cart-outline', color: '#5FD47E', deep: C.greenDeep, label: 'Store' },
  // Ionicons has no gas pump, so this one comes from Material Community Icons (see PlaceGlyph).
  gas: { name: 'gas-station-outline', color: '#4FD1C5', deep: '#173A38', label: 'Gas' },
  briefcase: { name: 'briefcase-outline', color: C.purple, deep: C.purpleDeep, label: 'Work' },
  barbell: { name: 'barbell-outline', color: C.purple, deep: C.purpleDeep, label: 'Gym' },
  pin: { name: 'location-outline', color: C.faint, deep: C.line, label: 'Other' },
};
