import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Image, Linking, PanResponder, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getDriveRoute, getWeather, isMusicAvailable, Weather } from '../../modules/commute-route';
import { MiniPlayer } from '../components/NowPlaying';
import { useMusic } from '../music';
import { ensureCoords } from '../actions';
import { ALERT_STYLE, getNearbyAlerts, minutesAgo, RoadAlert, sortByDistance } from '../alerts';
import { Card, Divider, SectionLabel, s as ui } from '../components/ui';
import { formatDuration, getHere, milesBetween } from '../geo';
import { useSettings } from '../storage';
import { C, ICONS } from '../theme';
import type { LatLng, Place } from '../types';
import { isWarning, weatherLine } from '../weather';
import * as haptic from '../haptics';

type Props = {
  /** Height of the tab bar under this screen. */
  bottomInset: number;
  onStart: (place: Place) => void;
  onWeather: (current: Weather | null) => void;
  onSearch: () => void;
  onSetup: () => void;
  onAddPlace: () => void;
  onMusic: () => void;
  /** This page is the one on screen (nothing on top of it). */
  active: boolean;
  /** The map was opened full screen (true) or closed (false). Page swiping pauses while it's open. */
  onMapOpen: (open: boolean) => void;
};

/** How much of the sheet shows while the map is open: the handle and the search bar. */
const PEEK = 92;

const FALLBACK = { latitude: 41.13, longitude: -73.79 };
const ZOOM = { latitudeDelta: 0.12, longitudeDelta: 0.12 };

