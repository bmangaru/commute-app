import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DriveRoute, getDriveRoute } from '../../modules/commute-route';
import { ensureCoords, navAppName, navigationUrl, openUrl, sendCheckIn } from '../actions';
import { Button, Card } from '../components/ui';
import { coordsOf, formatDuration, getHere, milesBetween } from '../geo';
import { useSettings } from '../storage';
import { C } from '../theme';
import type { LatLng, Place } from '../types';

type StepKey = 'where' | 'text' | 'music' | 'nav';
type StepState = 'waiting' | 'working' | 'done' | 'skipped' | 'failed';
type Step = { state: StepState; title: string; detail?: string; bubble?: string };

const DEFAULT_REGION = { latitude: 41.13, longitude: -73.79, latitudeDelta: 0.3, longitudeDelta: 0.3 };

export default function TripScreen({ place: start, onDone }: { place: Place; onDone: () => void }) {
  const { settings, update } = useSettings();
  // Saved places pick up any edits; searched places are used as given.
  const place: Place | undefined = settings.places.find((p) => p.id === start.id) ?? start;
  const nav = navAppName(settings.navApp);

  const [route, setRoute] = useState<DriveRoute | null>(null);
  const [here, setHere] = useState<LatLng | null>(null);
  const [dest, setDest] = useState<LatLng | null>(place ? coordsOf(place) : null);
  const [steps, setSteps] = useState<Record<StepKey, Step>>({
    where: { state: 'working', title: 'Checking where you are' },
    text: { state: 'waiting', title: 'Check-in text' },
    music: { state: 'waiting', title: 'Music' },
    nav: { state: 'waiting', title: `Directions in ${nav}` },
  });
  const set = (k: StepKey, v: Partial<Step>) => setSteps((s) => ({ ...s, [k]: { ...s[k], ...v } }));

  const mapRef = useRef<MapView>(null);
  const waitingForReturn = useRef(false);
  const leftApp = useRef(false);
  const started = useRef(false);

  const openNav = async () => {
    if (!place) return;
    const ok = await openUrl(navigationUrl(place, settings.navApp));
    set('nav', ok ? { state: 'done', title: 'Navigating', detail: `Directions open in ${nav}` } : { state: 'failed', detail: `Couldn't open ${nav}` });
  };

  // After the music app opens, finish the trip (open directions) when you come back.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (!waitingForReturn.current) return;
      if (next === 'background') leftApp.current = true;
      if (next === 'active' && leftApp.current) {
        waitingForReturn.current = false;
        openNav();
      }
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!place || started.current) return;
    started.current = true;
    (async () => {
      // 1. Where are we, and where are we going?
      const me = await getHere();
      setHere(me);
      const to = await ensureCoords(place, update);
      setDest(to);
      set('where', me ? { state: 'done', title: 'Got your location' } : { state: 'failed', title: 'Location is off', detail: 'Turn on Location for Commute in Settings' });
      if (me && to) getDriveRoute(me, to).then(setRoute);

      // 2. Check-in text (same rule as the Shortcut: only if you're starting near the right place).
      const names = settings.contacts.map((c) => c.name).filter(Boolean).join(' & ') || 'your contacts';
      if (!settings.textOn) {
        set('text', { state: 'skipped', title: 'Check-in text off' });
      } else if (!place.message.trim()) {
        set('text', { state: 'skipped', title: 'No check-in text for this place' });
      } else {
        let allowed = true;
        let why = '';
        const origin = place.onlyIfNearId ? settings.places.find((p) => p.id === place.onlyIfNearId) : undefined;
        if (origin) {
          const oc = await ensureCoords(origin, update);
          if (!me || !oc) {
            allowed = false;
            why = `Couldn't tell if you're at ${origin.name}`;
          } else {
            const miles = milesBetween(me, oc);
            allowed = miles <= settings.radiusMiles;
            why = allowed
              ? `You were within ${settings.radiusMiles} mi of ${origin.name}`
              : `You're ${miles.toFixed(1)} mi from ${origin.name}, so no text`;
          }
        }
        if (!allowed) {
          set('text', { state: 'skipped', title: `Didn't text ${names}`, detail: why });
        } else {
          set('text', { state: 'working', title: `Texting ${names}` });
          const r = await sendCheckIn(settings.contacts, place.message);
          if (r === 'sent') set('text', { state: 'done', title: `Texted ${names}`, bubble: place.message, detail: why || undefined });
          else if (r === 'cancelled') set('text', { state: 'skipped', title: 'Text cancelled' });
          else if (r === 'no-contacts') set('text', { state: 'failed', title: 'No phone numbers yet', detail: 'Add them in Setup' });
          else set('text', { state: 'failed', title: "This phone can't send texts" });
        }
      }

      // 3. Music, then 4. directions.
      if (settings.musicOn && settings.musicUrl.trim()) {
        const ok = await openUrl(settings.musicUrl);
        if (ok) {
          set('music', { state: 'done', title: 'Music started', detail: `Come back here and ${nav} opens` });
          waitingForReturn.current = true;
          set('nav', { state: 'working' });
          return;
        }
        set('music', { state: 'failed', title: "Couldn't open your music link" });
      } else {
        set('music', { state: 'skipped', title: settings.musicOn ? 'No music link set' : 'Music off' });
      }
      await openNav();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Zoom the map to fit the route (or the two ends) once we have them.
  useEffect(() => {
    const pts = route?.coordinates?.length ? route.coordinates : [here, dest].filter(Boolean) as LatLng[];
    if (pts.length > 1) {
      mapRef.current?.fitToCoordinates(pts, { edgePadding: { top: 120, right: 50, bottom: 70, left: 50 }, animated: true });
    }
  }, [route, here, dest]);

  const mins = route ? Math.max(1, Math.round(route.seconds / 60)) : null;

  if (!place) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: C.bg, padding: 20, gap: 16 }}>
        <Text style={{ color: C.text, fontSize: 18 }}>That place was deleted.</Text>
        <Button label="Back" onPress={onDone} />
      </SafeAreaView>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={st.mapWrap}>
        <MapView
          ref={mapRef}
          style={StyleSheet.absoluteFill}
          showsTraffic
          showsUserLocation
          userInterfaceStyle="dark"
          initialRegion={dest ? { ...dest, latitudeDelta: 0.15, longitudeDelta: 0.15 } : DEFAULT_REGION}
        >
          {route ? <Polyline coordinates={route.coordinates} strokeColor={C.blue} strokeWidth={5} /> : null}
          {dest ? <Marker coordinate={dest} title={place.name} pinColor={C.blue} /> : null}
        </MapView>
        <SafeAreaView edges={['top']} style={st.mapTop} pointerEvents="box-none">
          <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onDone} style={st.back}>
            <Ionicons name="chevron-back" size={20} color={C.text} />
          </Pressable>
          <View style={st.trafficChip}>
            <View style={{ flexDirection: 'row', gap: 3 }}>
              <View style={[st.dot, { backgroundColor: C.green }]} />
              <View style={[st.dot, { backgroundColor: '#FFD60A' }]} />
              <View style={[st.dot, { backgroundColor: '#FF453A' }]} />
            </View>
            <Text style={{ color: C.text, fontSize: 13, fontWeight: '600' }}>Live traffic</Text>
          </View>
        </SafeAreaView>
      </View>

      <ScrollView style={st.sheet} contentContainerStyle={{ padding: 20, gap: 18, paddingBottom: 40 }}>
        <View style={st.headRow}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={st.kicker}>Heading to {place.name.toLowerCase()}</Text>
            <Text style={st.title} numberOfLines={1}>{place.name}</Text>
            <Text style={st.addr} numberOfLines={1}>{place.address}</Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={st.eta}>{mins == null ? '—' : mins < 60 ? String(mins) : formatDuration(route?.seconds)}</Text>
            <Text style={st.addr}>{mins != null && mins < 60 ? 'min' : ''}</Text>
          </View>
        </View>

        <Card style={{ paddingVertical: 6 }}>
          {(Object.keys(steps) as StepKey[]).map((k) => (
            <StepRow key={k} step={steps[k]} />
          ))}
        </Card>

        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Button label={`Open in ${nav}`} onPress={openNav} style={{ flex: 1 }} />
          <Button label="End" kind="secondary" onPress={onDone} style={{ width: 110 }} />
        </View>
      </ScrollView>
    </View>
  );
}

