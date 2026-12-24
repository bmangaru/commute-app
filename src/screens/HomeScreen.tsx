import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import { ActionSheetIOS, Alert, Image, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { interpolate, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import MapView, { Marker } from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getDriveRoute, getWeather, isMusicAvailable, musicAuthorize, showPlaceCard, Weather } from '../../modules/commute-route';
import { MiniPlayer } from '../components/NowPlaying';
import { useMusic } from '../music';
import { ensureCoords } from '../actions';
import { ALERT_STYLE, getNearbyAlerts, minutesAgo, RoadAlert, sortByDistance } from '../alerts';
import { Card, Divider, PlaceGlyph, SectionLabel, s as ui } from '../components/ui';
import { formatDuration, getHere, milesBetween } from '../geo';
import { newId, useSettings } from '../storage';
import { C, ICONS } from '../theme';
import type { LatLng, Place } from '../types';
import { isWarning, weatherLine } from '../weather';
import * as haptic from '../haptics';
import { FLICK, glideMs, rowIn, rowMove, rowOut, timing } from '../motion';

type Props = {
  /** Height of the tab bar under this screen. */
  bottomInset: number;
  onStart: (place: Place) => void;
  onWeather: (current: Weather | null) => void;
  onSearch: () => void;
  onSetup: () => void;
  onAddPlace: () => void;
  /** Open a saved place in the editor. */
  onEditPlace: (placeId: string) => void;
  onMusic: () => void;
  /** This page is the one on screen (nothing on top of it). */
  active: boolean;
  /** The map was opened full screen (true) or closed (false). Page swiping pauses while it's open. */
  onMapOpen: (open: boolean) => void;
  /** Drive is the tab you're on. Leaving it closes the open map, so you come back to your places. */
  onPage: boolean;
};

/** How much of the sheet shows while the map is open: the handle and the search bar. */
const PEEK = 92;

const FALLBACK = { latitude: 41.13, longitude: -73.79 };
const ZOOM = { latitudeDelta: 0.12, longitudeDelta: 0.12 };

export default function HomeScreen({ bottomInset, onStart, onWeather, onSearch, onSetup, onAddPlace, onEditPlace, onMusic, active, onMapOpen, onPage }: Props) {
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
  // The sheet glides on iOS's animation thread and never moves the map: your dot sits in the
  // top part of the map, where it shows whether the sheet is up or down.
  const [mapOpen, setMapOpen] = useState(false);
  const [sheetH, setSheetH] = useState(420);
  // How far the sheet is slid down: 0 = full, `closedY` = just the handle and search bar.
  const slide = useSharedValue(0);
  const closedY = useSharedValue(420 - PEEK);
  const dragStart = useSharedValue(0);
  const openRef = useRef(false);

  const onMapOpenRef = useRef(onMapOpen);
  onMapOpenRef.current = onMapOpen;
  /** The sheet settled open or closed. */
  const settled = (open: boolean, quiet = false) => {
    if (open !== openRef.current && !quiet) haptic.tap();
    openRef.current = open;
    setMapOpen(open);
    onMapOpenRef.current(open);
  };

  /** Glide the sheet down (map open) or up (your places). */
  const openMap = (open: boolean) => {
    const to = open ? closedY.value : 0;
    slide.value = withTiming(to, timing(glideMs(to - slide.value, 0) || 1));
    settled(open);
  };

  // Drag the sheet: it follows your finger exactly, then glides open or closed (a flick counts too).
  const sheetPan = Gesture.Pan()
    .activeOffsetY([-6, 6])
    .failOffsetX([-12, 12])
    .onStart(() => {
      dragStart.value = slide.value;
    })
    .onUpdate((e) => {
      slide.value = Math.max(0, Math.min(closedY.value, dragStart.value + e.translationY));
    })
    .onEnd((e) => {
      const v = e.velocityY;
      const open = v > FLICK ? true : v < -FLICK ? false : slide.value > closedY.value / 2;
      const to = open ? closedY.value : 0;
      slide.value = withTiming(to, timing(glideMs(to - slide.value, v) || 1));
      runOnJS(settled)(open);
    });

  // You left Drive with the map open: once Drive has slid off screen, put the sheet back up.
  useEffect(() => {
    if (onPage || !openRef.current) return;
    const t = setTimeout(() => {
      slide.value = 0;
      settled(false, true);
    }, 450);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onPage]);

  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: slide.value }] }));
  // Your places fade as the sheet goes down, and come back as it rises.
  const bodyStyle = useAnimatedStyle(() => ({
    opacity: interpolate(slide.value, [0, closedY.value * 0.6], [1, 0], 'clamp'),
  }));
  // The map is a touch darker behind the sheet, and clears as you open it.
  const dimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(slide.value, [0, closedY.value], [0.15, 0], 'clamp'),
  }));

  const [here, setHere] = useState<LatLng | null>(null);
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

  const [screenH, setScreenH] = useState(0);
  /**
   * The blue arrow: put your dot dead center in the part of the map you can see, keeping your zoom.
   * Sheet up: the middle of the map above the sheet. Sheet down: the middle of the open map
   * (above the "Where to?" bar). The map's padding always leaves room for the full sheet, so with
   * the sheet down the camera aims a little north of you to land your dot in the middle.
   */
  const centerVisible = async (p: LatLng) => {
    const map = mapRef.current;
    if (!map || !mapReady.current) return centerOn(p, 400);
    let center = p;
    if (openRef.current && screenH > 0) {
      const padded = sheetH + bottomInset;
      const open = PEEK + bottomInset;
      const shiftPx = (padded - open) / 2;
      try {
        const b = await map.getMapBoundaries();
        const degPerPx = (b.northEast.latitude - b.southWest.latitude) / screenH;
        center = { latitude: p.latitude + shiftPx * degPerPx, longitude: p.longitude };
      } catch {
        // keep the plain center
      }
    }
    map.animateCamera({ center }, { duration: 400 });
  };

  const recenter = async () => {
    haptic.tap();
    if (here) centerVisible(here);
    const me = await getHere();
    if (me) {
      setHere(me);
      centerVisible(me);
    }
  };

  /** A place's menu (hold its circle, or tap its pin): start a trip, edit, delete. */
  const placeMenu = (p: Place, withTrip: boolean) => {
    haptic.thud();
    const at = settings.places.findIndex((x) => x.id === p.id);
    const options = [
      ...(withTrip ? [`Start trip to ${p.name}`] : []),
      // No "Move left" for the first place, no "Move right" for the last.
      ...(at > 0 ? ['Move left'] : []),
      ...(at >= 0 && at < settings.places.length - 1 ? ['Move right'] : []),
      `Edit ${p.name}`,
      `Delete ${p.name}`,
      'Cancel',
    ];
    ActionSheetIOS.showActionSheetWithOptions(
      { title: p.name, options, destructiveButtonIndex: options.length - 2, cancelButtonIndex: options.length - 1, userInterfaceStyle: 'dark' },
      (i) => {
        const pick = options[i];
        if (pick.startsWith('Start trip')) onStart(p);
        else if (pick === 'Move left') movePlace(p.id, -1);
        else if (pick === 'Move right') movePlace(p.id, 1);
        else if (pick.startsWith('Edit')) onEditPlace(p.id);
        else if (pick.startsWith('Delete')) confirmDelete(p);
      },
    );
  };

  /** Swap a place with its neighbor; the circles slide into place (layout={rowMove}). */
  const movePlace = (id: string, by: number) =>
    update((st) => {
      const i = st.places.findIndex((x) => x.id === id);
      const j = i + by;
      if (i < 0 || j < 0 || j >= st.places.length) return st;
      haptic.tap();
      const places = [...st.places];
      [places[i], places[j]] = [places[j], places[i]];
      return { ...st, places };
    });

  const confirmDelete = (p: Place) => {
    if (settings.places.length <= 1) {
      Alert.alert('Keep at least one place', 'Add another place first, then you can delete this one.');
      return;
    }
    Alert.alert(`Delete ${p.name}?`, 'It comes off Your places and the map.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          haptic.thud();
          update((st) => ({ ...st, places: st.places.filter((x) => x.id !== p.id) }));
        },
      },
    ]);
  };

  /** Tapped one of Apple's store / place icons on the map: its place card. */
  const openPoi = async (poi: { name?: string; coordinate?: LatLng }) => {
    if (!poi?.coordinate) return;
    haptic.tap();
    const name = (poi.name ?? '').split('\n')[0];
    const f = { name, address: '', latitude: poi.coordinate.latitude, longitude: poi.coordinate.longitude };
    const action = await showPlaceCard(f);
    const place: Place = { id: newId(), name, address: name, latitude: f.latitude, longitude: f.longitude, icon: 'pin' };
    if (action === 'trip') onStart(place);
    else if (action === 'save') {
      haptic.success();
      update((st) => ({ ...st, places: [...st.places, { ...place, icon: 'cart' }] }));
    }
  };

  // Where Apple's "Maps · Legal" label sits: bottom left, just above the sheet (it rides with it).
  const legalBottom = (mapOpen ? PEEK : sheetH) + bottomInset + 6;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }} onLayout={(e) => setScreenH(Math.round(e.nativeEvent.layout.height))}>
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
        // Always the same, so the map never jumps when the sheet moves.
        mapPadding={{ top: 0, right: 0, bottom: sheetH + bottomInset, left: 0 }}
        // Moves only Apple's label, not the map.
        legalLabelInsets={{ top: 0, right: 0, bottom: legalBottom, left: 14 }}
        // Zoomed in, Apple's own store / gas / park icons show; tapping one opens its place card.
        showsPointsOfInterests
        onPoiClick={(e) => openPoi(e.nativeEvent)}
      >
        {/* Your places, always on the map in their own colors. Tap one to start a trip. */}
        {settings.places.map((p) => {
          if (p.latitude == null || p.longitude == null) return null;
          const i = ICONS[p.icon] ?? ICONS.pin;
          return (
            <Marker
              key={`place-${p.id}`}
              coordinate={{ latitude: p.latitude, longitude: p.longitude }}
              // Tap a pin for its menu: start a trip, edit or delete.
              onPress={() => placeMenu(p, true)}
              tracksViewChanges={false}
              // The pin's tip is the exact spot, so it stands above your blue dot instead of under it.
              anchor={{ x: 0.5, y: 1 }}
              centerOffset={{ x: 0, y: -13 }}
            >
              <View style={s.teardropBox}>
                <View style={[s.teardrop, { backgroundColor: i.color }]}>
                  <View style={{ transform: [{ rotate: '-45deg' }] }}>
                    <PlaceGlyph icon={p.icon} size={12} color={C.bg} />
                  </View>
                </View>
              </View>
            </Marker>
          );
        })}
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

      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#000' }, dimStyle]} />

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
        style={[s.sheet, { bottom: bottomInset, paddingBottom: 12 }, sheetStyle]}
        onLayout={(e) => {
          const h = Math.round(e.nativeEvent.layout.height);
          closedY.value = Math.max(0, h - PEEK);
          if (openRef.current) slide.value = closedY.value;
          setSheetH(h);
        }}
      >
        <GestureDetector gesture={sheetPan}>
        <View>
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
        </GestureDetector>
        <Animated.View style={[{ flex: 1 }, bodyStyle]}>
        <ScrollView contentContainerStyle={{ gap: 16, paddingTop: 16, paddingBottom: 8 }} showsVerticalScrollIndicator={false}>

          <View style={{ gap: 10 }}>
            <SectionLabel>Your places</SectionLabel>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 18, paddingHorizontal: 4 }}>
              {settings.places.map((p) => {
                const i = ICONS[p.icon] ?? ICONS.pin;
                return (
                  <Animated.View key={p.id} entering={rowIn} exiting={rowOut} layout={rowMove}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityHint="Hold to edit or delete"
                    onPress={() => { haptic.tap(); onStart(p); }}
                    onLongPress={() => placeMenu(p, false)}
                    delayLongPress={350}
                    style={s.place}
                  >
                    <View style={[s.placeCircle, { backgroundColor: i.color }]}>
                      <PlaceGlyph icon={p.icon} size={26} color={C.bg} />
                    </View>
                    <Text style={s.placeName} numberOfLines={1}>{p.name}</Text>
                    <Text style={s.placeEta}>{formatDuration(etas[p.id])}</Text>
                  </Pressable>
                  </Animated.View>
                );
              })}
              <Animated.View layout={rowMove}>
              <Pressable accessibilityRole="button" onPress={() => { haptic.tap(); onAddPlace(); }} style={s.place}>
                <View style={[s.placeCircle, { backgroundColor: C.card }]}>
                  <Ionicons name="add" size={26} color={C.sub} />
                </View>
                <Text style={[s.placeName, { color: C.faint }]}>Add</Text>
              </Pressable>
              </Animated.View>
            </ScrollView>
          </View>

          {isMusicAvailable ? (
            <View style={{ gap: 8 }}>
              <SectionLabel>Music</SectionLabel>
              <MiniPlayer
                state={music.state}
                playlist={settings.playlistName}
                onControl={music.control}
                // Asks for Apple Music access the first time (Start no longer does it).
                onStart={async () => {
                  if ((await musicAuthorize()) === 'authorized') music.play(settings.playlistName);
                }}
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
                    <Animated.View key={a.id} entering={rowIn} exiting={rowOut} layout={rowMove}>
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
                    </Animated.View>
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
  // A small teardrop: a square with one sharp corner, turned so the corner points down.
  teardropBox: { width: 28, height: 26, alignItems: 'center' },
  teardrop: {
    width: 20,
    height: 20,
    marginTop: 2,
    borderTopLeftRadius: 10,
    borderTopRightRadius: 10,
    borderBottomLeftRadius: 10,
    borderBottomRightRadius: 2,
    transform: [{ rotate: '45deg' }],
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: C.bg,
  },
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
