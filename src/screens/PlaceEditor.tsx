import React, { useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Chip, Field, IconButton, PlaceBadge, SectionLabel, s as ui } from '../components/ui';
import { searchPlaces } from '../../modules/commute-route';
import { geocode, getHere } from '../geo';
import { newId, useSettings } from '../storage';
import { C, ICONS } from '../theme';
import type { Place, PlaceIcon } from '../types';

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
      message: '',
      onlyIfNearId: null,
    },
  );
  const [saving, setSaving] = useState(false);
  const others = settings.places.filter((p) => p.id !== draft.id);
  const edit = (patch: Partial<Place>) => setDraft((d) => ({ ...d, ...patch }));

  const save = async () => {
    if (!draft.name.trim() || !draft.address.trim()) {
      Alert.alert('Add a name and an address');
      return;
    }
    setSaving(true);
    let next = draft;
    // Look the address up again if it's new or changed.
    if (!existing || existing.address !== draft.address || draft.latitude == null) {
      let found = await geocode(draft.address);
      if (!found) {
        // Names like "Pace University, Pleasantville" work better with place search.
        const me = await getHere();
        const hit = me ? (await searchPlaces(draft.address, me))?.[0] : undefined;
        if (hit) found = { latitude: hit.latitude, longitude: hit.longitude };
      }
      next = { ...draft, latitude: found?.latitude ?? null, longitude: found?.longitude ?? null };
      if (!found) {
        Alert.alert("Couldn't find that address", 'Saved anyway. Try adding the town and state.');
      }
    }
    update((s) => ({
      ...s,
      places: existing ? s.places.map((p) => (p.id === next.id ? next : p)) : [...s.places, next],
    }));
    setSaving(false);
    onClose();
  };

  const remove = () => {
    Alert.alert(`Delete ${draft.name || 'this place'}?`, undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          update((s) => ({
            ...s,
            places: s.places
              .filter((p) => p.id !== draft.id)
              .map((p) => (p.onlyIfNearId === draft.id ? { ...p, onlyIfNearId: null } : p)),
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
            onChangeText={(v) => edit({ address: v })}
            placeholder="Street, town, state"
            autoCorrect={false}
          />

          <SectionLabel>Icon</SectionLabel>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {(Object.keys(ICONS) as PlaceIcon[]).map((k) => (
              <Chip key={k} label={ICONS[k].label} selected={draft.icon === k} onPress={() => edit({ icon: k })} />
            ))}
          </View>

          <Field
            label="Check-in text (leave empty for none)"
            value={draft.message}
            onChangeText={(v) => edit({ message: v })}
            placeholder="I am going to the store"
            multiline
          />

          <SectionLabel>Only send it when I'm leaving from</SectionLabel>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Chip label="Anywhere" selected={draft.onlyIfNearId == null} onPress={() => edit({ onlyIfNearId: null })} />
            {others.map((p) => (
              <Chip key={p.id} label={p.name} selected={draft.onlyIfNearId === p.id} onPress={() => edit({ onlyIfNearId: p.id })} />
            ))}
          </View>
          <Text style={ui.rowSub}>Within {settings.radiusMiles} mi, like the Shortcut's "distance is less than 1 mi" check.</Text>

          {saving ? <ActivityIndicator color={C.blue} /> : <Button label="Save" onPress={save} />}
          {existing && settings.places.length > 1 ? <Button label="Delete place" kind="danger" onPress={remove} /> : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
