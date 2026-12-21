import React, { useState } from 'react';
import { Alert, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Chip, s as ui } from '../components/ui';
import { fmt1, fuelStats } from '../fuel';
import { newId, useSettings } from '../storage';
import { C } from '../theme';
import * as haptic from '../haptics';

const DAY = 24 * 3600 * 1000;

/** Log a fill-up: Trip B miles + gallons (always a full tank). */
export default function FuelLogScreen({ vehicleId, onClose }: { vehicleId: string; onClose: () => void }) {
  const { settings, update } = useSettings();
  const vehicle = settings.vehicles.find((v) => v.id === vehicleId);
  const [miles, setMiles] = useState('');
  const [gallons, setGallons] = useState('');
  const [daysAgo, setDaysAgo] = useState(0);

  const m = parseFloat(miles);
  const g = parseFloat(gallons);
  const valid = m > 0 && g > 0;
  const mpg = valid ? m / g : null;
  const avg = fuelStats(settings, vehicleId).avg;

  const save = () => {
    if (!valid) {
      haptic.warn();
      Alert.alert('Enter the miles and gallons');
      return;
    }
    if (mpg! > 80 || mpg! < 3) {
      haptic.warn();
      Alert.alert(`${fmt1(mpg!)} MPG looks off`, 'Double-check the miles and gallons.');
      return;
    }
    const date = Date.now() - daysAgo * DAY;
    update((s) => ({
      ...s,
      fillUps: [...s.fillUps, { id: newId(), vehicleId, date, miles: m, gallons: g }],
      // A full tank resets the estimated gauge.
      milesSinceFill: { ...s.milesSinceFill, [vehicleId]: 0 },
    }));
    haptic.success();
    onClose();
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <View style={st.bar}>
          <Pressable onPress={onClose} hitSlop={8}>
            <Text style={{ color: C.blue, fontSize: 16 }}>Cancel</Text>
          </Pressable>
          <Text style={{ color: C.text, fontSize: 17, fontWeight: '700' }} numberOfLines={1}>
            Log fill-up · {vehicle?.name ?? ''}
          </Text>
          <View style={{ width: 52 }} />
        </View>

        <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }} keyboardShouldPersistTaps="handled">
          <View style={{ gap: 6 }}>
            <Text style={ui.fieldLabel}>Miles since last fill-up</Text>
            <View style={st.inputRow}>
              <TextInput
                autoFocus
                value={miles}
                onChangeText={setMiles}
                placeholder="0.0"
                placeholderTextColor="#6B7482"
                keyboardType="decimal-pad"
                style={st.input}
              />
              <Text style={st.unit}>mi</Text>
            </View>
          </View>

          <View style={{ gap: 6 }}>
            <Text style={ui.fieldLabel}>Gallons</Text>
            <View style={st.inputRow}>
              <TextInput value={gallons} onChangeText={setGallons} placeholder="0.000" placeholderTextColor="#6B7482" keyboardType="decimal-pad" style={st.input} />
              <Text style={st.unit}>gal</Text>
            </View>
          </View>

          <View style={{ gap: 8 }}>
            <Text style={ui.fieldLabel}>When</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Chip label="Today" selected={daysAgo === 0} onPress={() => setDaysAgo(0)} />
              <Chip label="Yesterday" selected={daysAgo === 1} onPress={() => setDaysAgo(1)} />
              <Chip label="2 days ago" selected={daysAgo === 2} onPress={() => setDaysAgo(2)} />
            </View>
          </View>

          <View style={st.result}>
            <Text style={{ color: mpg ? '#5FD47E' : '#4A6B55', fontSize: 34, fontWeight: '700' }}>{mpg ? `${fmt1(mpg)} MPG` : '— MPG'}</Text>
            <Text style={{ color: '#A6D9B5', fontSize: 13 }}>
              this tank{avg ? ` · your average is ${fmt1(avg)}` : ''}
            </Text>
          </View>

          <Button label="Save" onPress={save} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  bar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 12 },
  inputRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.card, borderRadius: 14, paddingHorizontal: 14, height: 54 },
  input: { flex: 1, color: C.text, fontSize: 20, fontWeight: '600' },
  unit: { color: C.sub, fontSize: 15 },
  result: { alignItems: 'center', gap: 2, padding: 16, borderRadius: 16, backgroundColor: '#14261B', borderWidth: 1, borderColor: '#1F4D30' },
});
