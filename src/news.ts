import AsyncStorage from '@react-native-async-storage/async-storage';
import { geocode, milesBetween } from './geo';
import type { LatLng, NewsFilter } from './types';

export interface Story {
  id: string;
  title: string;
  summary: string;
  link: string;
  image: string | null;
  date: number;
  source: string;
  kind: 'roads' | 'weather' | 'other';
  dutchess: boolean;
}

// RSS is how outlets share headlines with apps: we show the headline, a short summary and the
// photo, and "Read article" opens the full story on their site.
// Spectrum News 1 Hudson Valley's public RSS feeds (spectrumlocalnews.com/nys/hudson-valley/rss).
// Public Safety carries crashes and closures; the weather blog is the Hudson Valley forecast.
const FEEDS: { source: string; url: string; weatherBlog?: boolean }[] = [
  { source: 'Spectrum News 1', url: 'https://spectrumlocalnews.com/services/contentfeed.nys%7Chudson-valley%7Cpublic-safety.landing.rss' },
  { source: 'Spectrum News 1', url: 'https://spectrumlocalnews.com/services/contentfeed.nys%7Chudson-valley%7Cweather%7Cweather-blogs.landing.rss', weatherBlog: true },
];

// Traffic stories must be about the road (headline words), and in Dutchess County.
const ROAD_WORDS = /\b(traffic|crash|crashes|collision|wreck|rollover|pileup|pile-up|road closed|road closure|closure|closures|closed|lane|lanes|detour|roadwork|road work|paving|parkway|thruway|interstate|i-84|i-87|route \d+[a-z]?|bridge|tractor-trailer|motorist|motorists|pedestrian struck|hit-and-run|dwi|delays|gridlock|traffic light|signal)\b/i;
const WEATHER_WORDS = /\b(weather|storm|snow|snowfall|ice|icy|sleet|freezing|rain|flood|flooding|wind|winds|nor'easter|cold|heat|forecast|blizzard|fog|power outage|outages|thunderstorm|tornado)\b/i;

/** Towns, villages, hamlets, roads and bridges in Dutchess County. */
const DUTCHESS = new RegExp(
  '\\b(' +
    [
      'dutchess', 'poughkeepsie', 'beacon', 'fishkill', 'east fishkill', 'wappinger', 'wappingers', 'wappingers falls',
      'hyde park', 'rhinebeck', 'rhinecliff', 'red hook', 'tivoli', 'staatsburg', 'millbrook', 'pawling', 'dover', 'dover plains',
      'wingdale', 'amenia', 'millerton', 'pine plains', 'stanfordville', 'stanford', 'clinton corners', 'salt point',
      'pleasant valley', 'lagrange', 'la grange', 'lagrangeville', 'hopewell junction', 'hopewell', 'beekman', 'poughquag',
      'union vale', 'verbank', 'stormville', 'holmes', 'billings', 'chelsea', 'glenham', 'arlington', 'spackenkill',
      'milan', 'northeast', 'north east', 'mid-hudson bridge', 'newburgh-beacon bridge', 'walkway over the hudson',
      'route 9d', 'route 9g', 'route 44', 'route 55', 'route 82', 'route 376', 'route 199', 'route 308', 'route 343',
      'marist', 'vassar', 'dutchess community college',
    ].join('|') +
    ')\\b',
  'i',
);

/** fetch that gives up after `ms` instead of hanging forever on a slow server. */
async function fetchWithTimeout(url: string, init: RequestInit = {}, ms = 10_000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function decode(s: string) {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;|&#8217;|&rsquo;/g, "'")
    .replace(/&#8216;|&lsquo;/g, "'")
    .replace(/&#8220;|&#8221;|&ldquo;|&rdquo;/g, '"')
    .replace(/&#8211;|&ndash;/g, '–')
    .replace(/&#8212;|&mdash;/g, '—')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

function tag(xml: string, name: string): string {
  const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i'));
  return m ? decode(m[1]).trim() : '';
}

function imageOf(item: string, description: string): string | null {
  const attr =
    // Spectrum uses a plain <image><url>…</url></image> inside each item.
    item.match(/<image>[\s\S]*?<url>([\s\S]*?)<\/url>/i) ??
    item.match(/<media:content[^>]*url="([^"]+)"/i) ??
    item.match(/<media:thumbnail[^>]*url="([^"]+)"/i) ??
    item.match(/<enclosure[^>]*url="([^"]+)"[^>]*type="image/i) ??
    description.match(/<img[^>]*src="([^"]+)"/i);
  if (!attr) return null;
  let url = decode(attr[1]).trim().replace(/^http:/, 'https:');
  // Spectrum's image server (scene7) sends a huge original unless you ask for a width.
  if (url.includes('scene7.com') && !url.includes('?')) url += '?wid=900';
  return url;
}

const MONTHS: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

/** Handles normal RSS dates and Spectrum's "Fri, 18 Dec 2026 05:30 PM EST". */
function parseDate(raw: string): number {
  const m = raw.match(/(\d{1,2})\s+([A-Za-z]{3})[a-z]*\s+(\d{4})\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)\s*(EST|EDT)?/i);
  if (m) {
    let hour = Number(m[4]) % 12;
    if (m[6].toUpperCase() === 'PM') hour += 12;
    const offset = (m[7] ?? 'EST').toUpperCase() === 'EDT' ? 4 : 5;
    const month = MONTHS[m[2].toLowerCase()];
    if (month != null) return Date.UTC(Number(m[3]), month, Number(m[1]), hour + offset, Number(m[5]));
  }
  return Date.parse(raw) || Date.now();
}

function plain(html: string) {
  return decode(html).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function parse(xml: string, source: string, weatherBlog = false): Story[] {
  const items = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) ?? [];
  return items.map((item) => {
    const title = plain(tag(item, 'title'));
    const rawDesc = tag(item, 'description');
    const summary = plain(rawDesc);
    const link = plain(tag(item, 'link')) || plain(tag(item, 'guid'));
    const date = parseDate(tag(item, 'pubDate'));
    const text = `${title} ${summary}`;
    // Decide by the headline so a passing mention in the summary doesn't count.
    const kind: Story['kind'] = weatherBlog || WEATHER_WORDS.test(title)
      ? 'weather'
      : ROAD_WORDS.test(title)
        ? 'roads'
        : 'other';
    // The weather blog is the Hudson Valley forecast, which always covers Dutchess.
    const dutchess = weatherBlog || DUTCHESS.test(text);
    return { id: link || title, title, summary, link, image: imageOf(item, rawDesc), date, source, kind, dutchess };
  });
}

/** Newest stories from all feeds, duplicates removed. Returns [] when offline. */
export async function getNews(): Promise<Story[]> {
  const results = await Promise.all(
    FEEDS.map(async (f) => {
      try {
        const res = await fetchWithTimeout(f.url, { headers: { Accept: 'application/rss+xml, application/xml, text/xml' } });
        if (!res.ok) return [];
        return parse(await res.text(), f.source, f.weatherBlog);
      } catch {
        return [];
      }
    }),
  );
  const seen = new Set<string>();
  return results
    .flat()
    .filter((s) => s.title && s.link && !seen.has(s.link) && seen.add(s.link))
    .sort((a, b) => b.date - a.date);
}

/** Anything older than this is hidden: old news isn't useful for driving. */
export const MAX_AGE_DAYS = 7;
const MAX_AGE_MS = MAX_AGE_DAYS * 24 * 3600 * 1000;
export const isRecent = (t: number) => Date.now() - t <= MAX_AGE_MS;

/** Only recent Dutchess County stories of the chosen kind. */
export function filterNews(stories: Story[], filter: NewsFilter) {
  const kind = filter === 'weather' ? 'weather' : 'roads';
  return stories.filter((s) => s.dutchess && s.kind === kind && isRecent(s.date));
}

// ---- Official National Weather Service warnings for Dutchess County ----

export interface WeatherWarning {
  id: string;
  event: string;
  headline: string;
  severity: string;
  ends: number | null;
  url: string;
}

/** NWS county code for Dutchess (FIPS 36027). Returns county and zone alerts for the county. */
const DUTCHESS_NWS = 'NYC027';

export async function getDutchessWarnings(): Promise<WeatherWarning[]> {
  try {
    const res = await fetchWithTimeout(`https://api.weather.gov/alerts/active?zone=${DUTCHESS_NWS}`, {
      headers: { Accept: 'application/geo+json' },
    });
    if (!res.ok) return [];
    const data = await res.json();
    return (data.features ?? []).map((f: any) => ({
      id: f.id ?? f.properties?.id,
      event: f.properties?.event ?? 'Weather alert',
      headline: f.properties?.headline ?? '',
      severity: f.properties?.severity ?? '',
      ends: Date.parse(f.properties?.ends ?? f.properties?.expires ?? '') || null,
      url: `https://forecast.weather.gov/MapClick.php?lat=41.75&lon=-73.75`,
    }));
  } catch {
    return [];
  }
}

// ---- NYSDOT travel advisories (planned closures), Region 8 = Hudson Valley ----

/** The public list page. There's no feed, so Commute reads the list and keeps Region 8. */
export const NYSDOT_REGION8_URL = 'https://dot.ny.gov/travel-advisories';

export interface Advisory {
  id: string;
  title: string;
  link: string;
  date: number;
  county: string | null;
  /** "Mount Kisco" from "...in Village of Mount Kisco, Westchester County". */
  town: string | null;
  dutchess: boolean;
  /** Filled in by locateAdvisories. */
  where?: LatLng | null;
}

const MONTH_NAMES = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

function advisoryDate(day: string, time?: string, zone?: string): number {
  const m = day.match(/([A-Za-z]+)\s+(\d{1,2}),\s+(\d{4})/);
  if (!m) return Date.now();
  const month = MONTH_NAMES.indexOf(m[1].toLowerCase());
  let hour = 0;
  let minute = 0;
  const t = time?.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (t) {
    hour = (Number(t[1]) % 12) + (t[3].toUpperCase() === 'PM' ? 12 : 0);
    minute = Number(t[2]);
  }
  const offset = zone?.toUpperCase() === 'EDT' ? 4 : 5;
  return Date.UTC(Number(m[3]), Math.max(0, month), Number(m[2]), hour + offset, minute);
}

/** Reads "Region 8  <title link>  December 04, 2026 | 10:00 AM EST" entries out of the page. */
export function parseAdvisories(html: string): Advisory[] {
  // Turn links into markers, drop every other tag, and squash whitespace.
  const text = decode(
    html
      .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (_m, href, inner) => ` [[${href}|${inner.replace(/<[^>]+>/g, ' ')}]] `)
      .replace(/<[^>]+>/g, ' '),
  ).replace(/\s+/g, ' ');

  const out: Advisory[] = [];
  // "Region 8" may itself be a link (a region tag), so allow it inside a marker too.
  const re = /(?:\[\[[^|\]]+\|\s*)?Region\s+(\d{1,2})\s*(?:\]\])?\s*\[\[([^|\]]+)\|([^\]]+)\]\]\s*([A-Z][a-z]+\s+\d{1,2},\s+\d{4})(?:\s*\|\s*(\d{1,2}:\d{2}\s*[AP]M)\s*(E[SD]T)?)?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m[1] !== '8') continue;
    const title = m[3].trim();
    const link = m[2].startsWith('http') ? m[2] : `https://dot.ny.gov${m[2].startsWith('/') ? '' : '/'}${m[2]}`;
    const county = title.match(/([A-Z][a-z]+)\s+Count(?:y|ies)/)?.[1] ?? null;
    const town = title.match(/\b(?:Town|Village|City|Hamlet)s?\s+of\s+([A-Z][A-Za-z.'-]*(?:\s+[A-Z][A-Za-z.'-]*)*)/)?.[1]?.replace(/\s+(?:and|in)$/, '') ?? null;
    out.push({ id: link, title, link, date: advisoryDate(m[4], m[5], m[6]), county, town, dutchess: DUTCHESS.test(title) });
  }
  return out;
}

