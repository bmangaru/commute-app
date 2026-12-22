import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { FoundPlace, searchPlaces, searchSuggest, Suggestion } from '../../modules/commute-route';
import { geocode, milesBetween } from '../geo';
import * as haptic from '../haptics';
import { FLICK, glideMs, timing } from '../motion';
import { kindOf, shortAddress } from '../placeKinds';
import { C } from '../theme';
import type { LatLng } from '../types';
import { s as ui } from './ui';

/**
 * Apple Maps suggestions for what you've typed, like the Apple Maps search box.
 * `found` is only used by older builds without suggestions: plain search results instead.
 */
export function useSuggestions(query: string, here: LatLng | null) {
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [found, setFound] = useState<FoundPlace[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setSuggestions([]);
      setFound([]);
      setLoading(false);
      return;
    }
    let live = true;
    setLoading(true);
    const t = setTimeout(async () => {
      const near = here ?? { latitude: 41.7, longitude: -73.92 };
      const r = await searchSuggest(q, near);
      if (!live) return;
      if (r) {
        // Ignore answers for something you've already typed past.
        if (r.query.trim() === q) setSuggestions(r.items);
        setFound([]);
      } else {
        // Older build / Expo Go: plain search, or an address lookup.
        let list = here ? await searchPlaces(q, here) : null;
        if (list == null) {
          const c = await geocode(q);
          list = c ? [{ name: q, address: q, ...c }] : [];
        }
        if (!live) return;
        setFound(list);
      }
      setLoading(false);
    }, 120);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [query, here]);

  return { suggestions, found, loading };
}

/** A round icon like Apple Maps' result icons. */
export function RoundIcon({ name, color }: { name: string; color: string }) {
  return (
    <View style={[st.round, { backgroundColor: color }]}>
      <Ionicons name={name as any} size={18} color="#fff" />
    </View>
  );
}

/** "Lowe's · Search Nearby" or a single place / address. */
export function SuggestionRow({ s, onPress }: { s: Suggestion; onPress: () => void }) {
  const nearby = s.kind === 'query';
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [ui.row, pressed && { opacity: 0.7 }]}>
      <RoundIcon name={nearby ? 'search' : 'location'} color={nearby ? '#6B7482' : '#E8506B'} />
      <View style={{ flex: 1 }}>
        <Text style={ui.rowText} numberOfLines={1}>{s.title}</Text>
        <Text style={ui.rowSub} numberOfLines={1}>{nearby ? 'Search Nearby' : shortAddress(s.subtitle)}</Text>
      </View>
    </Pressable>
  );
}

/** A place with its type icon, distance and address. */
export function FoundRow({ f, here, onPress }: { f: FoundPlace; here: LatLng | null; onPress: () => void }) {
  const k = kindOf(f);
  const miles = here ? milesBetween(here, f) : null;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [ui.row, pressed && { opacity: 0.7 }]}>
      <RoundIcon name={k.icon} color={k.color} />
      <View style={{ flex: 1 }}>
        <Text style={ui.rowText} numberOfLines={1}>{f.name}</Text>
        <Text style={ui.rowSub} numberOfLines={1}>
          {miles != null ? `${miles < 10 ? miles.toFixed(1) : Math.round(miles)} mi · ` : ''}
          {shortAddress(f.address)}
        </Text>
      </View>
    </Pressable>
  );
}

const DELETE_W = 88;

/**
 * Swipe a row left to show Delete, or swipe it all the way to delete it at once.
 * Glides like the rest of the app (no bounce).
 */
export function SwipeToDelete({ onDelete, children }: { onDelete: () => void; children: React.ReactNode }) {
  const x = useSharedValue(0);
  const start = useSharedValue(0);
  const width = useSharedValue(360);

  const gone = () => {
    haptic.thud();
    onDelete();
  };

  const pan = Gesture.Pan()
    .activeOffsetX([-12, 12])
    .failOffsetY([-10, 10])
    .onStart(() => {
      start.value = x.value;
    })
    .onUpdate((e) => {
      x.value = Math.min(0, Math.max(-width.value, start.value + e.translationX));
    })
    .onEnd((e) => {
      const v = e.velocityX;
      let to = 0;
      if (x.value < -width.value * 0.6) to = -width.value;
      else if (v < -FLICK || x.value < -DELETE_W / 2) to = -DELETE_W;
      if (v > FLICK) to = 0;
      const full = to === -width.value;
      x.value = withTiming(to, timing(glideMs(to - x.value, v) || 1), (done) => {
        if (done && full) runOnJS(gone)();
      });
    });

  const rowStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const backStyle = useAnimatedStyle(() => ({ width: Math.max(DELETE_W, -x.value) }));

  return (
    <View
      style={{ overflow: 'hidden' }}
      onLayout={(e: LayoutChangeEvent) => {
        width.value = e.nativeEvent.layout.width;
      }}
    >
      <Animated.View style={[st.deleteBack, backStyle]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Delete"
          onPress={() => {
            x.value = withTiming(-width.value, timing(), (done) => {
              if (done) runOnJS(gone)();
            });
          }}
          style={st.deleteBtn}
        >
          <Text style={{ color: '#fff', fontSize: 15, fontWeight: '700' }}>Delete</Text>
        </Pressable>
      </Animated.View>
      <GestureDetector gesture={pan}>
        <Animated.View style={[{ backgroundColor: C.card }, rowStyle]}>{children}</Animated.View>
      </GestureDetector>
    </View>
  );
}

const st = StyleSheet.create({
  round: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  deleteBack: { position: 'absolute', right: 0, top: 0, bottom: 0, backgroundColor: '#E5483D', alignItems: 'flex-end' },
  deleteBtn: { width: DELETE_W, flex: 1, alignItems: 'center', justifyContent: 'center' },
});
