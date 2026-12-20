import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { isRouteAvailable } from '../../modules/commute-route';
import { Card, Chip, Divider, Field, IconButton, PlaceBadge, SectionLabel, s as ui } from '../components/ui';
import { newId, useSettings } from '../storage';
import { C } from '../theme';
import type { NavApp } from '../types';

const RADII = [0.5, 1, 2, 5];

export default function SetupScreen({ onBack, onEditPlace }: { onBack: () => void; onEditPlace: (id: string | null) => void }) {
  const { settings, update } = useSettings();

  const setContact = (id: string, key: 'name' | 'phone', value: string) =>
    update((s) => ({ ...s, contacts: s.contacts.map((c) => (c.id === id ? { ...c, [key]: value } : c)) }));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 12, gap: 14, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <IconButton name="chevron-back" label="Back" onPress={onBack} />
            <Text style={{ color: C.text, fontSize: 28, fontWeight: '700' }}>Setup</Text>
          </View>

          <SectionLabel>Places</SectionLabel>
          <Card>
            {settings.places.map((p, i) => (
              <View key={p.id}>
                {i > 0 ? <Divider /> : null}
                <Pressable accessibilityRole="button" onPress={() => onEditPlace(p.id)} style={ui.row}>
                  <PlaceBadge icon={p.icon} solid />
                  <View style={{ flex: 1 }}>
                    <Text style={ui.rowText}>{p.name}</Text>
                    <Text style={ui.rowSub} numberOfLines={1}>
                      {p.address}
                      {p.latitude == null ? ' · not found yet' : ''}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={C.sub} />
                </Pressable>
              </View>
            ))}
            <Divider />
            <Pressable accessibilityRole="button" onPress={() => onEditPlace(null)} style={ui.row}>
              <Ionicons name="add-circle" size={24} color={C.blue} />
              <Text style={[ui.rowText, { color: C.blue }]}>Add place</Text>
            </Pressable>
          </Card>

          <SectionLabel>Check-in texts go to</SectionLabel>
          <Card>
            {settings.contacts.map((c, i) => (
              <View key={c.id}>
                {i > 0 ? <Divider /> : null}
                <View style={ui.row}>
                  <TextInput
                    value={c.name}
                    onChangeText={(v) => setContact(c.id, 'name', v)}
                    placeholder="Name"
                    placeholderTextColor="#6B7482"
                    style={[ui.rowText, { width: 80 }]}
                  />
                  <TextInput
                    value={c.phone}
                    onChangeText={(v) => setContact(c.id, 'phone', v)}
                    placeholder="Phone number"
                    placeholderTextColor="#6B7482"
                    keyboardType="phone-pad"
                    textContentType="telephoneNumber"
                    style={[ui.rowText, { flex: 1 }]}
                  />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${c.name || 'contact'}`}
                    onPress={() => update((s) => ({ ...s, contacts: s.contacts.filter((x) => x.id !== c.id) }))}
                    hitSlop={10}
                  >
                    <Ionicons name="close-circle" size={22} color={C.sub} />
                  </Pressable>
                </View>
              </View>
            ))}
            {settings.contacts.length ? <Divider /> : null}
            <Pressable
              accessibilityRole="button"
              onPress={() => update((s) => ({ ...s, contacts: [...s.contacts, { id: newId(), name: '', phone: '' }] }))}
              style={ui.row}
            >
              <Ionicons name="add-circle" size={24} color={C.blue} />
              <Text style={[ui.rowText, { color: C.blue }]}>Add person</Text>
            </Pressable>
          </Card>
          <Text style={[ui.rowSub, { marginHorizontal: 4 }]}>
            Each place has its own message (tap a place above). The Messages sheet opens filled in — you tap Send.
          </Text>

          <SectionLabel>Only text if I'm within</SectionLabel>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {RADII.map((r) => (
              <Chip key={r} label={`${r} mi`} selected={settings.radiusMiles === r} onPress={() => update((s) => ({ ...s, radiusMiles: r }))} />
            ))}
          </View>

          <SectionLabel>Directions</SectionLabel>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {(['waze', 'apple'] as NavApp[]).map((app) => (
              <Chip
                key={app}
                label={app === 'waze' ? 'Waze' : 'Apple Maps'}
                selected={settings.navApp === app}
                onPress={() => update((s) => ({ ...s, navApp: app }))}
              />
            ))}
          </View>

          <SectionLabel>Road alerts</SectionLabel>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Chip label="Off" selected={settings.alertsSource === 'off'} onPress={() => update((s) => ({ ...s, alertsSource: 'off' }))} />
            <Chip
              label="Sample alerts"
              selected={settings.alertsSource === 'sample'}
              onPress={() => update((s) => ({ ...s, alertsSource: 'sample' }))}
            />
          </View>
          <Text style={[ui.rowSub, { marginHorizontal: 4 }]}>
            Sample alerts are made up, for testing the map. 511NY shows up here once it's approved.
          </Text>

          <SectionLabel>Music</SectionLabel>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Chip label="My iPhone's music" selected={settings.musicSource === 'library'} onPress={() => update((s) => ({ ...s, musicSource: 'library' }))} />
            <Chip label="A link (Spotify…)" selected={settings.musicSource === 'link'} onPress={() => update((s) => ({ ...s, musicSource: 'link' }))} />
          </View>
          {settings.musicSource === 'library' ? (
            <Field
              label="Playlist name"
              value={settings.playlistName}
              onChangeText={(v) => update((s) => ({ ...s, playlistName: v }))}
              placeholder="lofi"
              autoCapitalize="none"
              autoCorrect={false}
            />
          ) : null}

          <SectionLabel>Links</SectionLabel>
          <View style={{ gap: 12 }}>
            <Field
              label="Music (Spotify or Apple Music link)"
              value={settings.musicUrl}
              onChangeText={(v) => update((s) => ({ ...s, musicUrl: v }))}
              placeholder="https://open.spotify.com/playlist/…"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
            />
            <Field
              label="Traffic group"
              value={settings.groupUrl}
              onChangeText={(v) => update((s) => ({ ...s, groupUrl: v }))}
              placeholder="https://www.facebook.com/groups/…"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
            />
          </View>

          <Text style={[ui.rowSub, { marginHorizontal: 4, marginTop: 8 }]}>
            Drive times, place search and weather: {isRouteAvailable ? 'Apple Maps & Apple Weather' : 'only in your TestFlight build, not Expo Go'}
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