export default function HomeScreen({ bottomInset, onStart, onWeather, onSearch, onSetup, onAddPlace, onMusic, active, onMapOpen }: Props) {
  const { settings, update } = useSettings();
  const insets = useSafeAreaInsets();
  const mapRef = useRef<MapView>(null);
  const mapReady = useRef(false);
  const centered = useRef(false);
  const pendingCenter = useRef<LatLng | null>(null);

  // Center on you. If the map isn't ready yet, do it as soon as it is.
  const centerOn = (p: LatLng, ms = 600) => {
    if (mapReady.current) mapRef.current?.animateToRegion({ ...p, ...ZOOM }, ms);
    else pendingCenter.current = p;
  };

  const music = useMusic(active && isMusicAvailable);

  // The map stays still and just shows the area. Tap it to open it full screen and move around;
  // swipe the sheet back up (or tap its handle) to bring your places back.
  const [mapOpen, setMapOpen] = useState(false);
  const [sheetH, setSheetH] = useState(420);
  const sheetHRef = useRef(420);
  // How far the sheet is slid down: 0 = full, (sheet height − PEEK) = just the search bar.
  const slide = useRef(new Animated.Value(0)).current;
  const openRef = useRef(false);
  const closedY = () => Math.max(0, sheetHRef.current - PEEK);

  /** Slides the sheet with a spring, then re-centers on you in the part of the map you can see. */
  const openMap = (open: boolean, velocity = 0) => {
    if (open !== openRef.current) haptic.tap();
    openRef.current = open;
    Animated.spring(slide, {
      toValue: open ? closedY() : 0,
      velocity,
      damping: 22,
      stiffness: 220,
      mass: 0.9,
      useNativeDriver: true,
    }).start();
    setMapOpen(open);
    onMapOpenRef.current(open);
    // The map's padding changes with the sheet; wait for it, then center on you so your dot
    // lands in the open area instead of behind the sheet.
    setTimeout(() => hereRef.current && centerOn(hereRef.current, 500), 60);
  };
  const onMapOpenRef = useRef(onMapOpen);
  onMapOpenRef.current = onMapOpen;
  const openMapRef = useRef(openMap);
  openMapRef.current = openMap;

  // Drag the sheet: it follows your finger, then settles open or closed (a flick counts too).
  const sheetPan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 6 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderGrant: () => slide.stopAnimation(),
      onPanResponderMove: (_, g) => {
        const start = openRef.current ? closedY() : 0;
        slide.setValue(Math.max(0, Math.min(closedY(), start + g.dy)));
      },
      onPanResponderRelease: (_, g) => {
        const start = openRef.current ? closedY() : 0;
        const y = start + g.dy;
        const open = g.vy > 0.5 ? true : g.vy < -0.5 ? false : y > closedY() / 2;
        openMapRef.current(open, g.vy);
      },
      onPanResponderTerminate: () => openMapRef.current(openRef.current),
    }),
  ).current;

  const [here, setHere] = useState<LatLng | null>(null);
  const hereRef = useRef<LatLng | null>(null);
  hereRef.current = here;
  const [etas, setEtas] = useState<Record<string, number | null>>({});
  const [weather, setWeather] = useState<Weather | null>(null);
  const [alerts, setAlerts] = useState<RoadAlert[]>([]);
  const [alertsOn, setAlertsOn] = useState(false);

  // Where am I? Then weather, alerts and drive times to each saved place.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const me = await getHere();
      if (cancelled || !me) return;
      setHere(me);
      if (!centered.current) {
        centered.current = true;
        centerOn(me);
      }
      getWeather(me).then((w) => !cancelled && setWeather(w));
      for (const p of settings.places) {
        const dest = await ensureCoords(p, update, me);
        if (cancelled || !dest) {
          if (!cancelled) setEtas((e) => ({ ...e, [p.id]: null }));
          continue;
        }
        // Apple sometimes refuses one request when several go out at once; try twice.
        let route = await getDriveRoute(me, dest);
        if (!route && !cancelled) {
          await new Promise((r) => setTimeout(r, 1200));
          route = await getDriveRoute(me, dest);
        }
        if (!cancelled) setEtas((e) => ({ ...e, [p.id]: route ? route.seconds : null }));
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.places.map((p) => `${p.id}:${p.address}`).join('|')]);

  useEffect(() => {
    getNearbyAlerts(settings.alertsSource, here).then((r) => {
      setAlertsOn(r.connected);
      setAlerts(sortByDistance(r.alerts, here));
    });
  }, [settings.alertsSource, here]);

  const recenter = async () => {
    if (here) centerOn(here, 400);
    const me = await getHere();
    if (me) {
      setHere(me);
      centerOn(me, 400);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <MapView
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        showsTraffic
        showsUserLocation
        showsCompass={false}
        scrollEnabled={mapOpen}
        zoomEnabled={mapOpen}
        rotateEnabled={false}
        pitchEnabled={false}
        userInterfaceStyle="dark"
        initialRegion={{ ...FALLBACK, ...ZOOM }}
        onMapReady={() => {
          mapReady.current = true;
          if (pendingCenter.current) centerOn(pendingCenter.current, 0);
        }}
        onUserLocationChange={(e) => {
          const c = e.nativeEvent.coordinate;
          if (!centered.current && c) {
            centered.current = true;
            centerOn({ latitude: c.latitude, longitude: c.longitude });
          }
        }}
        mapPadding={{ top: 0, right: 0, bottom: (mapOpen ? PEEK : sheetH) + bottomInset, left: 0 }}
      >
        {alerts.map((a) => {
          const st = ALERT_STYLE[a.kind];
          return (
            <Marker key={a.id} coordinate={a} title={a.title} description={`${a.road} · ${a.source}`}>
              <View style={[s.pin, { backgroundColor: st.color }]}>
                <Ionicons name={st.icon as any} size={15} color={C.bg} />
              </View>
            </Marker>
          );
        })}
      </MapView>

      {/* Still map: a tap opens it. Sideways swipes pass through to change pages. */}
      {!mapOpen ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open the map"
          onPress={() => openMap(true)}
          style={[StyleSheet.absoluteFill, { bottom: sheetH + bottomInset }]}
        />
      ) : null}

      {/* Top bar: weather on the left, setup + recenter on the right */}
      <View style={[s.topBar, { top: insets.top + 8 }]} pointerEvents="box-none">
        {weather ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              haptic.tap();
              onWeather(weather);
            }}
            style={[s.pill, isWarning(weather) && { borderWidth: 1, borderColor: '#7FD3FF' }]}
          >
            <Ionicons name={isWarning(weather) ? 'snow-outline' : 'partly-sunny-outline'} size={18} color="#7FD3FF" />
            <Text style={s.temp}>{Math.round(weather.temperatureF)}°</Text>
            <Text style={s.pillText} numberOfLines={1}>
              {weatherLine(weather)}
            </Text>
          </Pressable>
        ) : (
          <View />
        )}
        <View style={s.btnStack}>
          <Pressable accessibilityRole="button" accessibilityLabel="Setup" onPress={onSetup} style={s.mapBtn}>
            <Ionicons name="settings-outline" size={20} color={C.text} />
          </Pressable>
          <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: C.line, marginHorizontal: 8 }} />
          <Pressable accessibilityRole="button" accessibilityLabel="Center on my location" onPress={recenter} style={s.mapBtn}>
            <Ionicons name="navigate" size={18} color={C.blue} />
          </Pressable>
        </View>
      </View>

      {/* Bottom sheet */}
      <Animated.View
        style={[s.sheet, { bottom: bottomInset, paddingBottom: 12, transform: [{ translateY: slide }] }]}
        onLayout={(e) => {
          const h = Math.round(e.nativeEvent.layout.height);
          sheetHRef.current = h;
          setSheetH(h);
        }}
      >
        <View {...sheetPan.panHandlers}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={mapOpen ? 'Show your places' : 'Open the map'}
            onPress={() => openMap(!mapOpen)}
            hitSlop={10}
            style={{ alignSelf: 'stretch', alignItems: 'center', paddingBottom: 8 }}
          >
            <View style={[s.grabber, { marginBottom: 4 }]} />
          </Pressable>
          <Pressable accessibilityRole="search" onPress={() => { haptic.tap(); onSearch(); }} style={s.search}>
            <Ionicons name="search" size={20} color={C.sub} />
            <Text style={{ color: C.sub, fontSize: 17 }}>Where to?</Text>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={{ gap: 16, paddingTop: 16, paddingBottom: 8 }} showsVerticalScrollIndicator={false}>

          <View style={{ gap: 10 }}>
            <SectionLabel>Your places</SectionLabel>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 18, paddingHorizontal: 4 }}>
              {settings.places.map((p) => {
                const i = ICONS[p.icon] ?? ICONS.pin;
                return (
                  <Pressable key={p.id} accessibilityRole="button" onPress={() => { haptic.tap(); onStart(p); }} style={s.place}>
                    <View style={[s.placeCircle, { backgroundColor: i.color }]}>
                      <Ionicons name={i.name as any} size={26} color={C.bg} />
                    </View>
                    <Text style={s.placeName} numberOfLines={1}>{p.name}</Text>
                    <Text style={s.placeEta}>{formatDuration(etas[p.id])}</Text>
                  </Pressable>
                );
              })}
              <Pressable accessibilityRole="button" onPress={() => { haptic.tap(); onAddPlace(); }} style={s.place}>
                <View style={[s.placeCircle, { backgroundColor: C.card }]}>
                  <Ionicons name="add" size={26} color={C.sub} />
                </View>
                <Text style={[s.placeName, { color: C.faint }]}>Add</Text>
              </Pressable>
            </ScrollView>
          </View>

          {isMusicAvailable ? (
            <View style={{ gap: 8 }}>
              <SectionLabel>Music</SectionLabel>
              <MiniPlayer
                state={music.state}
                playlist={settings.playlistName}
                onControl={music.control}
                onStart={() => music.play(settings.playlistName)}
                onOpen={onMusic}
              />
            </View>
          ) : null}

          <View style={{ gap: 8 }}>
            <SectionLabel>Alerts near you</SectionLabel>
            <Card>
              {!alertsOn ? (
                <View style={ui.row}>
                  <Ionicons name="time-outline" size={22} color={C.sub} />
                  <View style={{ flex: 1 }}>
                    <Text style={ui.rowText}>511NY alerts coming soon</Text>
                    <Text style={ui.rowSub}>Turn on sample alerts in Setup to preview</Text>
                  </View>
                </View>
              ) : alerts.length === 0 ? (
                <View style={ui.row}>
                  <Ionicons name="checkmark-circle" size={22} color={C.green} />
                  <Text style={ui.rowText}>No alerts near you</Text>
                </View>
              ) : (
                alerts.slice(0, 4).map((a, idx) => {
                  const st = ALERT_STYLE[a.kind];
                  const miles = here ? milesBetween(here, a) : null;
                  return (
                    <View key={a.id}>
                      {idx > 0 ? <Divider /> : null}
                      <Pressable
                        onPress={() => mapRef.current?.animateToRegion({ latitude: a.latitude, longitude: a.longitude, latitudeDelta: 0.03, longitudeDelta: 0.03 }, 500)}
                        style={ui.row}
                      >
                        <View style={[s.alertIcon, { backgroundColor: st.deep }]}>
                          <Ionicons name={st.icon as any} size={17} color={st.color} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={[ui.rowText, { fontSize: 15 }]}>{a.title}</Text>
                          <Text style={ui.rowSub}>
                            {a.road}
                            {miles != null ? ` · ${miles.toFixed(1)} mi` : ''} · {a.source} · {minutesAgo(a.updatedAt)}
                          </Text>
                        </View>
                      </Pressable>
                    </View>
                  );
                })
              )}
            </Card>
          </View>

          {weather?.attributionLogo ? (
            <Pressable
              onPress={() => weather.attributionUrl && Linking.openURL(weather.attributionUrl)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'center' }}
            >
              <Image source={{ uri: weather.attributionLogo }} style={{ width: 80, height: 14 }} resizeMode="contain" />
              <Text style={{ color: C.sub, fontSize: 11, textDecorationLine: 'underline' }}>Data sources</Text>
            </Pressable>
          ) : null}
        </ScrollView>
      </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  topBar: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 },
  pill: { flexShrink: 1, height: 44, paddingHorizontal: 14, borderRadius: 22, backgroundColor: C.bg, flexDirection: 'row', alignItems: 'center', gap: 8 },
  temp: { color: C.text, fontSize: 15, fontWeight: '600' },
  pillText: { color: '#BFE9FF', fontSize: 13, flexShrink: 1 },
  btnStack: { borderRadius: 14, backgroundColor: C.bg },
  mapBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  pin: { width: 30, height: 30, borderRadius: 15, borderWidth: 3, borderColor: C.bg, alignItems: 'center', justifyContent: 'center' },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '56%',
    backgroundColor: C.bg,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  grabber: { width: 40, height: 5, borderRadius: 3, backgroundColor: '#39414D', alignSelf: 'center', marginBottom: 12 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 48, paddingHorizontal: 14, borderRadius: 14, backgroundColor: C.card },
  place: { alignItems: 'center', gap: 6, width: 64 },
  placeCircle: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  placeName: { color: C.text, fontSize: 14, fontWeight: '600' },
  placeEta: { color: C.sub, fontSize: 12, marginTop: -4 },
  alertIcon: { width: 32, height: 32, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
});
