import type { HourWeather, Precip, Weather } from '../modules/commute-route';

export type HazardKind = 'rain' | 'snow' | 'ice' | 'hail';

export interface Hazard {
  kind: HazardKind;
  start: number;
  end: number;
  chance: number;
}

const HOUR = 3600_000;

function hourKind(h: HourWeather): HazardKind | null {
  if (h.chance < 0.4) return null;
  switch (h.precip) {
    case 'snow':
      return 'snow';
    case 'hail':
      return 'hail';
    case 'sleet':
    case 'mixed':
      return 'ice';
    case 'rain':
      return h.tempF <= 33 ? 'ice' : 'rain';
    default:
      return null;
  }
}

/** Rain / snow / ice / hail in the next 12 hours, grouped into time windows. */
export function getHazards(w: Weather): Hazard[] {
  const out: Hazard[] = [];
  // The forecast now covers 24 hours; warnings stay about the next 12.
  const until = Date.now() + 12 * HOUR;
  for (const h of w.hourly) {
    if (h.time > until) break;
    const kind = hourKind(h);
    if (!kind) continue;
    const last = out[out.length - 1];
    if (last && last.kind === kind && h.time - last.end < HOUR / 2) {
      last.end = h.time + HOUR;
      last.chance = Math.max(last.chance, h.chance);
    } else {
      out.push({ kind, start: h.time, end: h.time + HOUR, chance: h.chance });
    }
  }
  // Ice and hail first: they matter most for driving.
  const rank: Record<HazardKind, number> = { ice: 0, hail: 1, snow: 2, rain: 3 };
  return out.sort((a, b) => rank[a.kind] - rank[b.kind] || a.start - b.start);
}

export const HAZARD_INFO: Record<HazardKind, { word: string; title: string; icon: string; color: string; tip: string }> = {
  ice: { word: 'Ice', title: 'Icy roads possible', icon: 'snow', color: '#7FD3FF', tip: 'Freezing rain or sleet. Leave extra time and go easy on the brakes.' },
  hail: { word: 'Hail', title: 'Hail possible', icon: 'thunderstorm', color: '#C59BFF', tip: 'Consider parking under cover.' },
  snow: { word: 'Snow', title: 'Snow expected', icon: 'snow', color: '#E6F0FF', tip: 'Roads may be slick. Check the drive time before you leave.' },
  rain: { word: 'Rain', title: 'Rain expected', icon: 'rainy', color: '#5AA9FF', tip: 'Wet roads; traffic may be slower.' },
};

export function hourLabel(t: number) {
  return new Date(t).toLocaleTimeString('en-US', { hour: 'numeric' });
}

export function hazardWhen(h: Hazard) {
  if (h.start <= Date.now() + HOUR / 2) return `now until ${hourLabel(h.end)}`;
  return `${hourLabel(h.start)} – ${hourLabel(h.end)}`;
}

/** Short line for the weather pill, e.g. "Ice after 6 PM" or "Mostly cloudy". */
export function weatherLine(w: Weather): string {
  const first = getHazards(w)[0];
  if (w.alerts.length) return w.alerts[0].summary;
  if (first) {
    const info = HAZARD_INFO[first.kind];
    return first.start <= Date.now() + HOUR / 2 ? `${info.word} now` : `${info.word} after ${hourLabel(first.start)}`;
  }
  return prettyCondition(w.condition);
}

export function isWarning(w: Weather) {
  return w.alerts.length > 0 || getHazards(w).some((h) => h.kind !== 'rain');
}

