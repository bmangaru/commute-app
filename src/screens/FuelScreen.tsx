import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, Divider, IconButton, SectionLabel, s as ui } from '../components/ui';
import { fmt1, fuelStats, mpgOf } from '../fuel';
import { useSettings } from '../storage';
import { C } from '../theme';
import * as haptic from '../haptics';
import Animated from 'react-native-reanimated';
import { rowIn, rowMove, rowOut } from '../motion';
import LineChart from '../components/LineChart';

type Props = {
  bottomInset: number;
  onSetup: () => void;
  onLog: (vehicleId: string) => void;
  onEditVehicle: (vehicleId: string | null) => void;
};

export default function FuelScreen({ bottomInset, onSetup, onLog, onEditVehicle }: Props) {
  const { settings, update } = useSettings();
  const { vehicles } = settings;
  const vehicle = vehicles.find((v) => v.id === settings.activeVehicleId) ?? vehicles[0];

  const header = (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
      <Text style={st.h1}>Fuel</Text>
      <IconButton name="settings-outline" label="Setup" onPress={onSetup} />
    </View>
  );

  if (!vehicle) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
        <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 8, paddingBottom: bottomInset + 24, gap: 16 }}>
          {header}
          <Card style={{ padding: 24, alignItems: 'center', gap: 12 }}>
            <Ionicons name="car-sport-outline" size={44} color={C.sub} />
            <Text style={{ color: C.text, fontSize: 20, fontWeight: '700' }}>Add a vehicle</Text>
            <Text style={{ color: C.sub, fontSize: 15, textAlign: 'center', lineHeight: 22 }}>
              Log your fill-ups to see your MPG.
            </Text>
            <Button label="Add vehicle" onPress={() => onEditVehicle(null)} style={{ alignSelf: 'stretch', marginTop: 6 }} />
          </Card>
        </ScrollView>
      </SafeAreaView>
    );
  }

  const stats = fuelStats(settings, vehicle.id);
  const lastFill = stats.list[0];
  // Last 10 tanks, oldest first, one point each.
  const mpgPoints = stats.list
    .slice(0, 10)
    .reverse()
    .map((f) => ({ at: f.date, value: mpgOf(f) }));

  const removeFillUp = (id: string) =>
    Alert.alert('Delete this fill-up?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          haptic.thud();
          update((s) => ({ ...s, fillUps: s.fillUps.filter((f) => f.id !== id) }));
        },
      },
    ]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 8, paddingBottom: bottomInset + 24, gap: 12 }} keyboardShouldPersistTaps="handled">
        {header}

        {/* Vehicle switcher */}
        <View style={st.segment}>
          {vehicles.map((v) => {
            const on = v.id === vehicle.id;
            return (
              <Pressable
                key={v.id}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                onPress={() => {
                  haptic.tap();
                  update((s) => ({ ...s, activeVehicleId: v.id }));
                }}
                onLongPress={() => onEditVehicle(v.id)}
                style={[st.segItem, on && { backgroundColor: C.line }]}
              >
                <Text style={[st.segText, on && { color: C.text }]} numberOfLines={1}>
                  {v.name}
                </Text>
              </Pressable>
            );
          })}
          <Pressable accessibilityRole="button" accessibilityLabel="Add vehicle" onPress={() => onEditVehicle(null)} style={[st.segItem, { flex: 0, width: 44 }]}>
            <Ionicons name="add" size={20} color={C.sub} />
          </Pressable>
        </View>

        {/* Main card */}
        <Card style={{ padding: 16, gap: 10 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ color: C.text, fontSize: 16, fontWeight: '600', flex: 1 }} numberOfLines={1}>
              {vehicle.name}
            </Text>
            <Pressable onPress={() => onEditVehicle(vehicle.id)} hitSlop={8}>
              <Text style={{ color: C.blue, fontSize: 14, fontWeight: '600' }}>Edit</Text>
            </Pressable>
          </View>

          {/* Just your fill-ups: trips never change it, so it's right whichever car you drive. */}
          <View style={{ gap: 2 }}>
            <Text style={{ color: C.sub, fontSize: 13 }}>Last fill-up</Text>
            {lastFill ? (
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
                <Text style={st.big}>{new Date(lastFill.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</Text>
                <Text style={{ color: C.sub, fontSize: 15 }}>· {fmt1(lastFill.gallons)} gal</Text>
              </View>
            ) : (
              <Text style={{ color: C.sub, fontSize: 15 }}>None yet. Log one when you fill up.</Text>
            )}
          </View>
          <View style={st.rangeRow}>
            <Text style={{ color: C.sub, fontSize: 14 }}>Full-tank range</Text>
            <Text style={{ color: C.text, fontSize: 15, fontWeight: '600' }}>
              {vehicle.tankGallons && stats.avg ? `≈ ${Math.round(vehicle.tankGallons * stats.avg)} mi` : vehicle.tankGallons ? 'After your first fill-up' : 'Add tank size in Edit'}
            </Text>
          </View>

          <Button label="Log fill-up" onPress={() => onLog(vehicle.id)} style={{ height: 48, marginTop: 2 }} />
        </Card>

        {/* Fuel economy: the same chart card as Lift's (suite note "the chart card"). */}
        <View style={{ gap: 8 }}>
          <SectionLabel>Fuel economy</SectionLabel>
          <View style={st.chartCard}>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <Stat value={stats.best ? fmt1(stats.best) : '—'} label="Best tank" />
              <Stat value={stats.avg ? fmt1(stats.avg) : '—'} label="Avg MPG" color={C.blue} />
              <Stat value={lastFill ? whenLabel(lastFill.date) : '—'} label="Last fill-up" />
            </View>
            {mpgPoints.length >= 2 ? (
              <LineChart points={mpgPoints} color={C.blue} unit="mpg" />
            ) : (
              <View style={st.chartEmpty}>
                <Ionicons name="analytics-outline" size={22} color="#9AA4B2" />
                <Text style={{ color: '#9AA4B2', fontSize: 14, textAlign: 'center' }}>Your line starts after your next fill-up.</Text>
              </View>
            )}
            <Text style={{ color: '#9AA4B2', fontSize: 12.5, lineHeight: 17 }}>Miles per gallon for each tank.</Text>
          </View>
        </View>

        <SectionLabel>Recent fill-ups</SectionLabel>
        <Card>
          {stats.list.length === 0 ? (
            <View style={ui.row}>
              <Text style={ui.rowSub}>No fill-ups yet.</Text>
            </View>
          ) : (
            stats.list.slice(0, 20).map((f, i) => (
              <Animated.View key={f.id} entering={rowIn} exiting={rowOut} layout={rowMove}>
                {i > 0 ? <Divider /> : null}
                <Pressable onLongPress={() => removeFillUp(f.id)} style={ui.row}>
                  <Text style={[ui.rowText, { flex: 1, fontSize: 15 }]}>
                    {new Date(f.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                  </Text>
                  <Text style={{ color: C.sub, fontSize: 13 }}>
                    {Math.round(f.miles)} mi · {fmt1(f.gallons)} gal
                  </Text>
                  <Text style={{ width: 48, textAlign: 'right', color: C.text, fontSize: 15, fontWeight: '700' }}>{fmt1(mpgOf(f))}</Text>
                </Pressable>
              </Animated.View>
            ))
          )}
        </Card>
        {stats.list.length ? <Text style={[ui.rowSub, { marginHorizontal: 4 }]}>Hold a fill-up to delete it.</Text> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

/** A stat like Lift's: big value, small uppercase label. */
function Stat({ value, label, color = C.text }: { value: string; label: string; color?: string }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Text style={{ color, fontSize: 20, fontWeight: '700' }} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={{ color: '#9AA4B2', fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.6 }}>{label}</Text>
    </View>
  );
}

/** "Today", "Yesterday", or "Dec 22". */
function whenLabel(t: number) {
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((day(new Date()) - day(new Date(t))) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

const st = StyleSheet.create({
  chartCard: { backgroundColor: '#1A1F27', borderRadius: 18, padding: 14, gap: 14 },
  chartEmpty: { height: 120, borderRadius: 12, backgroundColor: '#20262F', alignItems: 'center', justifyContent: 'center', gap: 6, padding: 16 },
  rangeRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  h1: { color: C.text, fontSize: 32, fontWeight: '700' },
  big: { color: C.text, fontSize: 34, fontWeight: '700' },
  segment: { flexDirection: 'row', gap: 4, padding: 3, borderRadius: 12, backgroundColor: C.card },
  segItem: { flex: 1, paddingVertical: 9, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  segText: { color: C.sub, fontSize: 14, fontWeight: '600' },
  track: { height: 10, borderRadius: 5, backgroundColor: C.line, overflow: 'hidden' },
  fill: { height: 10, borderRadius: 5 },
  stat: { flex: 1, backgroundColor: C.card, borderRadius: 14, paddingVertical: 10, paddingHorizontal: 12, gap: 2 },
});
