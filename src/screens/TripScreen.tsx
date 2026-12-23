import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  DriveRoute,
  getDriveRoute,
  getWeather,
  isMusicAvailable,
  musicAuthorize,
  Weather,
} from '../../modules/commute-route';
import { arrivedText, clockAt, ensureCoords, leavingText, onMyWayText, openUrl, sendCheckIn, trafficLevel, wazeUrl } from '../actions';
import { ALERT_STYLE, alertsOnRoute, getNearbyAlerts, RoadAlert, sortByDistance } from '../alerts';
import { endTripCard, readTripCard, setTripEta, setTripTexted, startTripCard } from '../../modules/commute-trip';

import { MiniPlayer } from '../components/NowPlaying';
import { s as ui } from '../components/ui';
import { coordsOf, formatDuration, getHere, milesBetween, nearPlace } from '../geo';
import { useMusic } from '../music';
import { useSettings } from '../storage';
import { C, ICONS } from '../theme';
import type { LatLng, Place, PlaceIcon, TripPrefs } from '../types';
import { driveWeather, getHazards, HAZARD_INFO, prettyCondition } from '../weather';
import * as haptic from '../haptics';
import Animated from 'react-native-reanimated';
import { riseIn, rowIn, rowOut } from '../motion';

/** The Lock Screen card's tile for each place: an SF Symbol and the place's colours (same as "Your places"). */
const SYMBOLS: Record<PlaceIcon, string> = {
  school: 'graduationcap.fill',
  home: 'house.fill',
  cart: 'cart.fill',
  gas: 'fuelpump.fill',
  briefcase: 'briefcase.fill',
  barbell: 'dumbbell.fill',
  karate: 'figure.martial.arts',
  food: 'fork.knife',
  coffee: 'cup.and.saucer.fill',
  doctor: 'stethoscope',
  friends: 'person.2.fill',
  family: 'heart.fill',
  park: 'tree.fill',
  church: 'building.columns.fill',
  parking: 'parkingsign',
  pin: 'mappin',
};
const CARD_LOOK = Object.fromEntries(
  (Object.keys(SYMBOLS) as PlaceIcon[]).map((k) => [k, { symbol: SYMBOLS[k], colorHex: ICONS[k].color, deepHex: ICONS[k].deep }]),
) as Record<PlaceIcon, { symbol: string; colorHex: string; deepHex: string }>;


const REFRESH_MS = 2 * 60 * 1000;
const ARRIVED_MILES = 0.1; // about 500 ft: you're in the parking lot
/** How close counts as "arrived" for a trip starting at `from`: 500 ft, but never more than
 *  half the trip, so a place 0.8 mi from home can't count as reached while you're still home. */
const arrivalMiles = (from: LatLng | null, to: LatLng) =>
  Math.min(ARRIVED_MILES, from ? milesBetween(from, to) / 2 : ARRIVED_MILES);
const TRAIL_STEP_METERS = 10;
const LEAVE_MILES = 0.5;
// Driving camera, like Waze: the road ahead points up, tilted, close in.
const DRIVE_PITCH = 55;
const DRIVE_ALTITUDE = 550;
// Where your dot sits between the top card and the bottom panel (0 = top, 1 = bottom).
const DOT_POSITION = 0.72;
// Faster than this (m/s, about 6 mph), the GPS direction of travel is trusted.
const MOVING_SPEED = 2.5; // within this of where you started, the text guess is "I'm leaving …"

type Phase = 'summary' | 'driving';
type TextStatus = 'none' | 'sent' | 'cancelled' | 'failed';

