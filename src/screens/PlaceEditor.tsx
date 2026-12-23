import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, Divider, Field, IconButton, PlaceBadge, PlaceGlyph, SectionLabel } from '../components/ui';
import { FoundPlace, searchPlaces, searchResolve, Suggestion } from '../../modules/commute-route';
import { FoundRow, SuggestionRow, useSuggestions } from '../components/PlaceSearch';
import { kindOf, shortAddress } from '../placeKinds';
import { geocode, getHere, milesBetween } from '../geo';
import { newId, useSettings } from '../storage';
import { C, ICONS } from '../theme';
import type { LatLng, Place, PlaceIcon } from '../types';
import * as haptic from '../haptics';

export default function PlaceEditor({ placeId, onClose }: { placeId: string | null; onClose: () => void }) {
  const { settings, update } = useSettings();
  const existing = placeId ? settings.places.find((p) => p.id === placeId) : undefined;

  const [draft, setDraft] = useState<Place>(
    existing ?? {
      id: newId(),
      name: '',
      address: '',
      latitude: null,
      longitude: null,
      icon: 'cart',
    },
  );
  const [saving, setSaving] = useState(false);

  // Apple Maps suggestions under the Address box while you type in it.
  const [here, setHere] = useState<LatLng | null>(null);
  const [typing, setTyping] = useState(false);
  const [picked, setPicked] = useState<string | null>(existing?.latitude != null ? existing.address : null);
  const [nearby, setNearby] = useState<FoundPlace[] | null>(null);
  useEffect(() => {
    getHere().then(setHere);
  }, []);
  const lookingUp = typing && draft.address !== picked && !nearby;
  const { suggestions, found } = useSuggestions(lookingUp ? draft.address : '', here);

  /** Fill the place in from an Apple Maps result: exact spot, address, and a name if empty. */
  const applyPlace = (f: FoundPlace) => {
    haptic.tap();
    const address = shortAddress(f.address || f.name);
    setPicked(address);
    setNearby(null);
    setTyping(false);
    setDraft((d) => ({
      ...d,
      address,
      latitude: f.latitude,
      longitude: f.longitude,
      name: d.name.trim() ? d.name : f.name,
      icon: existing ? d.icon : kindOf(f).placeIcon,
    }));
  };

  const pickSuggestion = async (sg: Suggestion) => {
    haptic.tap();
    const near = here ?? { latitude: 41.7, longitude: -73.92 };
    const list = await searchResolve(sg, near);
    if (sg.kind === 'query' || list.length > 1) {
      setNearby([...list].sort((a, b) => milesBetween(near, a) - milesBetween(near, b)));
    } else if (list[0]) {
      applyPlace(list[0]);
    }
  };
  const edit = (patch: Partial<Place>) => setDraft((d) => ({ ...d, ...patch }));

  const save = async () => {
    if (!draft.name.trim() || !draft.address.trim()) {
      haptic.warn();
      Alert.alert('Add a name and an address');
      return;
    }
    setSaving(true);
    let next = draft;
    // Look the address up again if it's new or changed.
    const fromApple = picked === draft.address && draft.latitude != null;
    if (!fromApple && (!existing || existing.address !== draft.address || draft.latitude == null)) {
      let found = await geocode(draft.address);
      if (!found) {
        // Names like "Pace University, Pleasantville" work better with place search.
        const me = await getHere();
        const hit = me ? (await searchPlaces(draft.address, me))?.[0] : undefined;
        if (hit) found = { latitude: hit.latitude, longitude: hit.longitude };
      }
      next = { ...draft, latitude: found?.latitude ?? null, longitude: found?.longitude ?? null };
      if (!found) {
        haptic.warn();
        Alert.alert("Couldn't find that address", 'Saved anyway. Try adding the town and state.');
      }
    }
    update((s) => ({
      ...s,
      places: existing ? s.places.map((p) => (p.id === next.id ? next : p)) : [...s.places, next],
    }));
    setSaving(false);
    if (next.latitude != null) haptic.success();
    onClose();
  };

  const remove = () => {
    Alert.alert(`Delete ${draft.name || 'this place'}?`, undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          haptic.thud();
          update((s) => ({
            ...s,
            places: s.places.filter((p) => p.id !== draft.id),
          }));
          onClose();
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 12, gap: 16, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <IconButton name="close" label="Close" onPress={onClose} />
            <Text style={{ color: C.text, fontSize: 24, fontWeight: '700', flex: 1 }}>{existing ? 'Edit place' : 'New place'}</Text>
            <PlaceBadge icon={draft.icon} size={40} solid />
          </View>

          <Field label="Name" value={draft.name} onChangeText={(v) => edit({ name: v })} placeholder="Grocery" />
          <Field
            label="Address"
            value={draft.address}
            onChangeText={(v) => {
              setTyping(true);
              setNearby(null);
              edit({ address: v, latitude: v === picked ? draft.latitude : null, longitude: v === picked ? draft.longitude : null });
            }}
            placeholder="Search a place or type an address"
            autoCorrect={false}
          />

          {/* Apple Maps suggestions: tap one to fill in the exact spot. */}
          {nearby ? (
            <Card>
              {nearby.length ? (
                nearby.map((f, i) => (
                  <View key={`${f.latitude},${f.longitude},${i}`}>
                    {i > 0 ? <Divider /> : null}
                    <FoundRow f={f} here={here} onPress={() => applyPlace(f)} />
                  </View>
                ))
              ) : (
                <Text style={{ color: C.sub, padding: 16 }}>Nothing found near you</Text>
              )}
            </Card>
          ) : lookingUp && (suggestions.length || found.length) ? (
            <Card>
              {suggestions.length
                ? suggestions.slice(0, 8).map((sg, i) => (
                    <View key={`${sg.title}|${sg.subtitle}|${i}`}>
                      {i > 0 ? <Divider /> : null}
                      <SuggestionRow s={sg} onPress={() => pickSuggestion(sg)} />
                    </View>
                  ))
                : found.slice(0, 8).map((f, i) => (
                    <View key={`${f.latitude},${f.longitude},${i}`}>
                      {i > 0 ? <Divider /> : null}
                      <FoundRow f={f} here={here} onPress={() => applyPlace(f)} />
                    </View>
                  ))}
            </Card>
          ) : null}

          <SectionLabel>Icon</SectionLabel>
          {/* A grid of icons with their names, four to a row. */}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -5 }}>
            {(Object.keys(ICONS) as PlaceIcon[]).map((k) => {
              const on = draft.icon === k;
              return (
                <View key={k} style={{ width: '25%', padding: 5 }}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={ICONS[k].label}
                    accessibilityState={{ selected: on }}
                    onPress={() => {
                      haptic.tick();
                      edit({ icon: k });
                    }}
                    style={{
                      alignItems: 'center',
                      paddingVertical: 10,
                      borderRadius: 14,
                      backgroundColor: on ? '#172234' : C.card,
                      borderWidth: 2,
                      borderColor: on ? C.blue : 'transparent',
                    }}
                  >
                    <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: ICONS[k].color, alignItems: 'center', justifyContent: 'center', marginBottom: 6 }}>
                      <PlaceGlyph icon={k} size={20} color={C.bg} />
                    </View>
                    <Text style={{ color: on ? C.text : C.sub, fontSize: 11, fontWeight: on ? '700' : '500' }} numberOfLines={1}>
                      {ICONS[k].label}
                    </Text>
                  </Pressable>
                </View>
              );
            })}
          </View>

          {saving ? <ActivityIndicator color={C.blue} /> : <Button label="Save" onPress={save} />}
          {existing && settings.places.length > 1 ? <Button label="Delete place" kind="danger" onPress={remove} /> : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