// WeatherKit may give names like "mostlyCloudy"; turn them into "Mostly cloudy".
export function prettyCondition(c: string) {
  const spaced = c.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/** Ionicons name for a condition. */
export function iconFor(condition: string, precip: Precip, isDaylight = true): string {
  const c = condition.toLowerCase();
  if (precip === 'hail' || c.includes('thunder')) return 'thunderstorm';
  if (precip === 'snow' || precip === 'sleet' || precip === 'mixed' || c.includes('snow') || c.includes('sleet')) return 'snow';
  if (precip === 'rain' || c.includes('rain') || c.includes('drizzle')) return 'rainy';
  if (c.includes('fog') || c.includes('haz') || c.includes('smok')) return 'cloud';
  if (c.includes('partly') || c.includes('mostly clear') || c.includes('mostlyclear')) return isDaylight ? 'partly-sunny' : 'cloudy-night';
  if (c.includes('clear') || c.includes('sunny')) return isDaylight ? 'sunny' : 'moon';
  return 'cloudy';
}

/**
 * One or two sentences like the top of the hourly card in Apple's Weather app,
 * e.g. "Rain until 2 AM. Icy roads possible after 6 AM; go easy on the brakes."
 * null when nothing notable is coming, so the card shows no summary.
 */
export function weatherSummary(w: Weather): string | null {
  const hazards = [...getHazards(w)].sort((a, b) => a.start - b.start);
  if (!hazards.length) return null;
  const soon = Date.now() + HOUR / 2;
  const parts = hazards.slice(0, 2).map((h) => {
    const word = HAZARD_INFO[h.kind].word;
    const lastHour = Math.min(w.hourly.length ? w.hourly[w.hourly.length - 1].time + HOUR : 0, Date.now() + 12 * HOUR);
    const open = h.end >= lastHour; // still going at the end of the forecast
    let when: string;
    if (h.start <= soon) when = open ? `${word} for the next several hours` : `${word} until ${hourLabel(h.end)}`;
    else if (open) when = `${word} expected after ${hourLabel(h.start)}`;
    else if (h.end - h.start <= HOUR) when = `${word} expected around ${hourLabel(h.start)}`;
    else when = `${word} expected from ${hourLabel(h.start)} to ${hourLabel(h.end)}`;
    if (h.kind === 'ice') when = when.replace(/^Ice/, 'Icy roads possible').replace('Icy roads possible expected', 'Icy roads possible');
    return when;
  });
  const worst = hazards.find((h) => h.kind === 'ice') ?? hazards.find((h) => h.kind === 'snow') ?? hazards.find((h) => h.kind === 'hail');
  const tip = worst ? ` ${HAZARD_INFO[worst.kind].tip}` : '';
  return `${parts.join('. ')}.${tip}`;
}

// ---- When a warning ends ----
// Apple gives the warning and a link, but not its end time. The National Weather Service
// does, for the same warnings, so Commute asks it by location and matches them by name.

export type AlertEnds = Record<string, number>;

export async function getAlertEnds(at: { latitude: number; longitude: number }): Promise<AlertEnds> {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 8000);
    const res = await fetch(`https://api.weather.gov/alerts/active?point=${at.latitude.toFixed(4)},${at.longitude.toFixed(4)}`, {
      headers: { Accept: 'application/geo+json', 'User-Agent': 'Commute iOS app (personal use)' },
      signal: ctl.signal,
    });
    clearTimeout(t);
    if (!res.ok) return {};
    const data = await res.json();
    const out: AlertEnds = {};
    for (const f of data.features ?? []) {
      const event: string = f.properties?.event ?? '';
      const ends = Date.parse(f.properties?.ends ?? f.properties?.expires ?? '');
      if (event && ends) out[event.toLowerCase()] = Math.max(out[event.toLowerCase()] ?? 0, ends);
    }
    return out;
  } catch {
    return {};
  }
}

/** "Until 7 PM" today, "Until 7 PM Thu" on another day. */
export function untilLabel(t: number) {
  const d = new Date(t);
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: d.getMinutes() ? '2-digit' : undefined });
  const sameDay = d.toDateString() === new Date().toDateString();
  return `Until ${time}${sameDay ? '' : ` ${d.toLocaleDateString('en-US', { weekday: 'short' })}`}`;
}

// ---- Weather for your drive (round 27) ----

const PRECIP_WORD: Record<string, string> = { rain: 'Rain', snow: 'Snow', sleet: 'Sleet', hail: 'Hail', mixed: 'Rain and snow' };

export type DriveWeather = {
  /** "Rain starts around 5:40" */
  title: string;
  /** "The last 20 min of your drive" */
  detail: string;
  /** Where on the drive it starts, 0 = as you leave, 1 = as you arrive. */
  from: number;
  icon: string;
  /** The weather where you're going, as you get there. */
  arrival?: { tempF: number; chance: number; icon: string };
};

/**
 * Rain, snow or ice during the drive (from leaving now to arriving at `arriveMs`), or null when
 * it stays dry. Uses the hourly forecast: a 40%+ chance of precipitation counts.
 */
export function driveWeather(w: Weather, arriveMs: number): DriveWeather | null {
  const start = Date.now();
  const span = Math.max(1, arriveMs - start);
  const during = w.hourly.filter((h) => h.time + HOUR > start && h.time < arriveMs);
  const wet = during.find((h) => h.precip !== 'none' && h.chance >= 0.4);
  if (!wet) return null;
  const at = Math.max(wet.time, start);
  const from = Math.min(1, (at - start) / span);
  const word = PRECIP_WORD[wet.precip] ?? 'Rain';
  const minsLeft = Math.round((arriveMs - at) / 60000);
  const time = new Date(Math.round(at / 60000) * 60000).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const title = from < 0.05 ? `${word} as you leave` : `${word} starts around ${time}`;
  const detail = from < 0.05 ? 'For your whole drive' : `The last ${minsLeft} min of your drive`;
  const end = w.hourly.reduce((best, h) => (Math.abs(h.time - arriveMs) < Math.abs(best.time - arriveMs) ? h : best), w.hourly[0]);
  return {
    title,
    detail,
    from,
    icon: iconFor(wet.condition, wet.precip, wet.isDaylight),
    arrival: end ? { tempF: end.tempF, chance: end.chance, icon: iconFor(end.condition, end.chance >= 0.2 ? end.precip : 'none', end.isDaylight) } : undefined,
  };
}
