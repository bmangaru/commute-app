import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import Animated from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FoundPlace, searchResolve, showPlaceCard, Suggestion } from '../../modules/commute-route';
import { FoundRow, RoundIcon, SuggestionRow, SwipeToDelete, useSuggestions } from '../components/PlaceSearch';
import { Card, Divider, SectionLabel, s as ui } from '../components/ui';
import { getHere, milesBetween } from '../geo';
import * as haptic from '../haptics';
import { rowIn, rowMove, rowOut } from '../motion';
import { kindOf, shortAddress } from '../placeKinds';
import { newId, useSettings } from '../storage';
import { C } from '../theme';
import type { LatLng, Place } from '../types';

function toPlace(f: FoundPlace): Place {
  return {
    id: newId(),
    name: f.name,
    address: shortAddress(f.address || f.name),
    latitude: f.latitude,
    longitude: f.longitude,
    icon: kindOf(f).placeIcon,
  };
}

/** Every nearby location for a "Search Nearby" row, e.g. all the Lowe's around you. */
type Nearby = { title: string; places: FoundPlace[] };

/**
 * "Where to?": Apple Maps search. Suggestions as you type (including "Search Nearby"),
 * then Apple's place card with Start trip and Save as place.
 */
export default function SearchScreen({
  onCancel,
  onGo,
  onEditPlace,
}: {
  onCancel: () => void;
  onGo: (place: Place) => void;
  onEditPlace: (placeId: string) => void;
}) {
  const { settings, update } = useSettings();
  const [here, setHere] = useState<LatLng | null>(null);
  const [query, setQuery] = useState('');
  const [nearby, setNearby] = useState<Nearby | null>(null);
  const [busy, setBusy] = useState(false);
  const { suggestions, found, loading } = useSuggestions(nearby ? '' : query, here);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);

  useEffect(() => {
    getHere().then(setHere);
  }, []);

  const remember = (p: Place) =>
    update((s) => ({
      ...s,
      recents: [p, ...s.recents.filter((r) => r.name !== p.name || r.address !== p.address)].slice(0, 8),
    }));

  const go = (p: Place) => {
    remember(p);
    onGo(p);
  };

  const save = (f: FoundPlace) => {
    const p = toPlace(f);
    haptic.success();
    update((s) => ({ ...s, places: [...s.places, p] }));
    // Opens the place so you can rename it or pick another icon.
    onEditPlace(p.id);
  };

  /** Apple's place card, with Start trip and Save as place on top. */
  const open = async (f: FoundPlace) => {
    haptic.tap();
    remember(toPlace(f));
    const action = await showPlaceCard(f);
    if (action === 'trip') go(toPlace(f));
    else if (action === 'save') save(f);
    else if (action === 'unavailable') {
      // Before iOS 18 there's no Apple card: a simple choice instead.
      Alert.alert(f.name, shortAddress(f.address), [
        { text: 'Start trip', onPress: () => go(toPlace(f)) },
        { text: 'Save as place', onPress: () => save(f) },
        { text: 'Cancel', style: 'cancel' },
      ]);
    }
  };

  const pick = async (s: Suggestion) => {
    haptic.tap();
    setBusy(true);
    const near = here ?? (await getHere()) ?? { latitude: 41.7, longitude: -73.92 };
    const places = await searchResolve(s, near);
    setBusy(false);
    if (s.kind === 'query' || places.length > 1) {
      const sorted = [...places].sort((a, b) => milesBetween(near, a) - milesBetween(near, b));
      setNearby({ title: s.title, places: sorted });
      input.current?.blur();
    } else if (places[0]) {
      open(places[0]);
    } else {
      haptic.warn();
      Alert.alert("Couldn't find that place");
    }
  };

  /** The keyboard's search key: everything matching what you typed, nearest first. */
  const submit = () => {
    const q = query.trim();
    if (q.length >= 2) pick({ index: -1, title: q, subtitle: '', kind: 'query' });
  };

  const removeRecent = (r: Place) => update((s) => ({ ...s, recents: s.recents.filter((x) => x !== r) }));
  const clearRecents = () => {
    haptic.thud();
    update((s) => ({ ...s, recents: [] }));
  };

  const q = query.trim().toLowerCase();
  const matchingRecents = useMemo(
    () => (q.length >= 2 ? settings.recents.filter((r) => r.name.toLowerCase().includes(q)).slice(0, 3) : []),
    [q, settings.recents],
  );
  const recentRow = (r: Place) => (
    <Pressable
      onPress={() => r.latitude != null && r.longitude != null && open({ name: r.name, address: r.address, latitude: r.latitude, longitude: r.longitude })}
      style={({ pressed }) => [ui.row, pressed && { opacity: 0.7 }]}
    >
      <RoundIcon name="time" color="#4A5260" />
      <View style={{ flex: 1 }}>
        <Text style={ui.rowText} numberOfLines={1}>{r.name}</Text>
        <Text style={ui.rowSub} numberOfLines={1}>
          {here && r.latitude != null && r.longitude != null ? `${milesBetween(here, { latitude: r.latitude, longitude: r.longitude }).toFixed(1)} mi · ` : ''}
          {shortAddress(r.address)}
        </Text>
      </View>
    </Pressable>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <View style={st.bar}>
        <View style={st.field}>
          <Ionicons name="search" size={20} color={C.sub} />
          <TextInput
            ref={input}
            autoFocus
            value={query}
            onChangeText={(v) => {
              setQuery(v);
              setNearby(null);
            }}
            onSubmitEditing={submit}
            placeholder="Search for a place or address"
            placeholderTextColor="#6B7482"
            returnKeyType="search"
            autoCorrect={false}
            style={{ flex: 1, color: C.text, fontSize: 17 }}
          />
          {busy || loading ? <ActivityIndicator size="small" color={C.sub} /> : null}
          {query ? (
            <Pressable
              accessibilityLabel="Clear"
              onPress={() => {
                setQuery('');
                setNearby(null);
                input.current?.focus();
              }}
              hitSlop={8}
            >
              <Ionicons name="close-circle" size={18} color="#4A5260" />
            </Pressable>
          ) : null}
        </View>
        <Pressable onPress={onCancel} hitSlop={8}>
          <Text style={{ color: C.blue, fontSize: 16, fontWeight: '500' }}>Cancel</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 8, gap: 10, paddingBottom: 40 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        {nearby ? (
          // ---- Every nearby location, on a map and in a list ----
          <Animated.View entering={rowIn} style={{ gap: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Pressable accessibilityLabel="Back to suggestions" onPress={() => setNearby(null)} hitSlop={8}>
                <Ionicons name="chevron-back" size={20} color={C.blue} />
              </Pressable>
              <SectionLabel>{`${nearby.title} near you`}</SectionLabel>
            </View>
            {nearby.places.length ? (
              <>
                <View style={st.mapBox}>
                  <MapView
                    style={StyleSheet.absoluteFill}
                    userInterfaceStyle="dark"
                    showsUserLocation
                    initialRegion={regionFor(nearby.places.slice(0, 6), here)}
                  >
                    {nearby.places.map((f, i) => {
                      const k = kindOf(f);
                      return (
                        <Marker key={`${f.latitude},${f.longitude},${i}`} coordinate={f} onPress={() => open(f)} tracksViewChanges={false}>
                          <View style={[st.pin, { backgroundColor: k.color }]}>
                            <Ionicons name={k.icon as any} size={14} color="#fff" />
                          </View>
                        </Marker>
                      );
                    })}
                  </MapView>
                </View>
                <Card>
                  {nearby.places.map((f, i) => (
                    <View key={`${f.latitude},${f.longitude},${i}`}>
                      {i > 0 ? <Divider /> : null}
                      <FoundRow f={f} here={here} onPress={() => open(f)} />
                    </View>
                  ))}
                </Card>
              </>
            ) : (
              <Card>
                <View style={ui.row}>
                  <Text style={ui.rowSub}>Nothing found near you</Text>
                </View>
              </Card>
            )}
          </Animated.View>
        ) : q.length < 2 ? (
          // ---- Recent ----
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ flex: 1 }}>
                <SectionLabel>Recent</SectionLabel>
              </View>
              {settings.recents.length ? (
                <Pressable accessibilityRole="button" onPress={clearRecents} hitSlop={8}>
                  <Text style={{ color: C.blue, fontSize: 15, fontWeight: '600' }}>Clear</Text>
                </Pressable>
              ) : null}
            </View>
            <Card>
              {settings.recents.length === 0 ? (
                <View style={ui.row}>
                  <Text style={ui.rowSub}>Places you search for and drive to show up here.</Text>
                </View>
              ) : (
                settings.recents.map((r, i) => (
                  <Animated.View key={`${r.name}-${r.address}`} entering={rowIn} exiting={rowOut} layout={rowMove}>
                    {i > 0 ? <Divider /> : null}
                    <SwipeToDelete onDelete={() => removeRecent(r)}>{recentRow(r)}</SwipeToDelete>
                  </Animated.View>
                ))
              )}
            </Card>
            {settings.recents.length ? <Text style={[ui.rowSub, { marginHorizontal: 4 }]}>Swipe left on a recent to delete it.</Text> : null}
          </>
        ) : (
          // ---- Suggestions as you type ----
          <>
            {matchingRecents.length ? (
              <Card>
                {matchingRecents.map((r, i) => (
                  <View key={`${r.name}-${r.address}`}>
                    {i > 0 ? <Divider /> : null}
                    {recentRow(r)}
                  </View>
                ))}
              </Card>
            ) : null}
            <Card>
              {suggestions.length ? (
                suggestions.map((s, i) => (
                  <View key={`${s.title}|${s.subtitle}|${i}`}>
                    {i > 0 ? <Divider /> : null}
                    <SuggestionRow s={s} onPress={() => pick(s)} />
                  </View>
                ))
              ) : found.length ? (
                found.map((f, i) => (
                  <View key={`${f.latitude},${f.longitude},${i}`}>
                    {i > 0 ? <Divider /> : null}
                    <FoundRow f={f} here={here} onPress={() => open(f)} />
                  </View>
                ))
              ) : (
                <View style={ui.row}>
                  <Text style={ui.rowSub}>{loading ? 'Searching…' : 'No places found'}</Text>
                </View>
              )}
            </Card>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

/** A map region that fits the nearest few results (and you). */
function regionFor(places: FoundPlace[], here: LatLng | null) {
  const pts = [...places, ...(here ? [here] : [])];
  const lats = pts.map((p) => p.latitude);
  const lngs = pts.map((p) => p.longitude);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  return {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLng + maxLng) / 2,
    latitudeDelta: Math.max(0.02, (maxLat - minLat) * 1.4),
    longitudeDelta: Math.max(0.02, (maxLng - minLng) * 1.4),
  };
}

const st = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingVertical: 10 },
  field: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 48,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: C.card,
    borderWidth: 2,
    borderColor: C.blue,
  },
  mapBox: { height: 220, borderRadius: 16, overflow: 'hidden', backgroundColor: C.card },
  pin: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#fff' },
});
