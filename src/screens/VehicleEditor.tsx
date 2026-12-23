import React, { useState } from 'react';
import { Alert, KeyboardAvoidingView, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Field, IconButton, s as ui } from '../components/ui';
import { newId, useSettings } from '../storage';
import { C } from '../theme';
import type { Vehicle } from '../types';
import * as haptic from '../haptics';

export default function VehicleEditor({ vehicleId, onClose }: { vehicleId: string | null; onClose: () => void }) {
  const { settings, update } = useSettings();
  const existing = vehicleId ? settings.vehicles.find((v) => v.id === vehicleId) : undefined;
  const [name, setName] = useState(existing?.name ?? '');
  // Round 27: the gas-left estimate is gone; kept only so saved vehicles keep their shape.
  const gaugeWorks = existing?.gaugeWorks ?? true;
  const [tank, setTank] = useState(existing?.tankGallons ? String(existing.tankGallons) : '');

  const save = () => {
    if (!name.trim()) {
      haptic.warn();
      Alert.alert('Give the vehicle a name');
      return;
    }
    const tankGallons = parseFloat(tank) > 0 ? parseFloat(tank) : null;
    const v: Vehicle = { id: existing?.id ?? newId(), name: name.trim(), gaugeWorks, tankGallons };
    update((s) => ({
      ...s,
      vehicles: existing ? s.vehicles.map((x) => (x.id === v.id ? v : x)) : [...s.vehicles, v],
      activeVehicleId: v.id,
    }));
    haptic.success();
    onClose();
  };

  const remove = () =>
    Alert.alert(`Delete ${existing?.name}?`, 'Its fill-ups are deleted too.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          haptic.thud();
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

          <Field label="Name" value={name} onChangeText={setName} placeholder="My car" />

          <Field label="Tank size (gallons) · for full-tank range" value={tank} onChangeText={setTank} placeholder="18.5" keyboardType="decimal-pad" />

          <Button label="Save" onPress={save} />
          {existing ? <Button label="Delete vehicle" kind="danger" onPress={remove} /> : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