/**
 * Planned closures are posted days or weeks ahead and stay relevant while the work goes on,
 * so they get a longer window than news stories.
 */
export const ADVISORY_MAX_DAYS = 30;
const ADVISORY_MAX_MS = ADVISORY_MAX_DAYS * 24 * 3600 * 1000;

/** Hudson Valley (Region 8) advisories from the last 30 days, newest first. */
export async function getNysdotAdvisories(): Promise<Advisory[] | null> {
  // 10 per page, all of New York. Five pages covers about a month.
  const pages = await Promise.all(
    [0, 1, 2, 3, 4].map(async (page) => {
      try {
        const res = await fetchWithTimeout(`${NYSDOT_REGION8_URL}${page ? `?page=${page}` : ''}`, { headers: { Accept: 'text/html' } });
        if (!res.ok) return null;
        return parseAdvisories(await res.text());
      } catch {
        return null;
      }
    }),
  );
  if (pages.every((p) => p == null)) return null; // couldn't reach NYSDOT at all
  const seen = new Set<string>();
  return pages
    .flatMap((p) => p ?? [])
    .filter((a) => Date.now() - a.date <= ADVISORY_MAX_MS && !seen.has(a.id) && seen.add(a.id))
    .sort((a, b) => b.date - a.date);
}

/** Middle of each Hudson Valley county: used when a closure doesn't name a town. */
const COUNTY_CENTERS: Record<string, LatLng> = {
  dutchess: { latitude: 41.76, longitude: -73.74 },
  westchester: { latitude: 41.12, longitude: -73.79 },
  putnam: { latitude: 41.43, longitude: -73.75 },
  orange: { latitude: 41.4, longitude: -74.31 },
  rockland: { latitude: 41.15, longitude: -74.02 },
  ulster: { latitude: 41.89, longitude: -74.26 },
  columbia: { latitude: 42.25, longitude: -73.63 },
};

