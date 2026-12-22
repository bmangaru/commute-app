import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, TextInputProps, View, ViewStyle } from 'react-native';
import { C, ICONS } from '../theme';
import type { PlaceIcon } from '../types';
import * as haptic from '../haptics';

export function SectionLabel({ children }: { children: React.ReactNode }) {
  return <Text style={s.section}>{children}</Text>;
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function Divider() {
  return <View style={s.divider} />;
}

/** A place's icon. Gas comes from Material Community Icons; the rest are Ionicons. */
export function PlaceGlyph({ icon, size, color }: { icon: PlaceIcon; size: number; color: string }) {
  const i = ICONS[icon] ?? ICONS.pin;
  if (icon === 'gas') return <MaterialCommunityIcons name={i.name as any} size={size} color={color} />;
  return <Ionicons name={i.name as any} size={size} color={color} />;
}

export function PlaceBadge({ icon, size = 32, solid = false }: { icon: PlaceIcon; size?: number; solid?: boolean }) {
  const i = ICONS[icon] ?? ICONS.pin;
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.29,
        backgroundColor: solid ? i.color : i.deep,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <PlaceGlyph icon={icon} size={size * 0.55} color={solid ? C.bg : i.color} />
    </View>
  );
}

export function IconButton({
  name,
  label,
  onPress,
}: {
  name: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={s.iconBtn} hitSlop={6}>
      <Ionicons name={name} size={20} color={C.text} />
    </Pressable>
  );
}

export function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      style={[s.chip, selected && { backgroundColor: C.blue }]}
    >
      <Text style={[s.chipText, selected && { color: C.bg }]}>{label}</Text>
    </Pressable>
  );
}

export function Button({
  label,
  onPress,
  kind = 'primary',
  style,
}: {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger';
  style?: ViewStyle;
}) {
  const bg = kind === 'primary' ? C.blue : C.card;
  const fg = kind === 'primary' ? C.bg : kind === 'danger' ? C.red : C.text;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={[s.button, { backgroundColor: bg }, style]}>
      <Text style={[s.buttonText, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.fieldLabel}>{label}</Text>
      <TextInput placeholderTextColor="#6B7482" style={s.input} {...props} />
    </View>
  );
}

export const s = StyleSheet.create({
  section: {
    fontSize: 13,
    color: C.sub,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginLeft: 4,
  },
  card: { backgroundColor: C.card, borderRadius: 18 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: '#333A46', marginLeft: 16 },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: C.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999, backgroundColor: C.line },
  chipText: { color: C.text, fontSize: 14, fontWeight: '600' },
  button: { height: 54, borderRadius: 16, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  buttonText: { fontSize: 16, fontWeight: '600' },
  fieldLabel: { color: C.sub, fontSize: 13, fontWeight: '600' },
  input: {
    backgroundColor: C.card,
    color: C.text,
    fontSize: 16,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, minHeight: 52 },
  rowText: { color: C.text, fontSize: 16 },
  rowSub: { color: C.sub, fontSize: 13 },
});