export default function TripScreen({ place: start, onDone, onMusic }: { place: Place; onDone: () => void; onMusic: () => void }) {
  const { settings, update } = useSettings();
  const insets = useSafeAreaInsets();
  const saved = settings.places.find((p) => p.id === start.id);
  const place = saved ?? start;

  const [prefs, setPrefs] = useState<TripPrefs>(() => {
    const p = place.prefs ?? settings.tripDefaults;
    // Apple Maps was removed: an old saved choice opens Waze.
    return { ...p, nav: p.nav === 'none' ? 'none' : 'waze' };
  });
  const { height: screenH } = useWindowDimensions();
  const [panelH, setPanelH] = useState(260);
  const headingRef = useRef<number | null>(null);
  const routeRef = useRef<DriveRoute | null>(null);
  const [phase, setPhase] = useState<Phase>('summary');
  const [here, setHere] = useState<LatLng | null>(null);
  const [dest, setDest] = useState<LatLng | null>(coordsOf(place));
  const [route, setRoute] = useState<DriveRoute | null>(null);
  const [loading, setLoading] = useState(true);
  const [weather, setWeather] = useState<Weather | null>(null);
  const [alerts, setAlerts] = useState<RoadAlert[]>([]);
  const [textStatus, setTextStatus] = useState<TextStatus>('none');
  // Where you were when you tapped Start: decides which place you're leaving.
  const [startPoint, setStartPoint] = useState<LatLng | null>(null);
  const arriveWithin = useRef(ARRIVED_MILES);
  const music = useMusic(isMusicAvailable);
  // Pausing the player on the start screen means "no music this trip".
  const musicOff = useRef(false);
  const [arrived, setArrived] = useState(false);
  /** The arrival time, fixed when the route was checked, so the screen and the Lock Screen card match. */
  const etaMs = useMemo(() => (route ? Date.now() + route.seconds * 1000 : null), [route]);
  // While driving, hand each new arrival time to the Lock Screen card.
  useEffect(() => {
    if (phase !== 'driving' || arrived || !route || !etaMs) return;
    const t = trafficLevel(route.seconds, route.typicalSeconds);
    setTripEta(etaMs, t?.delayMin ?? 0, t?.label ?? 'Light', t?.color ?? '#5AA9FF');
  }, [etaMs]);
  // Where you've actually driven (drawn gray) and whether the map follows you.
  const [trail, setTrail] = useState<LatLng[]>([]);
  const [follow, setFollow] = useState(true);
  const followRef = useRef(true);
  const hereRef = useRef<LatLng | null>(null);
  const drivenMeters = useRef(0);
  const startedAt = useRef<number | null>(null);
  const arrivedAt = useRef<number | null>(null);

  const mapRef = useRef<MapView>(null);
  const startMeters = useRef<number | null>(null);
  const milesRecorded = useRef(false);

  // Round 27: trips no longer count toward a car's tank (you may be driving another car).
  // The Fuel tab only uses your fill-ups now.
  const recordMiles = (_remainingMeters: number | null) => {};
  const endTrip = () => {
    endTripCard();
    recordMiles(arrived ? 0 : route?.meters ?? null);
    onDone();
  };

  // Leaving the trip screen any way at all ends the Lock Screen card.
  useEffect(() => () => endTripCard(), []);

  // ---- Load the summary: location, route, weather, alerts ----
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const me = await getHere();
      if (cancelled) return;
      setHere(me);
      const to = await ensureCoords(place, update, me);
      if (cancelled) return;
      setDest(to);
      let found = false;
      if (me && to) {
        const r = await getDriveRoute(me, to);
        found = !!r;
        if (!cancelled) setRoute(r);
      }
      if (cancelled) return;
      setLoading(false);
      // "No route found" shows on screen; a buzz points to it.
      if (!found) haptic.warn();
      if (me) {
        getWeather(me).then((w) => !cancelled && setWeather(w));
        getNearbyAlerts(settings.alertsSource, me).then((r) => !cancelled && setAlerts(r.alerts));
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- While driving: follow your location live, gray out the road behind you, detect arrival ----
  const arrive = () => {
    if (arrivedAt.current) return;
    arrivedAt.current = Date.now();
    haptic.success();
    setArrived(true);
    followRef.current = false;
    setFollow(false);
    recordMiles(0);
  };

  useEffect(() => {
    routeRef.current = route;
  }, [route]);

  /**
   * Which way the map should face. Moving: your GPS direction of travel. Stopped (at home,
   * at a light): the direction your route goes from here, so the map never spins or snaps north.
   */
  const headingFor = (me: LatLng, gpsHeading?: number | null, speed?: number | null) => {
    if (gpsHeading != null && gpsHeading >= 0 && (speed ?? 0) > MOVING_SPEED) return gpsHeading;
    return routeBearing(routeRef.current?.coordinates ?? [], me) ?? headingRef.current;
  };

  const followCamera = (p: LatLng, heading?: number | null) => {
    if (heading != null) headingRef.current = heading;
    mapRef.current?.animateCamera(
      { center: p, pitch: DRIVE_PITCH, altitude: DRIVE_ALTITUDE, zoom: 17.5, heading: headingRef.current ?? 0 },
      { duration: 900 },
    );
  };

  useEffect(() => {
    if (phase !== 'driving' || !dest || arrived) return;
    let cancelled = false;
    let sub: Location.LocationSubscription | null = null;

    (async () => {
      const watch = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.BestForNavigation, distanceInterval: 8, timeInterval: 1500 },
        (loc) => {
          const me = { latitude: loc.coords.latitude, longitude: loc.coords.longitude };
          hereRef.current = me;
          setHere(me);
          setTrail((t) => {
            const last = t[t.length - 1];
            if (last) {
              const d = milesBetween(last, me) * 1609.34;
              if (d < TRAIL_STEP_METERS) return t;
              drivenMeters.current += d;
            }
            return [...t, me];
          });
          if (followRef.current) followCamera(me, headingFor(me, loc.coords.heading, loc.coords.speed));
          if (milesBetween(me, dest) <= arriveWithin.current) arrive();
        },
      );
      if (cancelled) watch.remove();
      else sub = watch;
    })();

    // New drive time and route every 2 minutes (the Lock Screen card gets the same time: see etaMs).
    const id = setInterval(async () => {
      const me = hereRef.current;
      if (!me) return;
      const r = await getDriveRoute(me, dest);
      if (r && !cancelled) setRoute(r);
    }, REFRESH_MS);

    return () => {
      cancelled = true;
      sub?.remove();
      clearInterval(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, dest, arrived]);

  // When you arrive, zoom out to show the whole drive.
  useEffect(() => {
    if (!arrived) return;
    const pts = [...trail, ...(dest ? [dest] : [])];
    if (pts.length > 1) {
      mapRef.current?.fitToCoordinates(pts, { edgePadding: { top: 200, right: 60, bottom: 260, left: 60 }, animated: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrived]);

  // ---- Fit the whole route on the summary map ----
  useEffect(() => {
    if (phase !== 'summary') return;
    const pts = route?.coordinates?.length ? route.coordinates : ([here, dest].filter(Boolean) as LatLng[]);
    if (pts.length > 1) {
      mapRef.current?.fitToCoordinates(pts, { edgePadding: { top: 110, right: 50, bottom: 60, left: 50 }, animated: true });
    }
  }, [route, here, dest, phase]);

  // ---- Text: opens iPhone's Messages with your default people and a likely message ----
  // Where you were when you tapped Start decides which place you're leaving.
  const origin = nearPlace(startPoint ?? here, settings.places.filter((p) => p.id !== place.id), settings.radiusMiles);
  const originCoords = origin ? coordsOf(origin) : null;
  const guessMessage = () => {
    if (arrived) return arrivedText(place);
    if (origin && originCoords && here && milesBetween(here, originCoords) <= LEAVE_MILES) return leavingText(origin);
    return onMyWayText(place);
  };
  const textNow = async () => {
    const message = guessMessage();
    const r = await sendCheckIn(settings.contacts, message);
    if (r === 'sent') {
      haptic.success();
      // The Lock Screen card: an arrival text finishes it; any other text updates its line.
      if (arrived || readTripCard()?.arrived) endTripCard();
      else setTripTexted(`Texted ${names || 'them'}`);
    }
    setTextStatus(r === 'sent' ? 'sent' : r === 'cancelled' ? 'cancelled' : 'failed');
  };

  // The message the Text switch sends when you tap Start.
  const startMessage = origin ? leavingText(origin) : onMyWayText(place);
  const names = settings.contacts.filter((c) => c.phone.trim()).map((c) => c.name.trim() || c.phone).join(' & ');
  const traffic = route ? trafficLevel(route.seconds, route.typicalSeconds) : null;
  const routeAlerts = sortByDistance(alertsOnRoute(alerts, route?.coordinates ?? []), here);
  const hazard = weather ? getHazards(weather)[0] : undefined;
  const driveWx = weather && etaMs ? driveWeather(weather, etaMs) : null;

  const startTrip = async () => {
    haptic.tick();
    // Remember the choices for next time.
    if (saved) update((s) => ({ ...s, places: s.places.map((p) => (p.id === saved.id ? { ...p, prefs } : p)) }));
    else update((s) => ({ ...s, tripDefaults: prefs }));

    setStartPoint(here);
    if (dest) arriveWithin.current = arrivalMiles(here, dest);
    setPhase('driving');
    startMeters.current = route?.meters ?? null;
    startedAt.current = Date.now();
    if (here) {
      hereRef.current = here;
      setTrail([here]);
      // Face the way the route goes from the start, before you've even moved.
      followCamera(here, headingFor(here));
    }

    // 1. Music, unless you paused it on this screen (or it's already playing).
    //    play() waits until the song is really playing.
    if (isMusicAvailable && !musicOff.current && !music.state?.isPlaying && (await musicAuthorize()) === 'authorized') {
      await music.play(settings.playlistName);
    }
    // 2. Text. Waits until you send or cancel the Messages sheet.
    let startTexted = false;
    if (prefs.text) {
      const r = await sendCheckIn(settings.contacts, startMessage);
      if (r === 'sent') haptic.success();
      startTexted = r === 'sent';
      setTextStatus(r === 'sent' ? 'sent' : r === 'cancelled' ? 'cancelled' : 'failed');
    }
    // 3. The trip on the Lock Screen: arrival time, traffic, and the arrival text once you're there.
    if (dest) {
      const t = route ? trafficLevel(route.seconds, route.typicalSeconds) : null;
      const arriveMsg = arrivedText(place);
      startTripCard({
        latitude: dest.latitude,
        longitude: dest.longitude,
        destination: place.name,
        placeId: place.id,
        // The Lock Screen card uses the same tight arrival distance (not Setup's "I'm at a place").
        radiusMiles: arrivalMiles(here, dest),
        etaMs: Date.now() + (route?.seconds ?? 0) * 1000,
        trafficLabel: t?.label ?? 'On the way',
        trafficHex: t?.color ?? '#5AA9FF',
        delayMin: t?.delayMin ?? 0,
        textedLine: startTexted ? `Texted ${names || 'them'}` : '',
        arrivedLine: `Tap to text “${arriveMsg}”`,
        arrivedMessage: arriveMsg,
        totalMiles: route ? route.meters / 1609.34 : 0,
        ...(CARD_LOOK[place.icon] ?? CARD_LOOK.pin),
      });
    }
    // 4. Waze, or stay here on the map.
    if (prefs.nav === 'waze') await openUrl(wazeUrl(place));
  };

  const startHint = (() => {
    const steps = [
      isMusicAvailable && !musicOff.current ? `plays "${settings.playlistName}"` : null,
      prefs.text ? 'opens Messages' : null,
      prefs.nav === 'waze' ? 'opens Waze' : 'shows the map here',
    ].filter(Boolean) as string[];
    const text = steps.length > 1 ? `${steps.slice(0, -1).join(', ')}, then ${steps[steps.length - 1]}` : steps[0];
    return text.charAt(0).toUpperCase() + text.slice(1);
  })();

  // Put your dot low on the screen (DOT_POSITION), so most of the map is the road ahead.
  const cardBottom = insets.top + 8 + 112;
  const dotY = cardBottom + DOT_POSITION * (screenH - panelH - cardBottom);
  const drivePadding =
    phase === 'driving' && !arrived
      ? { top: Math.max(0, Math.round(2 * dotY - screenH + panelH)), bottom: panelH, left: 0, right: 0 }
      : undefined;

  const map = (
    <MapView
      ref={mapRef}
      style={StyleSheet.absoluteFill}
      mapPadding={drivePadding}
      showsTraffic
      showsUserLocation
      onPanDrag={() => {
        if (phase === 'driving' && followRef.current) {
          followRef.current = false;
          setFollow(false);
        }
      }}
      showsCompass={false}
      userInterfaceStyle="dark"
      initialRegion={dest ? { ...dest, latitudeDelta: 0.2, longitudeDelta: 0.2 } : { latitude: 41.13, longitude: -73.79, latitudeDelta: 0.3, longitudeDelta: 0.3 }}
    >
      {phase === 'driving' && trail.length > 1 ? (
        <Polyline coordinates={trail} strokeColor="#7D8794" strokeWidth={7} lineCap="round" lineJoin="round" />
      ) : null}
      {route && !arrived ? (
        <Polyline
          coordinates={phase === 'driving' ? remainingRoute(route.coordinates, here) : route.coordinates}
          strokeColor={C.blue}
          strokeWidth={7}
          lineCap="round"
          lineJoin="round"
        />
      ) : null}
      {dest ? <Marker coordinate={dest} title={place.name} pinColor={C.blue} /> : null}
      {alerts.map((a) => (
        <Marker key={a.id} coordinate={a} title={a.title} description={`${a.road} · ${a.source}`}>
          <View style={[st.pin, { backgroundColor: ALERT_STYLE[a.kind].color }]}>
            <Ionicons name={ALERT_STYLE[a.kind].icon as any} size={14} color={C.bg} />
          </View>
        </Marker>
      ))}
    </MapView>
  );

  const tripSummary = (() => {
    if (!arrivedAt.current) return '';
    const at = new Date(arrivedAt.current).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    const mins = startedAt.current ? Math.max(1, Math.round((arrivedAt.current - startedAt.current) / 60000)) : null;
    const mi = drivenMeters.current > 0 ? (drivenMeters.current / 1609.34).toFixed(1) : null;
    return [`Arrived ${at}`, mins ? `${mins} min` : null, mi ? `${mi} mi` : null].filter(Boolean).join(' · ');
  })();

  // ===================== Driving: just the map =====================
  if (phase === 'driving') {
    const miles = route ? route.meters / 1609.34 : null;
    const next = routeAlerts[0];
    return (
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        {map}
        <Animated.View entering={rowIn} style={[st.driveTop, { top: insets.top + 8 }]}>
          <View style={st.driveCard}>
            {arrived ? (
              <View style={{ flex: 1, gap: 4 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Ionicons name="checkmark-circle" size={18} color={C.green} />
                  <Text style={[st.driveSmall, { color: '#A6D9B5' }]}>You've arrived</Text>
                </View>
                <Text style={st.driveBig}>{place.name}</Text>
                <Text style={st.driveSmall}>{tripSummary}</Text>
              </View>
            ) : (
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={st.driveSmall}>To {place.name}</Text>
                <Text style={st.driveBig}>
                  {route && etaMs ? `${formatDuration(route.seconds)} · ${clockAt(etaMs)}` : '—'}
                </Text>
                <Text style={st.driveSmall}>
                  {miles != null ? `${miles.toFixed(1)} mi left` : 'Finding route…'}
                </Text>
              </View>
            )}
            {!arrived && traffic && traffic.delayMin > 0 ? (
              <Text style={[st.badge, { backgroundColor: traffic.color }]}>+{traffic.delayMin} min</Text>
            ) : null}
          </View>
          {textStatus !== 'none' ? (
            <Animated.View entering={rowIn} exiting={rowOut} style={st.textChip}>
              <Ionicons
                name={textStatus === 'sent' ? 'checkmark' : 'close'}
                size={16}
                color={textStatus === 'sent' ? C.green : C.sub}
              />
              <Text style={{ color: C.text, fontSize: 13, fontWeight: '600' }}>
                {textStatus === 'sent' ? 'Text sent' : textStatus === 'cancelled' ? 'Text not sent' : "Couldn't send text"}
              </Text>
            </Animated.View>
          ) : null}
        </Animated.View>

        {!follow && !arrived ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Follow my location"
            onPress={() => {
              followRef.current = true;
              setFollow(true);
              if (here) followCamera(here, headingFor(here));
            }}
            style={[st.recenter, { bottom: panelH + 12 }]}
          >
            <Ionicons name="navigate" size={18} color={C.blue} />
            <Text style={{ color: C.text, fontSize: 14, fontWeight: '600' }}>Re-center</Text>
          </Pressable>
        ) : null}

        <Animated.View entering={riseIn} style={[st.drivePanel, { paddingBottom: insets.bottom + 16 }]} onLayout={(e) => setPanelH(Math.round(e.nativeEvent.layout.height))}>
          {next && !arrived ? (
            <Animated.View entering={rowIn} exiting={rowOut} style={st.alertCard}>
              <Ionicons name={ALERT_STYLE[next.kind].icon as any} size={22} color={ALERT_STYLE[next.kind].color} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: '#FFE2BF', fontSize: 15, fontWeight: '600' }}>
                  {next.title}
                  {here ? ` · ${milesBetween(here, next).toFixed(1)} mi` : ''}
                </Text>
                <Text style={{ color: '#D9B48A', fontSize: 13 }}>
                  {next.road} · {next.source}
                </Text>
              </View>
            </Animated.View>
          ) : null}
          {isMusicAvailable && (music.state?.title || !musicOff.current) && !arrived ? (
            <MiniPlayer
              state={music.state}
              playlist={settings.playlistName}
              onControl={music.control}
              onStart={() => music.play(settings.playlistName)}
              onOpen={onMusic}
            />
          ) : null}
          {arrived ? (
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Pressable accessibilityRole="button" onPress={textNow} style={[st.doneBtn, { flex: 1, flexDirection: 'row', gap: 8, backgroundColor: C.card }]}>
                <Ionicons name="chatbubble" size={20} color={C.green} />
                <Text style={{ color: C.text, fontSize: 17, fontWeight: '700' }}>Text</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={endTrip} style={[st.doneBtn, { flex: 1 }]}>
                <Text style={{ color: '#0B2814', fontSize: 17, fontWeight: '700' }}>Done</Text>
              </Pressable>
            </View>
          ) : (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Pressable accessibilityRole="button" onPress={textNow} style={st.driveBtn}>
              <Ionicons name="chatbubble" size={22} color={C.green} />
              <Text style={st.driveBtnText}>Text</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => openUrl(wazeUrl(place))} style={st.driveBtn}>
              <Ionicons name="navigate" size={22} color={C.blue} />
              <Text style={st.driveBtnText}>Waze</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={endTrip} style={[st.driveBtn, { backgroundColor: '#3A1D1D' }]}>
              <Ionicons name="close" size={22} color="#FF8A80" />
              <Text style={[st.driveBtnText, { color: '#FF8A80' }]}>End trip</Text>
            </Pressable>
          </View>
          )}
        </Animated.View>
      </View>
    );
  }

  // ===================== Summary: look first, then choose =====================
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={st.mapWrap}>
        {map}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={onDone}
          style={[st.back, { top: insets.top + 8 }]}
        >
          <Ionicons name="chevron-back" size={20} color={C.text} />
        </Pressable>
      </View>

      <Animated.View entering={riseIn} style={st.sheet}>
        <ScrollView contentContainerStyle={{ padding: 20, gap: 14, paddingBottom: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12 }}>
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={st.kicker}>Trip to</Text>
              <Text style={st.title} numberOfLines={1}>{place.name}</Text>
              <Text style={st.sub} numberOfLines={1}>
                {route ? `${(route.meters / 1609.34).toFixed(1)} mi · ` : ''}
                {place.address}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 2 }}>
              <Text style={st.eta}>{route ? formatDuration(route.seconds) : loading ? '…' : '—'}</Text>
              <Text style={st.sub}>{route && etaMs ? `Arrive ${clockAt(etaMs)}` : loading ? 'Finding route' : 'No route found'}</Text>
            </View>
          </View>

          <View style={{ flexDirection: 'row', gap: 8 }}>
            <InfoBox label="Traffic" value={traffic ? (traffic.delayMin ? `${traffic.label} +${traffic.delayMin}m` : traffic.label) : '—'} color={traffic?.color} />
            <InfoBox
              label="On route"
              value={settings.alertsSource === 'off' ? 'Soon' : routeAlerts.length ? `${routeAlerts.length} alert${routeAlerts.length > 1 ? 's' : ''}` : 'Clear'}
              color={routeAlerts.length ? '#FFCF99' : '#5FD47E'}
            />
            <InfoBox
              label="Weather"
              value={weather ? `${Math.round(weather.temperatureF)}° ${hazard ? HAZARD_INFO[hazard.kind].word : prettyCondition(weather.condition)}` : '—'}
              color={hazard ? HAZARD_INFO[hazard.kind].color : '#BFE9FF'}
            />
          </View>

          {/* Weather for your drive: only when rain, snow or ice will hit on the way. */}
          {driveWx ? (
            <Animated.View entering={rowIn} style={st.wxCard}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons name={driveWx.icon as any} size={20} color="#7FD3FF" />
                <Text style={{ color: C.text, fontSize: 15, fontWeight: '700' }}>{driveWx.title}</Text>
              </View>
              <Text style={{ color: C.sub, fontSize: 13, marginTop: 2 }}>{driveWx.detail}</Text>
              <View style={st.wxTrack}>
                <View style={[st.wxFill, { left: `${Math.round(driveWx.from * 100)}%` }]} />
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={st.wxTick}>Leave now</Text>
                <Text style={st.wxTick}>Arrive {etaMs ? clockAt(etaMs) : ''}</Text>
              </View>
              {driveWx.arrival ? (
                <View style={st.wxArrive}>
                  <Text style={{ color: C.sub, fontSize: 13 }}>At {place.name}</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={{ color: C.text, fontSize: 14 }}>{Math.round(driveWx.arrival.tempF)}°</Text>
                    <Ionicons name={driveWx.arrival.icon as any} size={16} color="#7FD3FF" />
                    {driveWx.arrival.chance >= 0.2 ? <Text style={{ color: '#7FD3FF', fontSize: 13 }}>{Math.round(driveWx.arrival.chance * 100)}%</Text> : null}
                  </View>
                </View>
              ) : null}
            </Animated.View>
          ) : null}

          {isMusicAvailable ? (
            <MiniPlayer
              state={music.state}
              playlist={settings.playlistName}
              onControl={(a) => {
                if (a === 'pause') musicOff.current = true;
                if (a === 'resume') musicOff.current = false;
                music.control(a);
              }}
              onStart={() => {
                musicOff.current = false;
                music.play(settings.playlistName);
              }}
              onOpen={onMusic}
            />
          ) : null}

          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Tile icon="chatbubble" label="Text" color={C.green} on={prefs.text} onPress={() => setPrefs((p) => ({ ...p, text: !p.text }))} />
            <Tile icon="navigate" label="Waze" color={C.blue} on={prefs.nav === 'waze'} onPress={() => setPrefs((p) => ({ ...p, nav: 'waze' }))} />
            <Tile icon="map" label="Map only" color={C.blue} on={prefs.nav === 'none'} onPress={() => setPrefs((p) => ({ ...p, nav: 'none' }))} />
          </View>
          <Text style={[ui.rowSub, { marginHorizontal: 4 }]}>
            {prefs.text
              ? `Text: "${startMessage}"${names ? ` to ${names}` : ''}. You check it in Messages and tap Send.`
              : 'Text is off for this trip. Tap it to send a text when you start.'}
          </Text>
        </ScrollView>

        <View style={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 12, gap: 8 }}>
          <Text style={[ui.rowSub, { textAlign: 'center' }]}>{startHint}</Text>
          <Pressable accessibilityRole="button" onPress={startTrip} style={st.start}>
            <Text style={{ color: C.bg, fontSize: 17, fontWeight: '700' }}>Start</Text>
          </Pressable>
        </View>
      </Animated.View>
    </View>
  );
}

