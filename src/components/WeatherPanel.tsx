import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Image, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Weather } from '../../modules/commute-route';
import { C } from '../theme';
import { hourLabel, iconFor, prettyCondition, weatherSummary } from '../weather';
import { Card, Divider, s as ui } from './ui';

function dayLabel(t: number, i: number) {
  if (i === 0) return 'Today';
  if (i === 1) return 'Tomorrow';
  return new Date(t).toLocaleDateString('en-US', { weekday: 'long' });
}

/** Small caps label inside a card, like "NEXT 12 HOURS" in Apple's Weather app. */
function CardLabel({ icon, children }: { icon: string; children: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingBottom: 10 }}>
      <Ionicons name={icon as any} size={13} color={C.sub} />
      <Text style={{ color: C.sub, fontSize: 12, fontWeight: '700', letterSpacing: 1 }}>{children.toUpperCase()}</Text>
    </View>
  );
}

/**
 * Current conditions, next 12 hours (with a summary when something's coming) and next 3 days.
 * Used on the Weather screen and at the top of News > Weather.
 */
export default function WeatherPanel({ w, showAlerts = true }: { w: Weather; showAlerts?: boolean }) {
  const summary = weatherSummary(w);
  const today = w.daily[0];
  return (
    <View style={{ gap: 16 }}>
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

      {/* Official alerts (Weather screen only; News shows NWS warnings at the top instead) */}
      {showAlerts &&
        w.alerts.map((a, i) => (
          <View key={`a${i}`} style={st.alert}>
            <Ionicons name="warning" size={22} color="#FF8A80" />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: '#FFD3CF', fontSize: 15, fontWeight: '600' }}>{a}</Text>
              <Text style={{ color: '#E0A9A3', fontSize: 13 }}>National Weather Service</Text>
            </View>
          </View>
        ))}

      {/* Next 12 hours, with a summary on top only when rain, snow or ice is coming (like Apple's Weather app) */}
      <Card style={{ paddingVertical: 14 }}>
        {summary ? (
          <>
            <Text style={st.summary}>{summary}</Text>
            <View style={st.rule} />
          </>
        ) : null}
        <CardLabel icon="time-outline">Next 12 hours</CardLabel>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12, gap: 4 }}>
          {w.hourly.map((h, i) => (
            <View key={h.time} style={st.hour}>
              <Text style={{ color: C.sub, fontSize: 12, fontWeight: '600' }}>{i === 0 ? 'Now' : hourLabel(h.time)}</Text>
              <Ionicons name={iconFor(h.condition, h.chance >= 0.2 ? h.precip : 'none', h.isDaylight) as any} size={24} color={h.precip !== 'none' && h.chance >= 0.3 ? '#7FD3FF' : C.faint} />
              <Text style={{ color: h.chance >= 0.2 ? '#7FD3FF' : 'transparent', fontSize: 11, fontWeight: '700' }}>
                {Math.round(h.chance * 100)}%
              </Text>
              <Text style={{ color: C.text, fontSize: 16, fontWeight: '600' }}>{Math.round(h.tempF)}°</Text>
            </View>
          ))}
        </ScrollView>
      </Card>

      {/* Next 3 days */}
      <Card style={{ paddingTop: 14 }}>
        <CardLabel icon="calendar-outline">Next 3 days</CardLabel>
        {w.daily.map((d, i) => (
          <View key={d.date}>
            {i > 0 ? <Divider /> : null}
            <View style={ui.row}>
              <Text style={[ui.rowText, { width: 92 }]}>{dayLabel(d.date, i)}</Text>
              <Ionicons name={iconFor(d.condition, d.chance >= 0.2 ? d.precip : 'none') as any} size={22} color={C.faint} />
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
    </View>
  );
}

const st = StyleSheet.create({
  alert: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    backgroundColor: '#3A1D1D',
    borderWidth: 1,
    borderColor: '#6B2C2C',
  },
  summary: { color: C.text, fontSize: 15, lineHeight: 21, paddingHorizontal: 16 },
  rule: { height: StyleSheet.hairlineWidth, backgroundColor: C.line, marginHorizontal: 16, marginVertical: 12 },
  hour: { width: 56, alignItems: 'center', gap: 6 },
});
