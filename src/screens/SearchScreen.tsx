import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FoundPlace, searchPlaces } from '../../modules/commute-route';
import { Card, Divider, SectionLabel, s as ui } from '../components/ui';
import { geocode, getHere, milesBetween } from '../geo';
import { newId, useSettings } from '../storage';
import { C } from '../theme';
import type { LatLng, Place } from '../types';
import * as haptic from '../haptics';

function toPlace(f: FoundPlace): Place {
  return {
    id: newId(),
    name: f.name,
    address: f.address || f.name,
    latitude: f.latitude,
    longitude: f.longitude,
    icon: 'pin',
  };
}

export default function SearchScreen({ onCancel, onGo }: { onCancel: () => void; onGo: (place: Place) => void }) {
  const { settings, update } = useSettings();
  const [here, setHere] = useState<LatLng | null>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<FoundPlace[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    getHere().then(setHere);
  }, []);

  // Search as you type (after a short pause).
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const t = setTimeout(async () => {
      let found = here ? await searchPlaces(q, here) : null;
      if (found == null) {
        // Expo Go / no location: fall back to a plain address lookup.
        const c = await geocode(q);
        found = c ? [{ name: q, address: q, ...c }] : [];
      }
      if (!cancelled) {
        setResults(found);
        setLoading(false);
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [query, here]);

  const go = (p: Place) => {
    update((s) => ({
      ...s,
      recents: [p, ...s.recents.filter((r) => r.name !== p.name || r.address !== p.address)].slice(0, 5),
    }));
    onGo(p);
  };

  const save = (f: FoundPlace) => {
    Alert.alert(`Save ${f.name} to Your places?`, f.address, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Save',
        onPress: () => {
          haptic.success();
          update((s) => ({ ...s, places: [...s.places, { ...toPlace(f), icon: 'cart' }] }));
        },
      },
    ]);
  };

  const showRecents = query.trim().length < 2;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <View style={st.bar}>
        <View style={st.field}>
          <Ionicons name="search" size={20} color={C.sub} />
          <TextInput
            autoFocus
            value={query}
            onChangeText={setQuery}
            placeholder="Search for a place or address"
            placeholderTextColor="#6B7482"
            returnKeyType="search"
            autoCorrect={false}
            style={{ flex: 1, color: C.text, fontSize: 17 }}
          />
          {query ? (
            <Pressable accessibilityLabel="Clear" onPress={() => setQuery('')} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color="#4A5260" />
            </Pressable>
          ) : null}
        </View>
        <Pressable onPress={onCancel} hitSlop={8}>
          <Text style={{ color: C.blue, fontSize: 16, fontWeight: '500' }}>Cancel</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 8, gap: 10, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        {showRecents ? (
          <>
            <SectionLabel>Recent</SectionLabel>
            <Card>
              {settings.recents.length === 0 ? (
                <View style={ui.row}>
                  <Text style={ui.rowSub}>Places you search for and drive to show up here.</Text>
                </View>
              ) : (
                settings.recents.map((r, i) => (
                  <View key={`${r.name}-${i}`}>
                    {i > 0 ? <Divider /> : null}
                    <Pressable onPress={() => go(r)} style={ui.row}>
                      <Ionicons name="time-outline" size={20} color={C.sub} />
                      <View style={{ flex: 1 }}>
                        <Text style={ui.rowText}>{r.name}</Text>
                        <Text style={ui.rowSub} numberOfLines={1}>{r.address}</Text>
                      </View>
                    </Pressable>
                  </View>
                ))
              )}
            </Card>
          </>
        ) : (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <SectionLabel>Results</SectionLabel>
              {loading ? <ActivityIndicator size="small" color={C.sub} /> : null}
            </View>
            <Card>
              {!loading && results.length === 0 ? (
                <View style={ui.row}>
                  <Text style={ui.rowSub}>No places found</Text>
                </View>
              ) : (
                results.map((f, i) => {
                  const miles = here ? milesBetween(here, f) : null;
                  return (
                    <View key={`${f.name}-${f.latitude}-${i}`}>
                      {i > 0 ? <Divider /> : null}
                      <Pressable onPress={() => go(toPlace(f))} onLongPress={() => save(f)} style={ui.row}>
                        <View style={st.resIcon}>
                          <Ionicons name="location" size={18} color={C.faint} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={ui.rowText} numberOfLines={1}>{f.name}</Text>
                          <Text style={ui.rowSub} numberOfLines={2}>
                            {miles != null ? `${miles.toFixed(1)} mi · ` : ''}
                            {f.address}
                          </Text>
                        </View>
                        <View style={st.go}>
                          <Text style={{ color: C.bg, fontSize: 15, fontWeight: '600' }}>Go</Text>
                        </View>
                      </Pressable>
                    </View>
                  );
                })
              )}
            </Card>
            <Text style={[ui.rowSub, { marginHorizontal: 4 }]}>Tap to start a trip. Hold to save it to Your places.</Text>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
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
  resIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: C.line, alignItems: 'center', justifyContent: 'center' },
  go: { height: 36, paddingHorizontal: 14, borderRadius: 12, backgroundColor: C.blue, alignItems: 'center', justifyContent: 'center' },
});
