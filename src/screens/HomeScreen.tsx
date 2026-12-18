import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getDriveRoute } from '../../modules/commute-route';
import { ensureCoords } from '../actions';
import { Card, Divider, IconButton, PlaceBadge, SectionLabel, s as ui } from '../components/ui';
import { formatDuration, getHere, nearPlace } from '../geo';
import { useSettings } from '../storage';
import { C } from '../theme';
import type { LatLng, Place } from '../types';

type Props = {
  onStart: (placeId: string) => void;
  onSetup: () => void;
  onAddPlace: () => void;
};

function greeting() {
  const d = new Date();
  const day = d.toLocaleDateString('en-US', { weekday: 'long' });
  const h = d.getHours();
  const part = h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening';
  return `${day} ${part}`;
}

export default function HomeScreen({ onStart, onSetup, onAddPlace }: Props) {
  const { settings, update } = useSettings();
  const { places, contacts, radiusMiles } = settings;
  const [here, setHere] = useState<LatLng | null>(null);
  const [etas, setEtas] = useState<Record<string, number | null>>({});

  // Find where you are, look up any addresses we haven't located yet, then get drive times.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const me = await getHere();
      if (cancelled) return;
      setHere(me);
      for (const p of places) {
        const dest = await ensureCoords(p, update);
        if (cancelled || !me || !dest) continue;
        const route = await getDriveRoute(me, dest);
        if (!cancelled) setEtas((e) => ({ ...e, [p.id]: route ? route.seconds : null }));
      }
    })();
    return () => {
      cancelled = true;
    };
    // Re-run when the list of places changes (added, removed or moved).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [places.map((p) => `${p.id}:${p.address}`).join('|')]);

  const near = nearPlace(here, places, radiusMiles);

  // Suggest the trip whose check-in starts where you are (at Home → School), else the first one.
  const suggested: Place | undefined = useMemo(() => {
    if (near) {
      const fromHere = places.find((p) => p.onlyIfNearId === near.id && p.id !== near.id);
      if (fromHere) return fromHere;
      return places.find((p) => p.id !== near.id) ?? places[0];
    }
    return places[0];
  }, [near, places]);

  const others = places.filter((p) => p.id !== suggested?.id);
  const names = contacts.map((c) => c.name).filter(Boolean);
  const textLabel = names.length ? `Text ${names.join(' & ')}` : 'Check-in text';

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <ScrollView contentContainerStyle={st.scroll}>
        <View style={st.header}>
          <View style={{ gap: 4 }}>
            <Text style={st.kicker}>{greeting()}</Text>
            <Text style={st.title}>Where to?</Text>
          </View>
          <IconButton name="settings-outline" label="Setup" onPress={onSetup} />
        </View>

        {suggested ? (
          <Pressable accessibilityRole="button" onPress={() => onStart(suggested.id)} style={st.hero}>
            <View style={st.heroTop}>
              <PlaceBadge icon={suggested.icon} size={48} solid />
              {near ? (
                <Text style={st.heroChip}>You're at {near.name}</Text>
              ) : null}
            </View>
            <View style={{ gap: 4 }}>
              <Text style={st.heroName}>{suggested.name}</Text>
              <Text style={st.heroAddr} numberOfLines={1}>
                {suggested.address}
              </Text>
            </View>
            <View style={st.heroBottom}>
              <View style={{ gap: 2 }}>
                <Text style={st.heroLabel}>Drive time</Text>
                <Text style={st.heroEta}>{formatDuration(etas[suggested.id])}</Text>
              </View>
              <Text style={st.heroCta}>Start trip</Text>
            </View>
          </Pressable>
        ) : null}

        <View style={st.tiles}>
          {others.map((p) => (
            <Pressable key={p.id} accessibilityRole="button" onPress={() => onStart(p.id)} style={st.tile}>
              <PlaceBadge icon={p.icon} size={28} />
              <View>
                <Text style={st.tileName} numberOfLines={1}>
                  {p.name}
                </Text>
                <Text style={st.tileEta}>{formatDuration(etas[p.id])}</Text>
              </View>
            </Pressable>
          ))}
          <Pressable accessibilityRole="button" onPress={onAddPlace} style={[st.tile, st.addTile]}>
            <View style={st.addIcon}>
              <Ionicons name="add" size={18} color={C.sub} />
            </View>
            <View>
              <Text style={[st.tileName, { color: C.faint }]}>Add place</Text>
              <Text style={st.tileEta}>Any route</Text>
            </View>
          </Pressable>
        </View>

        <View style={{ gap: 10 }}>
          <SectionLabel>On this trip</SectionLabel>
          <Card>
            <View style={ui.row}>
              <Ionicons name="musical-notes-outline" size={22} color={C.purple} />
              <View style={{ flex: 1 }}>
                <Text style={ui.rowText}>Play music</Text>
                {!settings.musicUrl ? <Text style={ui.rowSub}>Add a playlist link in Setup</Text> : null}
              </View>
              <Switch
                value={settings.musicOn}
                onValueChange={(v) => update((x) => ({ ...x, musicOn: v }))}
                trackColor={{ true: C.green, false: C.line }}
              />
            </View>
            <Divider />
            <View style={ui.row}>
              <Ionicons name="chatbubble-outline" size={22} color={C.green} />
              <View style={{ flex: 1 }}>
                <Text style={ui.rowText}>{textLabel}</Text>
                <Text style={ui.rowSub}>Only when you're within {radiusMiles} mi of start</Text>
              </View>
              <Switch
                value={settings.textOn}
                onValueChange={(v) => update((x) => ({ ...x, textOn: v }))}
                trackColor={{ true: C.green, false: C.line }}
              />
            </View>
          </Card>
        </View>

        <Card style={{ padding: 16, gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Ionicons name="warning-outline" size={20} color={C.sub} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: C.text, fontSize: 16, fontWeight: '600' }}>Alerts on your route</Text>
              <Text style={ui.rowSub}>Live alerts aren't connected yet</Text>
            </View>
            {settings.groupUrl ? (
              <Pressable
                accessibilityRole="link"
                onPress={() => Linking.openURL(settings.groupUrl).catch(() => {})}
                style={st.groupLink}
                hitSlop={8}
              >
                <Text style={{ color: C.blue, fontSize: 14, fontWeight: '600' }}>See group</Text>
                <Ionicons name="arrow-up-outline" size={14} color={C.blue} style={{ transform: [{ rotate: '45deg' }] }} />
              </Pressable>
            ) : null}
          </View>
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  scroll: { padding: 20, paddingTop: 12, gap: 16, paddingBottom: 40 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  kicker: { color: C.sub, fontSize: 14, fontWeight: '500' },
  title: { color: C.text, fontSize: 34, fontWeight: '700', letterSpacing: -0.5 },
  hero: { backgroundColor: C.blueDeep, borderRadius: 24, padding: 22, gap: 14 },
  heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  heroChip: {
    color: C.blueSoft,
    backgroundColor: C.blueChip,
    fontSize: 13,
    fontWeight: '600',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    overflow: 'hidden',
  },
  heroName: { color: C.text, fontSize: 28, fontWeight: '700' },
  heroAddr: { color: C.blueSoft, fontSize: 15 },
  heroBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  heroLabel: { color: C.blueSoft, fontSize: 12, fontWeight: '600', letterSpacing: 0.8, textTransform: 'uppercase' },
  heroEta: { color: C.text, fontSize: 22, fontWeight: '600' },
  heroCta: {
    color: C.bg,
    backgroundColor: C.blue,
    fontSize: 15,
    fontWeight: '600',
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 14,
    overflow: 'hidden',
  },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { flexBasis: '31%', flexGrow: 1, backgroundColor: C.card, borderRadius: 18, padding: 14, gap: 8 },
  addTile: { backgroundColor: 'transparent', borderWidth: 2, borderStyle: 'dashed', borderColor: '#2E3540', padding: 12 },
  addIcon: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: C.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileName: { color: C.text, fontSize: 15, fontWeight: '600' },
  tileEta: { color: C.sub, fontSize: 13 },
  groupLink: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 32 },
});
