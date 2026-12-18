import type { FillUp, Settings, Vehicle } from './types';

export function fillUpsFor(s: Settings, vehicleId: string): FillUp[] {
  return s.fillUps.filter((f) => f.vehicleId === vehicleId).sort((a, b) => b.date - a.date);
}

export const mpgOf = (f: FillUp) => (f.gallons > 0 ? f.miles / f.gallons : 0);

export function fuelStats(s: Settings, vehicleId: string) {
  const list = fillUpsFor(s, vehicleId);
  const miles = list.reduce((t, f) => t + f.miles, 0);
  const gallons = list.reduce((t, f) => t + f.gallons, 0);
  return {
    list,
    avg: gallons > 0 ? miles / gallons : null,
    last: list[0] ? mpgOf(list[0]) : null,
    best: list.length ? Math.max(...list.map(mpgOf)) : null,
  };
}

/**
 * For a car with a broken gas gauge: tank size minus the gas used on trips taken
 * with Commute since the last fill-up (at your average MPG). Every fill-up resets it.
 */
export function estimateGauge(s: Settings, v: Vehicle) {
  const { avg } = fuelStats(s, v.id);
  const milesSince = s.milesSinceFill[v.id] ?? 0;
  if (!v.tankGallons || !avg) return { ready: false as const, milesSince };
  const left = Math.max(0, v.tankGallons - milesSince / avg);
  return {
    ready: true as const,
    milesSince,
    gallonsLeft: left,
    rangeMiles: left * avg,
    fraction: Math.min(1, left / v.tankGallons),
  };
}

export const fmt1 = (n: number) => (Math.round(n * 10) / 10).toFixed(1);
