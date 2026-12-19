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
import { getWeather, Weather } from '../../modules/commute-route';
import { getNearbyAlerts, RoadAlert, sortByDistance } from '../alerts';
import { Chip, IconButton } from '../components/ui';
import WeatherPanel from '../components/WeatherPanel';
import { getHere, milesBetween } from '../geo';
import { Advisory, filterNews, getDutchessWarnings, getNews, getNysdotAdvisories, MAX_AGE_DAYS, NYSDOT_REGION8_URL, Story, storyDate, WeatherWarning } from '../news';
import { useSettings } from '../storage';
import { C } from '../theme';
import type { LatLng, NewsFilter } from '../types';

const PAD = 20;
const CAROUSEL_MAX = 10;

export default function NewsScreen({ bottomInset, onSetup, onShowAlerts }: { bottomInset: number; onSetup: () => void; onShowAlerts: () => void }) {
  const { settings } = useSettings();
  const { width } = useWindowDimensions();
  const cardW = width - PAD * 2;

  const [stories, setStories] = useState<Story[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [page, setPage] = useState(0);
  const [here, setHere] = useState<LatLng | null>(null);
  const [alerts, setAlerts] = useState<RoadAlert[]>([]);
  const [alertsOn, setAlertsOn] = useState(false);
  const [warnings, setWarnings] = useState<WeatherWarning[]>([]);
  // undefined = loading, null = NYSDOT couldn't be reached
  const [advisories, setAdvisories] = useState<Advisory[] | null | undefined>(undefined);
  const [allAdvisories, setAllAdvisories] = useState(false);
  const [checkedAt, setCheckedAt] = useState<number | null>(null);
  const [weather, setWeather] = useState<Weather | null | undefined>(undefined);
  // Weather first: it's where most updates come from.
  const [filter, setFilter] = useState<NewsFilter>('weather');
  const carousel = useRef<ScrollView>(null);

  // Stories and weather warnings load separately, so a slow source can't hold up the other.
  const load = useCallback(async () => {
    getDutchessWarnings().then(setWarnings);
    getNysdotAdvisories().then(setAdvisories);
    setStories(await getNews());
    setCheckedAt(Date.now());
  }, []);

  useEffect(() => {
    load();
    getHere().then(setHere);
  }, [load]);

  // Current conditions for where you are (Apple Weather).
  useEffect(() => {
    if (here) getWeather(here).then(setWeather);
  }, [here]);

  useEffect(() => {
    getNearbyAlerts(settings.alertsSource, here).then((r) => {
      setAlertsOn(r.connected);
      setAlerts(sortByDistance(r.alerts, here));
    });
  }, [settings.alertsSource, here]);

  const refresh = async () => {
    setRefreshing(true);
    if (here) getWeather(here).then(setWeather);
    await load();
    setRefreshing(false);
  };

  const shown = filterNews(stories ?? [], filter);
  const top = shown.slice(0, CAROUSEL_MAX);

  // Back to the first story whenever the filter changes.
  useEffect(() => {
    setPage(0);
    carousel.current?.scrollTo({ x: 0, animated: false });
  }, [filter]);

  const goTo = (i: number) => {
    const next = Math.max(0, Math.min(top.length - 1, i));
    setPage(next);
    carousel.current?.scrollTo({ x: next * cardW, animated: true });
  };

  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    setPage(Math.round(e.nativeEvent.contentOffset.x / cardW));
  };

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
          <Text style={st.h2}>Dutchess County</Text>
          {!showAll && shown.length > 1 ? (
            <Pressable onPress={() => setShowAll(true)} hitSlop={8}>
              <Text style={{ color: C.blue, fontSize: 15, fontWeight: '700' }}>See all ›</Text>
            </Pressable>
          ) : null}
        </View>

        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Chip label={warnings.length ? `Weather · ${warnings.length} warning${warnings.length > 1 ? 's' : ''}` : 'Weather'} selected={filter === 'weather'} onPress={() => setFilter('weather')} />
          <Chip label="Traffic" selected={filter === 'roads'} onPress={() => setFilter('roads')} />
        </View>

        {filter === 'weather' && warnings.length === 0 && checkedAt ? (
          <View style={[st.card, st.linkRow, { backgroundColor: '#14261B' }]}>
            <Ionicons name="checkmark-circle" size={22} color="#5FD47E" />
            <Text style={{ color: '#CFF5DA', fontSize: 15, fontWeight: '600', flex: 1 }}>No weather warnings for Dutchess County</Text>
          </View>
        ) : null}

        {filter === 'weather'
          ? warnings.map((w) => (
              <Pressable key={w.id} accessibilityRole="link" onPress={() => Linking.openURL(w.url).catch(() => {})} style={st.warning}>
                <Ionicons name="warning" size={22} color="#FF8A80" />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: '#FFD3CF', fontSize: 16, fontWeight: '700' }}>{w.event}</Text>
                  {w.headline ? (
                    <Text style={{ color: '#E0A9A3', fontSize: 13, lineHeight: 18 }} numberOfLines={3}>
                      {w.headline}
                    </Text>
                  ) : null}
                  <Text style={{ color: '#E0A9A3', fontSize: 12 }}>National Weather Service · Dutchess County</Text>
                </View>
              </Pressable>
            ))
          : null}

        {filter === 'weather' ? (
          weather ? (
            <WeatherPanel w={weather} showAlerts={false} />
          ) : weather === undefined ? (
            <ActivityIndicator color={C.sub} style={{ paddingVertical: 24 }} />
          ) : null
        ) : null}

        {filter === 'weather' ? <Text style={[st.h2, { marginTop: 6 }]}>Weather news</Text> : null}

        {stories == null ? (
          <View style={{ paddingVertical: 80, alignItems: 'center' }}>
            <ActivityIndicator color={C.sub} />
          </View>
        ) : shown.length === 0 && filter === 'weather' && stories.length > 0 ? (
          <Text style={{ color: C.sub, fontSize: 14 }}>No weather stories from Spectrum in the last {MAX_AGE_DAYS} days.</Text>
        ) : shown.length === 0 ? (
          <View style={[st.card, { padding: 20, gap: 6 }]}>
            <Text style={{ color: C.text, fontSize: 16, fontWeight: '600' }}>
              {stories.length === 0 ? "Couldn't load the news" : filter === 'roads' ? 'No Dutchess traffic news this week' : 'No weather news this week'}
            </Text>
            <Text style={{ color: C.sub, fontSize: 14 }}>
              {stories.length === 0
                ? 'Check your connection and pull down to try again.'
                : `Checked ${stories.length} Spectrum stories${checkedAt ? ` at ${new Date(checkedAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}` : ''}. None were about Dutchess ${filter === 'roads' ? 'roads' : 'weather'} in the last ${MAX_AGE_DAYS} days.`}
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

        {filter === 'roads' ? (
          <View style={{ gap: 10, marginTop: 6 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={st.h2}>Planned closures</Text>
              <Pressable onPress={() => Linking.openURL(NYSDOT_REGION8_URL).catch(() => {})} hitSlop={8}>
                <Text style={{ color: C.blue, fontSize: 15, fontWeight: '700' }}>NYSDOT ›</Text>
              </Pressable>
            </View>
            {advisories === undefined ? (
              <ActivityIndicator color={C.sub} style={{ paddingVertical: 20 }} />
            ) : advisories === null || advisories.length === 0 ? (
              <Pressable accessibilityRole="link" onPress={() => Linking.openURL(NYSDOT_REGION8_URL).catch(() => {})} style={[st.card, st.linkRow]}>
                <Ionicons name="construct-outline" size={22} color={C.orange} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: C.text, fontSize: 16, fontWeight: '600' }}>
                    {advisories === null ? "Couldn't load NYSDOT" : `No Hudson Valley closures posted in the last ${MAX_AGE_DAYS} days`}
                  </Text>
                  <Text style={{ color: C.sub, fontSize: 13 }}>Open the travel advisories on dot.ny.gov</Text>
                </View>
                <Ionicons name="open-outline" size={18} color={C.sub} />
              </Pressable>
            ) : (
              <>
                {(allAdvisories ? advisories : advisories.slice(0, 5)).map((a) => (
                  <AdvisoryCard key={a.id} advisory={a} />
                ))}
                {advisories.length > 5 ? (
                  <Pressable onPress={() => setAllAdvisories((v) => !v)} style={{ alignSelf: 'center', padding: 8 }} hitSlop={8}>
                    <Text style={{ color: C.blue, fontSize: 15, fontWeight: '700' }}>
                      {allAdvisories ? 'Show fewer' : `Show all ${advisories.length}`}
                    </Text>
                  </Pressable>
                ) : null}
              </>
            )}
          </View>
        ) : null}

        <Text style={{ color: '#6B7482', fontSize: 12, textAlign: 'center', marginTop: 4 }}>
          {filter === 'weather'
            ? 'Dutchess County warnings from the National Weather Service and forecasts from Spectrum News 1.'
            : 'Dutchess County stories from Spectrum News 1. Hudson Valley closures from NYSDOT, Dutchess first.'}{' '}
          Pull down to refresh.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function AdvisoryCard({ advisory }: { advisory: Advisory }) {
  const when = new Date(advisory.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return (
    <Pressable accessibilityRole="link" onPress={() => Linking.openURL(advisory.link).catch(() => {})} style={[st.card, st.advisory]}>
      <View style={st.advisoryIcon}>
        <Ionicons name="construct" size={20} color={C.orange} />
      </View>
      <View style={{ flex: 1, gap: 6 }}>
        <Text style={{ color: C.text, fontSize: 16, fontWeight: '600', lineHeight: 21 }}>{advisory.title}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {advisory.dutchess ? (
            <Text style={st.dutchessChip}>DUTCHESS</Text>
          ) : advisory.county ? (
            <Text style={st.countyChip}>{advisory.county.toUpperCase()}</Text>
          ) : null}
          <Text style={{ color: C.sub, fontSize: 13 }}>NYSDOT · {when}</Text>
        </View>
      </View>
      <Ionicons name="chevron-forward" size={18} color={C.sub} />
    </Pressable>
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
  warning: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 14, borderRadius: 16, backgroundColor: '#3A1D1D', borderWidth: 1, borderColor: '#6B2C2C' },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  advisory: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16 },
  advisoryIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: C.orangeDeep, alignItems: 'center', justifyContent: 'center' },
  dutchessChip: { color: '#3A2A17', backgroundColor: C.orange, fontSize: 11, fontWeight: '800', letterSpacing: 0.6, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, overflow: 'hidden' },
  countyChip: { color: C.faint, backgroundColor: C.line, fontSize: 11, fontWeight: '700', letterSpacing: 0.6, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, overflow: 'hidden' },
  pager: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 24 },
  arrow: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: '#39414D', alignItems: 'center', justifyContent: 'center' },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#39414D' },
});
