import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import type { MusicState } from '../../modules/commute-route';
import { clock } from '../music';
import { C } from '../theme';
import * as haptic from '../haptics';
import Animated from 'react-native-reanimated';
import { rowIn } from '../motion';

type Props = {
  state: MusicState | null;
  playlist: string;
  onControl: (a: 'pause' | 'resume' | 'next' | 'previous') => void;
  onStart: () => void;
  big?: boolean;
};

/** Song, place in the no-repeat shuffle, progress and back / play-pause / skip. */
export default function NowPlaying({ state, playlist, onControl, onStart, big = false }: Props) {
  const has = !!state?.title;
  const pct = has && state!.duration ? Math.min(1, state!.position / state!.duration) : 0;
  const art = big ? 120 : 52;

  return (
    <View style={[st.card, big && { padding: 20, gap: 16 }]}>
      {/* A new song cross-fades in. */}
      <Animated.View key={state?.title ?? 'none'} entering={rowIn} style={[st.row, big && { flexDirection: 'column', alignItems: 'center' }]}>
        {state?.artwork ? (
          <Image source={{ uri: state.artwork }} style={{ width: art, height: art, borderRadius: big ? 20 : 12 }} />
        ) : (
          <View style={[st.art, { width: art, height: art, borderRadius: big ? 20 : 12 }]}>
            <Ionicons name="musical-notes" size={big ? 48 : 24} color={C.purple} />
          </View>
        )}
        <View style={[{ flex: 1, gap: 2, minWidth: 0 }, big && { alignItems: 'center', flex: 0 }]}>
          <Text style={[st.title, big && { fontSize: 22, textAlign: 'center' }]} numberOfLines={1}>
            {has ? state!.title : `Your "${playlist}" playlist`}
          </Text>
          <Text style={[st.artist, big && { fontSize: 16, textAlign: 'center' }]} numberOfLines={1}>
            {has ? state!.artist || ' ' : 'Not playing'}
          </Text>
          {state?.index && state.total ? (
            <Text style={st.place}>
              {playlist} · {state.index.toLocaleString()} of {state.total.toLocaleString()} · no repeats
            </Text>
          ) : null}
        </View>
      </Animated.View>

      {has ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={st.time}>{clock(state!.position)}</Text>
          <View style={st.track}>
            <View style={[st.fill, { width: `${Math.round(pct * 100)}%` }]} />
          </View>
          <Text style={st.time}>{clock(state!.duration)}</Text>
        </View>
      ) : null}

      <View style={st.controls}>
        <Pressable accessibilityRole="button" accessibilityLabel="Previous song" onPress={() => ctl(onControl, 'previous')} disabled={!has} style={st.small} hitSlop={6}>
          <Ionicons name="play-skip-back" size={24} color={has ? C.text : '#4A5260'} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={state?.isPlaying ? 'Pause' : 'Play'}
          onPress={() => (has ? ctl(onControl, state!.isPlaying ? 'pause' : 'resume') : go(onStart))}
          style={st.play}
        >
          <Ionicons name={state?.isPlaying ? 'pause' : 'play'} size={26} color={C.bg} style={!state?.isPlaying ? { marginLeft: 3 } : undefined} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Next song" onPress={() => ctl(onControl, 'next')} disabled={!has} style={st.small} hitSlop={6}>
          <Ionicons name="play-skip-forward" size={24} color={has ? C.text : '#4A5260'} />
        </Pressable>
      </View>
    </View>
  );
}

/**
 * One slim row: cover, song, play/pause and skip. Same as Lift's. Tapping the card opens the
 * full Music page; the play/pause and skip buttons work right here.
 */
export function MiniPlayer({ state, playlist, onControl, onStart, onOpen }: Omit<Props, 'big'> & { onOpen?: () => void }) {
  const has = !!state?.title;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Open music"
      onPress={onOpen && (() => go(onOpen))}
      style={[st.card, { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }]}
    >
      <Animated.View key={state?.title ?? 'none'} entering={rowIn} style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      {state?.artwork ? (
        <Image source={{ uri: state.artwork }} style={{ width: 40, height: 40, borderRadius: 8 }} />
      ) : (
        <View style={[st.art, { width: 40, height: 40, borderRadius: 8 }]}>
          <Ionicons name="musical-notes" size={18} color={C.purple} />
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={st.title} numberOfLines={1}>
          {has ? state!.title : `Your "${playlist}" playlist`}
        </Text>
        <Text style={st.artist} numberOfLines={1}>
          {has ? state!.artist || ' ' : 'Not playing'}
        </Text>
      </View>
      </Animated.View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={state?.isPlaying ? 'Pause' : 'Play'}
        onPress={() => (has ? ctl(onControl, state!.isPlaying ? 'pause' : 'resume') : go(onStart))}
        style={st.small}
      >
        <Ionicons name={state?.isPlaying ? 'pause' : 'play'} size={26} color={C.text} />
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Next song" onPress={() => ctl(onControl, 'next')} disabled={!has} style={st.small}>
        <Ionicons name="play-skip-forward" size={24} color={has ? C.text : '#4A5260'} />
      </Pressable>
    </Pressable>
  );
}

const st = StyleSheet.create({
  card: { backgroundColor: C.card, borderRadius: 18, padding: 14, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  art: { backgroundColor: C.purpleDeep, alignItems: 'center', justifyContent: 'center' },
  title: { color: C.text, fontSize: 16, fontWeight: '600' },
  artist: { color: C.sub, fontSize: 14 },
  place: { color: C.purple, fontSize: 12, fontWeight: '600' },
  time: { color: C.sub, fontSize: 11, width: 34, textAlign: 'center' },
  track: { flex: 1, height: 4, borderRadius: 2, backgroundColor: C.line, overflow: 'hidden' },
  fill: { height: 4, borderRadius: 2, backgroundColor: C.purple },
  controls: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 36 },
  small: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  play: { width: 58, height: 58, borderRadius: 29, backgroundColor: C.text, alignItems: 'center', justifyContent: 'center' },
});

/** Every player button gives the same light tap. */
function ctl(onControl: Props['onControl'], a: Parameters<Props['onControl']>[0]) {
  haptic.tap();
  onControl(a);
}
function go(fn: () => void) {
  haptic.tap();
  fn();
}
