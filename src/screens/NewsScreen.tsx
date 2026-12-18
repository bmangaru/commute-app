import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getNearbyAlerts, RoadAlert, sortByDistance } from '../alerts';
import { Chip, IconButton } from '../components/ui';
import { getHere, milesBetween } from '../geo';
import { filterNews, getNews, Story, storyDate } from '../news';
import { useSettings } from '../storage';
import { C } from '../theme';
import type { LatLng, NewsFilter } from '../types';

const PAD = 20;
const CAROUSEL_MAX = 10;

export default function NewsScreen({ bottomInset, onSetup, onShowAlerts }: { bottomInset: number; onSetup: () => void; onShowAlerts: () => void }) {
  const { settings, update } = useSettings();
  const { width } = useWindowDimensions();
  const cardW = width - PAD * 2;

  const [stories, setStories] = useState<Story[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [page, setPage] = useState(0);
  const [here, setHere] = useState<LatLng | null>(null);
  const [alerts, setAlerts] = useState<RoadAlert[]>([]);
  const [alertsOn, setAlertsOn] = useState(false);
  const carousel = useRef<ScrollView>(null);

  const load = useCallback(async () => {
    const news = await getNews();
    setStories(news);
  }, []);

  useEffect(() => {
    load();
    getHere().then(setHere);
  }, [load]);

  useEffect(() => {
    getNearbyAlerts(settings.alertsSource, here).then((r) => {
      setAlertsOn(r.connected);
      setAlerts(sortByDistance(r.alerts, here));
    });
  }, [settings.alertsSource, here]);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const shown = filterNews(stories ?? [], settings.newsFilter);
  const top = shown.slice(0, CAROUSEL_MAX);

  // Back to the first story whenever the filter changes.
  useEffect(() => {
    setPage(0);
    carousel.current?.scrollTo({ x: 0, animated: false });
  }, [settings.newsFilter]);

  const goTo = (i: number) => {
    const next = Math.max(0, Math.min(top.length - 1, i));
    setPage(next);
    carousel.current?.scrollTo({ x: next * cardW, animated: true });
  };

  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    setPage(Math.round(e.nativeEvent.contentOffset.x / cardW));
  };

  const setFilter = (f: NewsFilter) => update((s) => ({ ...s, newsFilter: f }));
  const nearest = alerts[0];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: PAD, paddingTop: 8, paddingBottom: bottomInset + 24, gap: 14 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={C.sub} />}
      >
        <View style={st.header}>
          <Text style={st.h1}>{showAll ? 'All news' : 'News'}</Text>
          {showAll ? (
            <IconButton name="chevron-back" label="Back" onPress={() => setShowAll(false)} />
          ) : (
            <IconButton name="settings-outline" label="Setup" onPress={onSetup} />
          )}
        </View>

        {!showAll ? (
          <Pressable accessibilityRole="button" onPress={onShowAlerts} style={[st.alertBar, !alertsOn && { backgroundColor: C.card }]}>
            <Ionicons name={alertsOn && alerts.length ? 'warning-outline' : 'time-outline'} size={22} color={alertsOn && alerts.length ? C.orange : C.sub} />
            <View style={{ flex: 1 }}>
              {!alertsOn ? (
                <>
                  <Text style={[st.alertTitle, { color: C.text }]}>511NY alerts coming soon</Text>
                  <Text style={[st.alertSub, { color: C.sub }]}>Turn on sample alerts in Setup to preview</Text>
                </>
              ) : nearest ? (
                <>
                  <Text style={st.alertTitle}>
                    {alerts.length} alert{alerts.length > 1 ? 's' : ''} near you
                  </Text>
                  <Text style={st.alertSub} numberOfLines={1}>
                    {nearest.title} · {nearest.road}
                    {here ? ` · ${milesBetween(here, nearest).toFixed(1)} mi` : ''} · {nearest.source}
                  </Text>
                </>
              ) : (
                <Text style={[st.alertTitle, { color: '#CFF5DA' }]}>No alerts near you</Text>
              )}
            </View>
            <Ionicons name="chevron-forward" size={18} color={alertsOn && alerts.length ? '#D9B48A' : C.sub} />
          </Pressable>
        ) : null}

        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
          <Text style={st.h2}>Local news</Text>
          {!showAll && shown.length > 1 ? (
            <Pressable onPress={() => setShowAll(true)} hitSlop={8}>
              <Text style={{ color: C.blue, fontSize: 15, fontWeight: '700' }}>See all ›</Text>
            </Pressable>
          ) : null}
        </View>

        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Chip label="All" selected={settings.newsFilter === 'all'} onPress={() => setFilter('all')} />
          <Chip label="Roads & traffic" selected={settings.newsFilter === 'roads'} onPress={() => setFilter('roads')} />
          <Chip label="Weather" selected={settings.newsFilter === 'weather'} onPress={() => setFilter('weather')} />
        </View>

        {stories == null ? (
          <View style={{ paddingVertical: 80, alignItems: 'center' }}>
            <ActivityIndicator color={C.sub} />
          </View>
        ) : shown.length === 0 ? (
          <View style={[st.card, { padding: 20, gap: 6 }]}>
            <Text style={{ color: C.text, fontSize: 16, fontWeight: '600' }}>
              {stories.length === 0 ? "Couldn't load the news" : 'No stories like that right now'}
            </Text>
            <Text style={{ color: C.sub, fontSize: 14 }}>
              {stories.length === 0 ? 'Check your connection and pull down to try again.' : 'Try "All" to see every local story.'}
            </Text>
          </View>
        ) : showAll ? (
          shown.map((s) => <StoryCard key={s.id} story={s} width={cardW} />)
        ) : (
          <>
            <ScrollView
              ref={carousel}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              onMomentumScrollEnd={onScrollEnd}
              style={{ width: cardW, borderRadius: 20 }}
            >
              {top.map((s) => (
                <StoryCard key={s.id} story={s} width={cardW} />
              ))}
            </ScrollView>
            {top.length > 1 ? (
              <View style={st.pager}>
                <Pressable accessibilityRole="button" accessibilityLabel="Previous story" onPress={() => goTo(page - 1)} style={st.arrow}>
                  <Ionicons name="chevron-back" size={18} color={page > 0 ? C.blue : '#39414D'} />
                </Pressable>
                <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                  {top.map((s, i) => (
                    <View key={s.id} style={[st.dot, i === page && { width: 22, backgroundColor: C.blue }]} />
                  ))}
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel="Next story" onPress={() => goTo(page + 1)} style={st.arrow}>
                  <Ionicons name="chevron-forward" size={18} color={page < top.length - 1 ? C.blue : '#39414D'} />
                </Pressable>
              </View>
            ) : null}
          </>
        )}

        <Text style={{ color: '#6B7482', fontSize: 12, textAlign: 'center', marginTop: 4 }}>
          Headlines from Spectrum News 1 Hudson Valley. Pull down to refresh.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function StoryCard({ story, width }: { story: Story; width: number }) {
  const [imgFailed, setImgFailed] = useState(false);
  const open = () => Linking.openURL(story.link).catch(() => {});
  return (
    <Pressable accessibilityRole="link" onPress={open} style={[st.card, { width }]}>
      {story.image && !imgFailed ? (
        <Image source={{ uri: story.image }} style={st.photo} resizeMode="cover" onError={() => setImgFailed(true)} />
      ) : (
        <View style={[st.photo, { alignItems: 'center', justifyContent: 'center' }]}>
          <Ionicons name="newspaper-outline" size={40} color="#4A5260" />
        </View>
      )}
      <View style={{ padding: 18, paddingTop: 16, gap: 6 }}>
        <Text style={st.kicker}>
          {story.source.toUpperCase()} · {storyDate(story.date)}
        </Text>
        <Text style={st.headline} numberOfLines={3}>
          {story.title}
        </Text>
        {story.summary ? (
          <Text style={st.summary} numberOfLines={3}>
            {story.summary}
          </Text>
        ) : null}
        <Text style={{ color: C.blue, fontSize: 16, fontWeight: '700', marginTop: 4 }}>Read article ›</Text>
      </View>
    </Pressable>
  );
}

const st = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  h1: { color: C.text, fontSize: 32, fontWeight: '700' },
  h2: { color: C.text, fontSize: 20, fontWeight: '700' },
  alertBar: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, backgroundColor: '#33240F' },
  alertTitle: { color: '#FFE2BF', fontSize: 15, fontWeight: '600' },
  alertSub: { color: '#D9B48A', fontSize: 13 },
  card: { backgroundColor: C.card, borderRadius: 20, overflow: 'hidden' },
  photo: { width: '100%', height: 200, backgroundColor: '#2A3340' },
  kicker: { color: C.orange, fontSize: 12, fontWeight: '700', letterSpacing: 1.2 },
  headline: { color: C.text, fontSize: 22, fontWeight: '700', lineHeight: 28 },
  summary: { color: C.sub, fontSize: 15, lineHeight: 22 },
  pager: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 24 },
  arrow: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: '#39414D', alignItems: 'center', justifyContent: 'center' },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#39414D' },
});
