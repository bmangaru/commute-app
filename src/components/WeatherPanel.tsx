import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { Image, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Weather } from '../../modules/commute-route';
import { C } from '../theme';
import { AlertEnds, getAlertEnds, hourLabel, iconFor, prettyCondition, untilLabel, weatherSummary } from '../weather';
import { getHere } from '../geo';
import { Card, Divider, s as ui } from './ui';
import Animated from 'react-native-reanimated';
import * as haptic from '../haptics';
import { rowIn } from '../motion';

type View3 = 'temp' | 'rain' | 'wind';

function dayLabel(t: number, i: number) {
  if (i === 0) return 'Today';
  return new Date(t).toLocaleDateString('en-US', { weekday: 'short' });
}

/** 47° or −2° (a real minus sign, so below zero reads clearly). */
function deg(n: number) {
  const r = Math.round(n);
  return `${r < 0 ? '\u2212' : ''}${Math.abs(r)}°`;
}

/** A percentage for widths and heights, clamped to 0–100. */
function pct(n: number): `${number}%` {
  return `${Math.max(0, Math.min(100, Math.round(n * 10) / 10))}%`;
}

/** Bar color by temperature, cold blue to warm orange, like Apple's Weather app. */
function tempColor(f: number) {
  if (f < 20) return '#8FB8FF';
  if (f < 32) return '#7FC6FF';
  if (f < 45) return '#6FD0E8';
  if (f < 60) return '#8ED6A0';
  if (f < 75) return '#D7D86A';
  if (f < 85) return '#FFB86B';
  return '#FF7A59';
}

const VIEWS: { key: View3; icon: string; label: string; title: string }[] = [
  { key: 'temp', icon: 'partly-sunny', label: 'Temperature', title: 'Temperature (°F)' },
  { key: 'rain', icon: 'water', label: 'Chance of precipitation', title: 'Chance of precipitation' },
  { key: 'wind', icon: 'flag', label: 'Wind', title: 'Wind (mph)' },
];

/**
 * Current conditions, then Apple Weather-style cards: the next 24 hours and the next 10 days,
 * each switchable between temperature, chance of precipitation and wind.
 * Used on the Weather screen and on Conditions › Weather.
 */