function StepRow({ step }: { step: Step }) {
  const icon =
    step.state === 'done' ? (
      <View style={[st.mark, { backgroundColor: C.greenDeep }]}>
        <Ionicons name="checkmark" size={15} color={C.green} />
      </View>
    ) : step.state === 'working' ? (
      <View style={[st.mark, { borderWidth: 2, borderColor: C.blue }]}>
        <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: C.blue }} />
      </View>
    ) : step.state === 'failed' ? (
      <View style={[st.mark, { backgroundColor: '#3A1D1D' }]}>
        <Ionicons name="alert" size={15} color={C.red} />
      </View>
    ) : (
      <View style={[st.mark, { borderWidth: 2, borderColor: C.line }]} />
    );
  const dim = step.state === 'waiting' || step.state === 'skipped';
  return (
    <View style={{ flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingVertical: 11, alignItems: 'flex-start' }}>
      {icon}
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={{ color: dim ? C.sub : C.text, fontSize: 16, fontWeight: '500' }}>{step.title}</Text>
        {step.bubble ? <Text style={st.bubble}>{step.bubble}</Text> : null}
        {step.detail ? <Text style={{ color: C.sub, fontSize: 13 }}>{step.detail}</Text> : null}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  mapWrap: { height: 320, backgroundColor: '#131A24' },
  mapTop: { position: 'absolute', left: 0, right: 0, top: 0, flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 8 },
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  trafficChip: { height: 36, marginTop: 12, paddingHorizontal: 12, borderRadius: 18, backgroundColor: C.bg, flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  sheet: { flex: 1, marginTop: -24, backgroundColor: C.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28 },
  headRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 12 },
  kicker: { color: C.blue, fontSize: 13, fontWeight: '600', letterSpacing: 0.8, textTransform: 'uppercase' },
  title: { color: C.text, fontSize: 30, fontWeight: '700' },
  addr: { color: C.sub, fontSize: 15 },
  eta: { color: C.text, fontSize: 36, fontWeight: '700', lineHeight: 40 },
  mark: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  bubble: {
    alignSelf: 'flex-start',
    backgroundColor: C.green,
    color: '#0B2814',
    fontSize: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
    borderBottomLeftRadius: 4,
    overflow: 'hidden',
  },
});
