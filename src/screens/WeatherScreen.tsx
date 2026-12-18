import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getWeather, Weather } from '../../modules/commute-route';
import { Card, Divider, IconButton, SectionLabel, s as ui } from '../components/ui';
import { getHere } from '../geo';
import { C } from '../theme';
import { getHazards, HAZARD_INFO, hazardWhen, hourLabel, iconFor, prettyCondition } from '../weather';

function dayLabel(t: number, i: number) {
  if (i === 0) return 'Today';
  if (i === 1) return 'Tomorrow';
  return new Date(t).toLocaleDateString('en-US', { weekday: 'long' });
}

export default function WeatherScreen({ initial, onBack }: { initial: Weather | null; onBack: () => void }) {
  const [w, setW] = useState<Weather | null>(initial);
  const [failed, setFailed] = useState(false);

  // Refresh when the screen opens.
  useEffect(() => {
    (async () => {
      const me = await getHere();
      const fresh = me ? await getWeather(me) : null;
      if (fresh) setW(fresh);
      else if (!initial) setFailed(true);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const hazards = w ? getHazards(w) : [];
  const today = w?.daily[0];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 12, gap: 16, paddingBottom: 48 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <IconButton name="chevron-back" label="Back" onPress={onBack} />
          <Text style={{ color: C.text, fontSize: 28, fontWeight: '700' }}>Weather</Text>
        </View>

        {!w ? (
          <View style={{ paddingVertical: 60, alignItems: 'center', gap: 12 }}>
            {failed ? <Text style={ui.rowSub}>Weather isn't available right now.</Text> : <ActivityIndicator color={C.sub} />}
          </View>
        ) : (
          <>
            {/* Now */}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 4 }}>
              <Ionicons name={iconFor(w.condition, 'none', w.isDaylight) as any} size={56} color="#BFE9FF" />
              <View style={{ flex: 1 }}>
                <Text style={{ color: C.text, fontSize: 48, fontWeight: '700', lineHeight: 54 }}>{Math.round(w.temperatureF)}°</Text>
                <Text style={{ color: C.faint, fontSize: 17 }}>{prettyCondition(w.condition)}</Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                <Text style={ui.rowSub}>Feels like {Math.round(w.feelsLikeF)}°</Text>
                {today ? <Text style={ui.rowSub}>H {Math.round(today.highF)}° · L {Math.round(today.lowF)}°</Text> : null}
                <Text style={ui.rowSub}>Wind {Math.round(w.windMph)} mph</Text>
              </View>
            </View>

            {/* Heads up: official alerts + rain/snow/ice/hail coming */}
            {w.alerts.map((a, i) => (
              <View key={`a${i}`} style={[st.heads, { backgroundColor: '#3A1D1D', borderColor: '#6B2C2C' }]}>
                <Ionicons name="warning" size={22} color="#FF8A80" />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: '#FFD3CF', fontSize: 15, fontWeight: '600' }}>{a}</Text>
                  <Text style={{ color: '#E0A9A3', fontSize: 13 }}>National Weather Service</Text>
                </View>
              </View>
            ))}
            {hazards.length ? (
              hazards.map((h, i) => {
                const info = HAZARD_INFO[h.kind];
                return (
                  <View key={`h${i}`} style={st.heads}>
                    <Ionicons name={info.icon as any} size={22} color={info.color} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={{ color: '#DDF2FF', fontSize: 15, fontWeight: '600' }}>
                        {info.title} · {hazardWhen(h)}
                      </Text>
                      <Text style={{ color: '#A9CDE6', fontSize: 13 }}>
                        {Math.round(h.chance * 100)}% chance. {info.tip}
                      </Text>
                    </View>
                  </View>
                );
              })
            ) : w.alerts.length === 0 ? (
              <View style={[st.heads, { backgroundColor: '#14261B', borderColor: '#1F4D30' }]}>
                <Ionicons name="checkmark-circle" size={22} color="#5FD47E" />
                <Text style={{ color: '#CFF5DA', fontSize: 15, fontWeight: '600', flex: 1 }}>No rain, snow or ice in the next 12 hours</Text>
              </View>
            ) : null}

            {/* Next 12 hours */}
            <SectionLabel>Next 12 hours</SectionLabel>
            <Card style={{ paddingVertical: 14 }}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12, gap: 4 }}>
                {w.hourly.map((h, i) => (
                  <View key={h.time} style={st.hour}>
                    <Text style={{ color: C.sub, fontSize: 12, fontWeight: '600' }}>{i === 0 ? 'Now' : hourLabel(h.time)}</Text>
                    <Ionicons name={iconFor(h.condition, h.precip, h.isDaylight) as any} size={24} color={h.precip !== 'none' && h.chance >= 0.3 ? '#7FD3FF' : C.faint} />
                    <Text style={{ color: h.chance >= 0.2 ? '#7FD3FF' : 'transparent', fontSize: 11, fontWeight: '700' }}>
                      {Math.round(h.chance * 100)}%
                    </Text>
                    <Text style={{ color: C.text, fontSize: 16, fontWeight: '600' }}>{Math.round(h.tempF)}°</Text>
                  </View>
                ))}
              </ScrollView>
            </Card>

            {/* Next 3 days */}
            <SectionLabel>Next 3 days</SectionLabel>
            <Card>
              {w.daily.map((d, i) => (
                <View key={d.date}>
                  {i > 0 ? <Divider /> : null}
                  <View style={ui.row}>
                    <Text style={[ui.rowText, { width: 92 }]}>{dayLabel(d.date, i)}</Text>
                    <Ionicons name={iconFor(d.condition, d.precip) as any} size={22} color={C.faint} />
                    <Text style={{ color: '#7FD3FF', fontSize: 12, fontWeight: '700', width: 36 }}>
                      {d.chance >= 0.2 ? `${Math.round(d.chance * 100)}%` : ''}
                    </Text>
                    <Text style={[ui.rowSub, { flex: 1 }]} numberOfLines={1}>{prettyCondition(d.condition)}</Text>
                    <Text style={{ color: C.text, fontSize: 15, fontWeight: '600' }}>
                      {Math.round(d.lowF)}° – {Math.round(d.highF)}°
                    </Text>
                  </View>
                </View>
              ))}
            </Card>

            {w.attributionLogo ? (
              <Pressable
                onPress={() => w.attributionUrl && Linking.openURL(w.attributionUrl)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'center', marginTop: 4 }}
              >
                <Image source={{ uri: w.attributionLogo }} style={{ width: 80, height: 14 }} resizeMode="contain" />
                <Text style={{ color: C.sub, fontSize: 11, textDecorationLine: 'underline' }}>Data sources</Text>
              </Pressable>
            ) : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  heads: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    backgroundColor: '#13304A',
    borderWidth: 1,
    borderColor: '#1F4D73',
  },
  hour: { width: 56, alignItems: 'center', gap: 6 },
});
