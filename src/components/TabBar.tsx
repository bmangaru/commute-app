import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C } from '../theme';

export type Tab = 'news' | 'drive' | 'music' | 'fuel';

const TABS: { key: Tab; label: string; icon: string; iconOn: string }[] = [
  { key: 'news', label: 'Conditions', icon: 'partly-sunny-outline', iconOn: 'partly-sunny' },
  { key: 'drive', label: 'Drive', icon: 'map-outline', iconOn: 'map' },
  { key: 'music', label: 'Music', icon: 'musical-notes-outline', iconOn: 'musical-notes' },
  { key: 'fuel', label: 'Fuel', icon: 'speedometer-outline', iconOn: 'speedometer' },
];

export const TAB_BAR_HEIGHT = 56;

export function useTabBarHeight() {
  return TAB_BAR_HEIGHT + useSafeAreaInsets().bottom;
}

export default function TabBar({ tab, onChange }: { tab: Tab; onChange: (t: Tab) => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[st.bar, { height: TAB_BAR_HEIGHT + insets.bottom, paddingBottom: insets.bottom }]} accessibilityRole="tablist">
      {TABS.map((t) => {
        const on = t.key === tab;
        return (
          <Pressable
            key={t.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(t.key)}
            style={st.item}
          >
            <Ionicons name={(on ? t.iconOn : t.icon) as any} size={24} color={on ? C.blue : '#7D8794'} />
            <Text style={[st.label, { color: on ? C.blue : '#7D8794' }]}>{t.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const st = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    backgroundColor: '#0B0E13',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#2A313B',
  },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, paddingTop: 6 },
  label: { fontSize: 11, fontWeight: '600' },
});