/** A square choice tile, like the driving screen's buttons. Outlined in its color when on. */
function Tile({ icon, label, color, on, onPress }: { icon: string; label: string; color: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      style={[st.driveBtn, { borderWidth: 2, borderColor: on ? color : 'transparent' }]}
    >
      <Ionicons name={icon as any} size={22} color={on ? color : C.sub} />
      <Text style={[st.driveBtnText, !on && { color: C.sub }]}>{label}</Text>
    </Pressable>
  );
}

function InfoBox({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={st.info}>
      <Text style={{ color: C.sub, fontSize: 11, fontWeight: '600' }}>{label}</Text>
      <Text style={{ color: color ?? C.text, fontSize: 14, fontWeight: '600' }} numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
}

const st = StyleSheet.create({
  wxCard: { backgroundColor: C.card, borderRadius: 16, padding: 14, borderWidth: 1.5, borderColor: '#3A5A7A' },
  wxTrack: { height: 8, borderRadius: 4, backgroundColor: C.line, overflow: 'hidden', marginTop: 10, marginBottom: 4 },
  wxFill: { position: 'absolute', right: 0, top: 0, bottom: 0, backgroundColor: '#5AB2FF' },
  wxTick: { color: C.sub, fontSize: 11 },
  wxArrive: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  mapWrap: { height: '36%', backgroundColor: '#131A24' },
  back: { position: 'absolute', left: 16, width: 44, height: 44, borderRadius: 22, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' },
  pin: { width: 28, height: 28, borderRadius: 14, borderWidth: 3, borderColor: C.bg, alignItems: 'center', justifyContent: 'center' },
  sheet: { flex: 1, marginTop: -24, backgroundColor: C.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28 },
  kicker: { color: C.blue, fontSize: 13, fontWeight: '600', letterSpacing: 0.8, textTransform: 'uppercase' },
  title: { color: C.text, fontSize: 28, fontWeight: '700' },
  sub: { color: C.sub, fontSize: 14 },
  eta: { color: C.text, fontSize: 28, fontWeight: '700' },
  info: { flex: 1, backgroundColor: C.card, borderRadius: 14, padding: 10, gap: 2 },
  segment: { flexDirection: 'row', gap: 4, padding: 3, borderRadius: 12, backgroundColor: C.bg },
  segItem: { flex: 1, paddingVertical: 9, borderRadius: 9, alignItems: 'center' },
  segText: { color: C.sub, fontSize: 14, fontWeight: '600' },
  start: { height: 56, borderRadius: 16, backgroundColor: C.blue, alignItems: 'center', justifyContent: 'center' },
  driveTop: { position: 'absolute', left: 16, right: 16, gap: 8 },
  driveCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 20, backgroundColor: C.bg },
  driveSmall: { color: C.sub, fontSize: 13, fontWeight: '600' },
  driveBig: { color: C.text, fontSize: 24, fontWeight: '700' },
  badge: { color: '#3A2A17', fontSize: 12, fontWeight: '700', paddingHorizontal: 9, paddingVertical: 5, borderRadius: 999, overflow: 'hidden' },
  textChip: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingHorizontal: 12, borderRadius: 17, backgroundColor: C.bg },
  drivePanel: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: C.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 16, paddingHorizontal: 20, gap: 14 },
  alertCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16, backgroundColor: '#33240F' },
  driveBtn: { flex: 1, height: 64, borderRadius: 16, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center', gap: 4 },
  driveBtnText: { color: C.text, fontSize: 13, fontWeight: '600' },
  doneBtn: { height: 56, borderRadius: 16, backgroundColor: '#5FD47E', alignItems: 'center', justifyContent: 'center' },
  recenter: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 44,
    paddingHorizontal: 16,
    borderRadius: 22,
    backgroundColor: C.bg,
  },
});