const PLACE_CACHE_KEY = 'commute.advisoryPlaces.v1';
let placeCache: Record<string, LatLng | null> | null = null;

/** Finds roughly where each closure is: its town if Apple can find it, else its county. */
export async function locateAdvisories(list: Advisory[]): Promise<Advisory[]> {
  if (!placeCache) {
    try {
      placeCache = JSON.parse((await AsyncStorage.getItem(PLACE_CACHE_KEY)) ?? '{}');
    } catch {
      placeCache = {};
    }
  }
  const cache = placeCache!;
  let changed = false;
  const out: Advisory[] = [];
  for (const a of list) {
    const countyCenter = a.county ? COUNTY_CENTERS[a.county.toLowerCase()] ?? null : null;
    let where: LatLng | null = countyCenter;
    if (a.town) {
      const key = `${a.town}|${a.county ?? ''}`.toLowerCase();
      if (!(key in cache)) {
        cache[key] = await geocode(`${a.town}${a.county ? `, ${a.county} County` : ''}, NY`);
        changed = true;
      }
      const found = cache[key];
      // Ignore a match that's nowhere near the county it should be in.
      if (found && (!countyCenter || milesBetween(found, countyCenter) < 40)) where = found;
    }
    out.push({ ...a, where });
  }
  if (changed) AsyncStorage.setItem(PLACE_CACHE_KEY, JSON.stringify(cache)).catch(() => {});
  return out;
}

/** Closures this close count as "near you"; farther ones sit behind "Show farther away". */
export const NEAR_MILES = 25;

export function advisoryMiles(a: Advisory, here: LatLng | null): number | null {
  return here && a.where ? milesBetween(here, a.where) : null;
}

/** Closest first. Without your location: Dutchess first, then newest. */
export function sortAdvisories(list: Advisory[], here: LatLng | null): Advisory[] {
  if (!here) return [...list].sort((a, b) => Number(b.dutchess) - Number(a.dutchess) || b.date - a.date);
  const d = (a: Advisory) => advisoryMiles(a, here) ?? Infinity;
  return [...list].sort((a, b) => d(a) - d(b) || b.date - a.date);
}

export function storyDate(t: number) {
  const mins = Math.round((Date.now() - t) / 60_000);
  if (mins < 60) return `${Math.max(1, mins)} min ago`;
  if (mins < 24 * 60) return `${Math.round(mins / 60)} hr ago`;
  return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toUpperCase();
}
