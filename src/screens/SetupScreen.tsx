import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Alert, KeyboardAvoidingView, Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { backupNow, findBackup, savedLabel, setBackupOn, useBackupState } from '../backup';
import { SafeAreaView } from 'react-native-safe-area-context';
import { isRouteAvailable } from '../../modules/commute-route';
import { Card, Chip, Divider, IconButton, PlaceBadge, SectionLabel, s as ui } from '../components/ui';
import { newId, useSettings } from '../storage';
import { C } from '../theme';
import Animated from 'react-native-reanimated';
import { rowIn, rowMove, rowOut } from '../motion';
import * as haptic from '../haptics';

const RADII = [0.5, 1, 2, 5];

export default function SetupScreen({ onBack, onEditPlace, onMusic }: { onBack: () => void; onEditPlace: (id: string | null) => void; onMusic: () => void }) {
  const { settings, update } = useSettings();
  const backup = useBackupState();
  const [restoring, setRestoring] = useState(false);

  /** Restore from iCloud: always asks before replacing anything. */
  const restore = async () => {
    if (restoring) return;
    haptic.tap();
    setRestoring(true);
    const found = await findBackup();
    setRestoring(false);
    if (!found) {
      haptic.warn();
      Alert.alert('No backup found', 'Check that iCloud Drive is on for Commute in Settings › [your name] › iCloud.');
      return;
    }
    Alert.alert('Restore from iCloud?', `This replaces your places, contacts and fill-ups with the backup from ${savedLabel(found.savedAt)}.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Restore',
        style: 'destructive',
        onPress: () => {
          haptic.success();
          update(() => found.settings);
        },
      },
    ]);
  };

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
              <Animated.View key={p.id} entering={rowIn} exiting={rowOut} layout={rowMove}>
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
              </Animated.View>
            ))}
            <Divider />
            <Pressable accessibilityRole="button" onPress={() => onEditPlace(null)} style={ui.row}>
              <Ionicons name="add-circle" size={24} color={C.blue} />
              <Text style={[ui.rowText, { color: C.blue }]}>Add place</Text>
            </Pressable>
          </Card>

          <SectionLabel>Text by default</SectionLabel>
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
            Already in the To: line when you tap Text. To text someone else, tap + in Messages.
          </Text>

          <SectionLabel>I'm at a place if I'm within</SectionLabel>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {RADII.map((r) => (
              <Chip key={r} label={`${r} mi`} selected={settings.radiusMiles === r} onPress={() => update((s) => ({ ...s, radiusMiles: r }))} />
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
          <Card>
            <Pressable accessibilityRole="button" onPress={onMusic} style={ui.row}>
              <Ionicons name="musical-notes" size={22} color={C.purple} />
              <View style={{ flex: 1 }}>
                <Text style={ui.rowText}>Music</Text>
                <Text style={ui.rowSub}>{settings.playlistName} · shared with Lift, no repeats</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={C.sub} />
            </Pressable>
          </Card>

          <SectionLabel>Backup</SectionLabel>
          <Card>
            <View style={ui.row}>
              <Ionicons name="cloud-outline" size={22} color={C.blue} />
              <View style={{ flex: 1 }}>
                <Text style={ui.rowText}>iCloud backup</Text>
                <Text style={ui.rowSub}>
                  {!backup.on
                    ? 'Off'
                    : backup.error
                      ? backup.error
                      : backup.savedAt
                        ? `Saved ${savedLabel(backup.savedAt)}`
                        : 'Saves to iCloud Drive › Commute'}
                </Text>
              </View>
              <Switch
                value={backup.on}
                onValueChange={(on) => {
                  haptic.tap();
                  setBackupOn(on);
                  if (on) backupNow(settings, true);
                }}
                trackColor={{ true: C.green, false: C.line }}
              />
            </View>
            <Divider />
            <Pressable accessibilityRole="button" onPress={restore} style={ui.row}>
              <Ionicons name="arrow-down-circle-outline" size={22} color={C.blue} />
              <View style={{ flex: 1 }}>
                <Text style={ui.rowText}>{restoring ? 'Looking in iCloud…' : 'Restore from iCloud'}</Text>
                <Text style={ui.rowSub}>Replaces what's on this iPhone (asks first)</Text>
              </View>
            </Pressable>
          </Card>

          <Text style={[ui.rowSub, { marginHorizontal: 4, marginTop: 8 }]}>
            Drive times, place search and weather: {isRouteAvailable ? 'Apple Maps & Apple Weather' : 'only in your TestFlight build, not Expo Go'}
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