/** The part of the route still ahead of you: from the route point nearest you to the end. */
function remainingRoute(coords: LatLng[], here: LatLng | null): LatLng[] {
  if (!here || coords.length < 2) return coords;
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < coords.length; i++) {
    const d = (coords[i].latitude - here.latitude) ** 2 + (coords[i].longitude - here.longitude) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return [here, ...coords.slice(best + 1)];
}

/** Compass direction (0 = north) from a to b, in degrees. */
function bearing(a: LatLng, b: LatLng): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const y = Math.sin(toRad(b.longitude - a.longitude)) * Math.cos(toRad(b.latitude));
  const x =
    Math.cos(toRad(a.latitude)) * Math.sin(toRad(b.latitude)) -
    Math.sin(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.cos(toRad(b.longitude - a.longitude));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/** The direction your route heads from the point nearest you, looking about 60 m ahead. */
function routeBearing(coords: LatLng[], here: LatLng): number | null {
  if (coords.length < 2) return null;
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < coords.length; i++) {
    const d = (coords[i].latitude - here.latitude) ** 2 + (coords[i].longitude - here.longitude) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  for (let j = best + 1; j < coords.length; j++) {
    if (milesBetween(coords[best], coords[j]) * 1609.34 >= 60) return bearing(coords[best], coords[j]);
  }
  return best < coords.length - 1 ? bearing(coords[best], coords[coords.length - 1]) : null;
}
