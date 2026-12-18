import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Card, IconButton, s as ui } from '../components/ui';
import { useSettings } from '../storage';
import { C } from '../theme';

/** Placeholder until the next build adds in-app playback of your "Commute" playlist. */
export default function MusicScreen({ bottomInset, onSetup }: { bottomInset: number; onSetup: () => void }) {
  const { settings } = useSettings();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 8, paddingBottom: bottomInset + 24, gap: 16 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={{ color: C.text, fontSize: 32, fontWeight: '700' }}>Music</Text>
          <IconButton name="settings-outline" label="Setup" onPress={onSetup} />
        </View>

        <Card style={{ padding: 24, alignItems: 'center', gap: 12 }}>
          <View style={{ width: 72, height: 72, borderRadius: 18, backgroundColor: C.purpleDeep, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="musical-notes" size={34} color={C.purple} />
          </View>
          <Text style={{ color: C.text, fontSize: 20, fontWeight: '700', textAlign: 'center' }}>Your music is coming</Text>
          <Text style={{ color: C.sub, fontSize: 15, lineHeight: 22, textAlign: 'center' }}>
            Put your songs in a playlist called "Commute" in the Music app. The next update plays it right here, picks up where
            you left off and won't repeat a song until you've heard them all.
          </Text>
        </Card>

        <Card style={{ padding: 16, gap: 10 }}>
          {['Plays inside Commute, no other app opens', 'Keeps playing when Waze is open', 'Play, pause and skip here, in CarPlay and on the Lock Screen'].map((t) => (
            <View key={t} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
              <Ionicons name="checkmark-circle" size={20} color={C.purple} />
              <Text style={[ui.rowText, { flex: 1, fontSize: 15 }]}>{t}</Text>
            </View>
          ))}
        </Card>

        {settings.musicUrl ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => Linking.openURL(settings.musicUrl).catch(() => {})}
            style={{ height: 52, borderRadius: 14, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center' }}
          >
            <Text style={{ color: C.text, fontSize: 16, fontWeight: '600' }}>Open my music link for now</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
