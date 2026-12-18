import type { Weather } from '../modules/commute-route';

/** Short line for the weather pill, e.g. "Ice after 6 PM" or "Light rain". */
export function weatherLine(w: Weather): string {
  if (w.alert) return w.alert;
  if (w.hazard) {
    const word = w.hazard.kind === 'ice' ? 'Ice' : w.hazard.kind === 'snow' ? 'Snow' : 'Rain';
    const time = new Date(w.hazard.time).toLocaleTimeString('en-US', { hour: 'numeric' });
    return `${word} after ${time}`;
  }
  return prettyCondition(w.condition);
}

export function isWarning(w: Weather) {
  return !!w.alert || w.hazard?.kind === 'ice' || w.hazard?.kind === 'snow';
}

// WeatherKit gives names like "mostlyCloudy"; turn them into "Mostly cloudy".
function prettyCondition(c: string) {
  const spaced = c.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}
