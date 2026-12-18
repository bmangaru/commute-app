import React, { useState } from 'react';
import { Alert, KeyboardAvoidingView, ScrollView, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Field, IconButton, s as ui } from '../components/ui';
import { newId, useSettings } from '../storage';
import { C } from '../theme';
import type { Vehicle } from '../types';

export default function VehicleEditor({ vehicleId, onClose }: { vehicleId: string | null; onClose: () => void }) {
  const { settings, update } = useSettings();
  const existing = vehicleId ? settings.vehicles.find((v) => v.id === vehicleId) : undefined;
  const [name, setName] = useState(existing?.name ?? '');
  const [gaugeWorks, setGaugeWorks] = useState(existing?.gaugeWorks ?? true);
  const [tank, setTank] = useState(existing?.tankGallons ? String(existing.tankGallons) : '');

  const save = () => {
    if (!name.trim()) {
      Alert.alert('Give the vehicle a name');
      return;
    }
    const tankGallons = parseFloat(tank) > 0 ? parseFloat(tank) : null;
    if (!gaugeWorks && !tankGallons) {
      Alert.alert('Add the tank size', 'Commute needs it to estimate how much gas is left. Check the owner\'s manual or look it up online.');
      return;
    }
    const v: Vehicle = { id: existing?.id ?? newId(), name: name.trim(), gaugeWorks, tankGallons };
    update((s) => ({
      ...s,
      vehicles: existing ? s.vehicles.map((x) => (x.id === v.id ? v : x)) : [...s.vehicles, v],
      activeVehicleId: v.id,
    }));
    onClose();
  };

  const remove = () =>
    Alert.alert(`Delete ${existing?.name}?`, 'Its fill-ups are deleted too.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          update((s) => ({
            ...s,
            vehicles: s.vehicles.filter((x) => x.id !== vehicleId),
            fillUps: s.fillUps.filter((f) => f.vehicleId !== vehicleId),
            activeVehicleId: s.activeVehicleId === vehicleId ? null : s.activeVehicleId,
          }));
          onClose();
        },
      },
    ]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 12, gap: 16 }} keyboardShouldPersistTaps="handled">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <IconButton name="close" label="Close" onPress={onClose} />
            <Text style={{ color: C.text, fontSize: 24, fontWeight: '700' }}>{existing ? 'Edit vehicle' : 'New vehicle'}</Text>
          </View>

          <Field label="Name" value={name} onChangeText={setName} placeholder="2002 Nissan Maxima" />

          <View style={[ui.card, ui.row]}>
            <View style={{ flex: 1 }}>
              <Text style={ui.rowText}>Gas gauge works</Text>
              <Text style={ui.rowSub}>Turn off if it's broken, and Commute will estimate how much gas is left</Text>
            </View>
            <Switch value={gaugeWorks} onValueChange={setGaugeWorks} trackColor={{ true: C.green, false: C.line }} />
          </View>

          {!gaugeWorks ? (
            <Field label="Tank size (gallons)" value={tank} onChangeText={setTank} placeholder="18.5" keyboardType="decimal-pad" />
          ) : null}

          <Button label="Save" onPress={save} />
          {existing ? <Button label="Delete vehicle" kind="danger" onPress={remove} /> : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
