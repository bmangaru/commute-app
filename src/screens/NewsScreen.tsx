import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getWeather, Weather } from '../../modules/commute-route';
import { getNearbyAlerts, RoadAlert, sortByDistance } from '../alerts';
import { Chip, IconButton } from '../components/ui';
import WeatherPanel from '../components/WeatherPanel';
import { getHere, milesBetween } from '../geo';
import {
  ADVISORY_MAX_DAYS,
  Advisory,
  advisoryMiles,
  getDutchessWarnings,
  getNysdotAdvisories,
  locateAdvisories,
  NEAR_MILES,
  NYSDOT_REGION8_URL,
  sortAdvisories,
  WeatherWarning,
} from '../news';
import { useSettings } from '../storage';
import { C } from '../theme';
import type { LatLng, NewsFilter } from '../types';
import Animated from 'react-native-reanimated';
import { rowIn, rowMove, rowOut } from '../motion';

const PAD = 20;

export default function NewsScreen({ bottomInset, onSetup, onShowAlerts }: { bottomInset: number; onSetup: () => void; onShowAlerts: () => void }) {
  const { settings } = useSettings();

  const [refreshing, setRefreshing] = useState(false);
  const [here, setHere] = useState<LatLng | null>(null);
  const [alerts, setAlerts] = useState<RoadAlert[]>([]);
  const [alertsOn, setAlertsOn] = useState(false);
  const [warnings, setWarnings] = useState<WeatherWarning[]>([]);
  // undefined = loading, null = NYSDOT couldn't be reached
  const [advisories, setAdvisories] = useState<Advisory[] | null | undefined>(undefined);
  const [showFarther, setShowFarther] = useState(false);
  const [weather, setWeather] = useState<Weather | null | undefined>(undefined);
  // Weather first: it's where most updates come from.
  const [filter, setFilter] = useState<NewsFilter>('weather');

  // Each source loads on its own, so a slow one can't hold up the others.
  const load = useCallback(async () => {
    await Promise.all([
      getDutchessWarnings().then(setWarnings),
      getNysdotAdvisories().then(async (list) => setAdvisories(list ? await locateAdvisories(list) : list)),
    ]);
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

  const nearest = alerts[0];

  // Closures nearest you first; ones more than NEAR_MILES away wait behind "Show farther away".
  const sortedAdvisories = advisories ? sortAdvisories(advisories, here) : [];
  const isNear = (a: Advisory) => {
    const mi = advisoryMiles(a, here);
    return mi == null ? !here || a.dutchess : mi <= NEAR_MILES;
  };
  const nearAdvisories = sortedAdvisories.filter(isNear);
  const fartherAdvisories = sortedAdvisories.filter((a) => !isNear(a));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: PAD, paddingTop: 8, paddingBottom: bottomInset + 24, gap: 14 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={C.sub} />}
      >
        <View style={st.header}>
          <Text style={st.h1}>Conditions</Text>
          <IconButton name="settings-outline" label="Setup" onPress={onSetup} />
        </View>

        {/* Alerts for the tab you're on: NWS warnings on Weather (only when there are some), 511NY on Traffic. */}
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

        {filter === 'roads' ? (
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

        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Chip label={warnings.length ? `Weather · ${warnings.length} warning${warnings.length > 1 ? 's' : ''}` : 'Weather'} selected={filter === 'weather'} onPress={() => setFilter('weather')} />
          <Chip label="Roads" selected={filter === 'roads'} onPress={() => setFilter('roads')} />
        </View>

        {filter === 'weather' ? (
          weather ? (
            <WeatherPanel w={weather} showAlerts={false} />
          ) : weather === undefined ? (
            <ActivityIndicator color={C.sub} style={{ paddingVertical: 24 }} />
          ) : null
        ) : null}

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
                    {advisories === null ? "Couldn't load NYSDOT" : `No Hudson Valley closures posted in the last ${ADVISORY_MAX_DAYS} days`}
                  </Text>
                  <Text style={{ color: C.sub, fontSize: 13 }}>Open the travel advisories on dot.ny.gov</Text>
                </View>
                <Ionicons name="open-outline" size={18} color={C.sub} />
              </Pressable>
            ) : (
              <>
                {nearAdvisories.length === 0 ? (
                  <View style={[st.card, st.linkRow]}>
                    <Ionicons name="checkmark-circle" size={22} color="#5FD47E" />
                    <Text style={{ color: C.text, fontSize: 15, fontWeight: '600', flex: 1 }}>No planned closures within {NEAR_MILES} miles of you</Text>
                  </View>
                ) : (
                  nearAdvisories.map((a) => <AdvisoryCard key={a.id} advisory={a} miles={advisoryMiles(a, here)} />)
                )}
                {showFarther
                  ? fartherAdvisories.map((a) => (
                      <Animated.View key={a.id} entering={rowIn} exiting={rowOut} layout={rowMove}>
                        <AdvisoryCard advisory={a} miles={advisoryMiles(a, here)} />
                      </Animated.View>
                    ))
                  : null}
                {fartherAdvisories.length ? (
                  <Pressable onPress={() => setShowFarther((v) => !v)} style={{ alignSelf: 'center', padding: 8 }} hitSlop={8}>
                    <Text style={{ color: C.blue, fontSize: 15, fontWeight: '700' }}>
                      {showFarther ? 'Hide farther away' : `Show ${fartherAdvisories.length} farther away`}
                    </Text>
                  </Pressable>
                ) : null}
              </>
            )}
          </View>
        ) : null}

        <Text style={{ color: '#6B7482', fontSize: 12, textAlign: 'center', marginTop: 4 }}>
          {filter === 'weather'
            ? 'Warnings for Dutchess County from the National Weather Service.'
            : 'Hudson Valley planned closures from NYSDOT, nearest to you first.'}{' '}
          Pull down to refresh.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function AdvisoryCard({ advisory, miles }: { advisory: Advisory; miles: number | null }) {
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
          <Text style={{ color: C.sub, fontSize: 13 }} numberOfLines={1}>
            {miles != null ? `${miles < 1 ? '<1' : Math.round(miles)} mi · ` : ''}NYSDOT · {when}
          </Text>
        </View>
      </View>
      <Ionicons name="chevron-forward" size={18} color={C.sub} />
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
  warning: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 14, borderRadius: 16, backgroundColor: '#3A1D1D', borderWidth: 1, borderColor: '#6B2C2C' },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  advisory: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16 },
  advisoryIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: C.orangeDeep, alignItems: 'center', justifyContent: 'center' },
  dutchessChip: { color: '#3A2A17', backgroundColor: C.orange, fontSize: 11, fontWeight: '800', letterSpacing: 0.6, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, overflow: 'hidden' },
  countyChip: { color: C.faint, backgroundColor: C.line, fontSize: 11, fontWeight: '700', letterSpacing: 0.6, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, overflow: 'hidden' },
});