export default function WeatherPanel({ w, showAlerts = true, onDay }: { w: Weather; showAlerts?: boolean; onDay?: (day: number) => void }) {
  const summary = weatherSummary(w);
  const today = w.daily[0];
  const [view, setView] = useState<View3>('temp');
  // End times for the warnings (from the National Weather Service), when it answers.
  const [ends, setEnds] = useState<AlertEnds>({});
  const alertKey = w.alerts.map((a) => a.summary).join('|');
  useEffect(() => {
    if (!showAlerts || !w.alerts.length) return;
    let live = true;
    getHere().then((at) => at && getAlertEnds(at).then((e) => live && setEnds(e)));
    return () => {
      live = false;
    };
  }, [alertKey, showAlerts]);
  const pick = (v: View3) => {
    if (v === view) return;
    haptic.tick();
    setView(v);
  };
  const title = VIEWS.find((v) => v.key === view)!.title;

  // One scale for all ten days, so the bars line up like Apple's.
  const lo = Math.min(...w.daily.map((d) => d.lowF), w.temperatureF);
  const hi = Math.max(...w.daily.map((d) => d.highF), w.temperatureF);
  const span = Math.max(1, hi - lo);
  const maxWind = Math.max(10, ...w.daily.map((d) => d.windMph ?? 0));

  return (
    <View style={{ gap: 16 }}>
      {/* Now */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 4 }}>
        <Ionicons name={iconFor(w.condition, 'none', w.isDaylight) as any} size={56} color="#BFE9FF" />
        <View style={{ flex: 1 }}>
          <Text style={{ color: C.text, fontSize: 48, fontWeight: '700', lineHeight: 54 }}>{deg(w.temperatureF)}</Text>
          <Text style={{ color: C.faint, fontSize: 17 }}>{prettyCondition(w.condition)}</Text>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 4 }}>
          <Text style={ui.rowSub}>Feels like {deg(w.feelsLikeF)}</Text>
          {today ? <Text style={ui.rowSub}>H {deg(today.highF)} · L {deg(today.lowF)}</Text> : null}
          <Text style={ui.rowSub}>Wind {Math.round(w.windMph)} mph</Text>
        </View>
      </View>

      {/* Official warnings: tap for the full details from the National Weather Service. */}
      {showAlerts &&
        w.alerts.map((a, i) => {
          const end = ends[a.summary.toLowerCase()];
          return (
            <Pressable
              key={`a${i}`}
              accessibilityRole="link"
              accessibilityHint="Opens the full warning"
              disabled={!a.url}
              onPress={() => {
                haptic.tap();
                if (a.url) Linking.openURL(a.url).catch(() => {});
              }}
              style={({ pressed }) => [st.alert, pressed && { opacity: 0.8 }]}
            >
              <Ionicons name="warning" size={22} color="#FF8A80" />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: '#FFD3CF', fontSize: 16, fontWeight: '700' }}>{a.summary}</Text>
                {end ? <Text style={{ color: '#FFD3CF', fontSize: 14 }}>{untilLabel(end)}</Text> : null}
                <Text style={{ color: '#E0A9A3', fontSize: 13 }}>{a.source || 'National Weather Service'}</Text>
              </View>
              {a.url ? <Ionicons name="chevron-forward" size={18} color="#E0A9A3" style={{ alignSelf: 'center' }} /> : null}
            </Pressable>
          );
        })}

      {/* Next 24 hours, with a summary on top only when rain, snow or ice is coming */}
      <Card style={{ paddingVertical: 14 }}>
        {summary ? (
          <>
            <Text style={st.summary}>{summary}</Text>
            <View style={st.rule} />
          </>
        ) : null}
        <View style={st.head}>
          <View style={{ flex: 1 }}>
            <Text style={st.headTitle}>Next 24 hours</Text>
            <Text style={st.headSub}>{title}</Text>
          </View>
          <View style={st.seg} accessibilityRole="tablist">
            {VIEWS.map((v) => {
              const on = v.key === view;
              return (
                <Pressable
                  key={v.key}
                  accessibilityRole="tab"
                  accessibilityLabel={v.label}
                  accessibilityState={{ selected: on }}
                  onPress={() => pick(v.key)}
                  style={[st.segBtn, on && st.segOn]}
                  hitSlop={4}
                >
                  <Ionicons name={(on ? v.icon : `${v.icon}-outline`) as any} size={18} color={on ? C.text : C.sub} />
                </Pressable>
              );
            })}
          </View>
        </View>
        <Animated.View key={view} entering={rowIn}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12, gap: 4 }}>
            {w.hourly.map((h, i) => (
              <View key={h.time} style={st.hour}>
                <Text style={{ color: C.faint, fontSize: 13, fontWeight: '600' }}>{i === 0 ? 'Now' : hourLabel(h.time)}</Text>
                <View style={st.hourMid}>
                  {view === 'temp' ? (
                    <>
                      <Ionicons name={iconFor(h.condition, h.chance >= 0.2 ? h.precip : 'none', h.isDaylight) as any} size={24} color={h.precip !== 'none' && h.chance >= 0.3 ? '#7FD3FF' : C.text} />
                      <Text style={{ color: h.chance >= 0.2 ? '#7FD3FF' : 'transparent', fontSize: 11, fontWeight: '700' }}>{Math.round(h.chance * 100)}%</Text>
                    </>
                  ) : view === 'rain' ? (
                    <View style={st.rainTrack}>
                      <View style={[st.rainFill, { height: pct(Math.max(4, h.chance * 100)) }]} />
                    </View>
                  ) : (
                    <>
                      {/* The arrow points the way the wind is blowing. */}
                      <Ionicons name="arrow-up" size={20} color={C.text} style={{ transform: [{ rotate: `${Math.round((h.windDeg ?? 0) + 180)}deg` }] }} />
                      <Text style={{ color: C.sub, fontSize: 11, fontWeight: '600' }}>{h.windDir ?? ''}</Text>
                    </>
                  )}
                </View>
                <Text style={{ color: C.text, fontSize: 16, fontWeight: '600' }}>
                  {view === 'temp' ? deg(h.tempF) : view === 'rain' ? `${Math.round(h.chance * 100)}%` : `${Math.round(h.windMph ?? 0)}`}
                </Text>
              </View>
            ))}
          </ScrollView>
        </Animated.View>
      </Card>

      {/* Next 10 days */}
      <Card style={{ paddingTop: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingBottom: 6 }}>
          <Ionicons name="calendar-outline" size={13} color={C.sub} />
          <Text style={{ color: C.sub, fontSize: 12, fontWeight: '700', letterSpacing: 1 }}>10-DAY FORECAST</Text>
        </View>
        <Animated.View key={view} entering={rowIn}>
          {w.daily.map((d, i) => {
            const wet = d.chance >= 0.2;
            return (
              <View key={d.date}>
                {i > 0 ? <Divider /> : null}
                {/* Tap a day for its hour-by-hour page. */}
                <Pressable
                  accessibilityRole="button"
                  accessibilityHint="Shows this day hour by hour"
                  disabled={!onDay || !(w.allHours ?? []).length}
                  onPress={() => {
                    haptic.tap();
                    onDay?.(i);
                  }}
                  style={({ pressed }) => [st.day, pressed && { opacity: 0.6 }]}
                >
                  <Text style={[ui.rowText, { width: 62 }]}>{dayLabel(d.date, i)}</Text>
                  <View style={{ width: 40, alignItems: 'center' }}>
                    <Ionicons name={iconFor(d.condition, wet ? d.precip : 'none') as any} size={22} color={C.text} />
                    {wet && view === 'temp' ? <Text style={st.dayChance}>{Math.round(d.chance * 100)}%</Text> : null}
                  </View>
                  {view === 'temp' ? (
                    <>
                      <Text style={[st.dayNum, { color: C.sub }]}>{deg(d.lowF)}</Text>
                      <View style={st.track}>
                        <View
                          style={[
                            st.fill,
                            {
                              left: pct(Math.min(96, ((d.lowF - lo) / span) * 100)),
                              width: pct(Math.max(4, ((d.highF - d.lowF) / span) * 100)),
                              backgroundColor: tempColor((d.lowF + d.highF) / 2),
                            },
                          ]}
                        />
                        {/* Today: a dot at the temperature right now, like Apple's. */}
                        {i === 0 ? <View style={[st.nowDot, { left: pct(((w.temperatureF - lo) / span) * 100) }]} /> : null}
                      </View>
                      <Text style={st.dayNum}>{deg(d.highF)}</Text>
                    </>
                  ) : view === 'rain' ? (
                    <>
                      <View style={[st.track, { marginLeft: 8 }]}>
                        <View style={[st.fill, { left: 0, width: pct(d.chance * 100), backgroundColor: '#5AB2FF' }]} />
                      </View>
                      <Text style={st.dayNum}>{Math.round(d.chance * 100)}%</Text>
                    </>
                  ) : (
                    <>
                      <Text style={[st.dayNum, { color: C.sub }]}>{d.windDir ?? ''}</Text>
                      <View style={st.track}>
                        <View style={[st.fill, { left: 0, width: pct(((d.windMph ?? 0) / maxWind) * 100), backgroundColor: '#A7B4C4' }]} />
                      </View>
                      <Text style={st.dayNum}>{Math.round(d.windMph ?? 0)}</Text>
                    </>
                  )}
                </Pressable>
              </View>
            );
          })}
        </Animated.View>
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
  hour: { width: 54, alignItems: 'center', gap: 8 },
  hourMid: { height: 44, alignItems: 'center', justifyContent: 'center', gap: 2 },
  rainTrack: { width: 10, height: 40, borderRadius: 4, backgroundColor: C.line, justifyContent: 'flex-end', overflow: 'hidden' },
  rainFill: { width: 10, borderRadius: 4, backgroundColor: '#5AB2FF' },
  head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 12, gap: 12 },
  headTitle: { color: C.text, fontSize: 17, fontWeight: '700' },
  headSub: { color: C.sub, fontSize: 13, marginTop: 1 },
  seg: { flexDirection: 'row', backgroundColor: C.bg, borderRadius: 18, padding: 3, gap: 2 },
  segBtn: { width: 44, height: 32, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: '#343C48' },
  day: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 12 },
  dayChance: { color: '#7FD3FF', fontSize: 11, fontWeight: '700', marginTop: 1 },
  dayNum: { width: 40, textAlign: 'right', color: C.text, fontSize: 16, fontWeight: '600' },
  track: { flex: 1, height: 5, borderRadius: 3, backgroundColor: C.bg, marginLeft: 4 },
  fill: { position: 'absolute', top: 0, height: 5, borderRadius: 3 },
  nowDot: { position: 'absolute', top: -2, width: 9, height: 9, marginLeft: -4.5, borderRadius: 5, backgroundColor: C.text, borderWidth: 2, borderColor: C.card },
});
