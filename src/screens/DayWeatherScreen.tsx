import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop, Text as SvgText } from 'react-native-svg';
import type { ChartHour, Weather } from '../../modules/commute-route';
import { IconButton } from '../components/ui';
import * as haptic from '../haptics';
import { rowIn } from '../motion';
import { C } from '../theme';
import { iconFor } from '../weather';

const HOUR = 3600_000;
const APPLE_BG = '#1C1C1E';
const GRID = '#2C2C2E';
const AXIS = '#8E8E93';

/**
 * One day's weather, like Apple Weather's day view: a row of days to switch,
 * the temperature chart (Actual / Feels like), chance of precipitation, and wind.
 * Opened by tapping a day in the 10-day forecast.
 */
export default function DayWeatherScreen({ w, day, onBack }: { w: Weather; day: number; onBack: () => void }) {
  const [sel, setSel] = useState(day);
  const [feels, setFeels] = useState(false);
  const d = w.daily[sel];
  const dayStart = useMemo(() => {
    const t = new Date(d?.date ?? Date.now());
    t.setHours(0, 0, 0, 0);
    return t.getTime();
  }, [d?.date]);
  const hours = useMemo(
    () => (w.allHours ?? []).filter((h) => h.time >= dayStart && h.time < dayStart + 24 * HOUR),
    [w.allHours, dayStart],
  );
  if (!d) return null;

  const dateLabel = new Date(dayStart).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const weekday = sel === 0 ? 'Today' : new Date(dayStart).toLocaleDateString('en-US', { weekday: 'long' });
  const temps = hours.map((h) => ({ x: (h.time - dayStart) / HOUR, y: feels ? h.feelsF : h.tempF }));
  const icons = hours.filter((_, i) => i % 2 === 0).slice(0, 12);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <View style={st.header}>
        <IconButton icon="chevron-down" onPress={onBack} label="Close" />
        <Text style={{ color: C.text, fontSize: 18, fontWeight: '700' }}>Weather</Text>
      </View>

      {/* Day picker */}
      <View style={st.days}>
        {w.daily.map((x, i) => {
          const t = new Date(x.date);
          const on = i === sel;
          return (
            <Pressable
              key={x.date}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => {
                if (i === sel) return;
                haptic.tick();
                setSel(i);
              }}
              style={{ flex: 1, alignItems: 'center' }}
            >
              <Text style={{ color: AXIS, fontSize: 12, fontWeight: '600' }}>{t.toLocaleDateString('en-US', { weekday: 'narrow' })}</Text>
              <View style={[st.dayNum, on && { backgroundColor: C.text }]}>
                <Text style={{ color: on ? C.bg : i === 0 ? C.blue : C.text, fontSize: 16, fontWeight: on ? '700' : '500' }}>{t.getDate()}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      <Text style={st.date}>{dateLabel}</Text>

      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 48 }}>
        <Animated.View key={`t${sel}`} entering={rowIn} style={st.card}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Text style={{ color: C.text, fontSize: 40, fontWeight: '600' }}>{Math.round(d.highF)}°</Text>
            <Text style={{ color: AXIS, fontSize: 40, fontWeight: '500' }}>{Math.round(d.lowF)}°</Text>
            <Ionicons name={iconFor(d.condition, d.chance >= 0.2 ? d.precip : 'none') as any} size={34} color={C.text} />
          </View>
          <Text style={{ color: AXIS, fontSize: 15, marginBottom: 6 }}>Fahrenheit (°F)</Text>

          {hours.length ? (
            <>
              <View style={st.iconRow}>
                {icons.map((h) => (
                  <Ionicons key={h.time} name={iconFor(h.condition, h.chance >= 0.3 ? h.precip : 'none', h.isDaylight) as any} size={16} color={C.text} />
                ))}
              </View>
              <Chart points={temps} color="#7FC6FF" topColor="#A6E3B5" height={190} unit="°" markHiLo />
              <View style={st.seg}>
                {(['Actual', 'Feels Like'] as const).map((label, i) => {
                  const on = (i === 1) === feels;
                  return (
                    <Pressable
                      key={label}
                      onPress={() => {
                        if (on) return;
                        haptic.tick();
                        setFeels(i === 1);
                      }}
                      style={[st.segBtn, on && st.segOn]}
                    >
                      <Text style={{ color: C.text, fontSize: 15, fontWeight: on ? '600' : '500' }}>{label}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={{ color: AXIS, fontSize: 14, marginTop: 8 }}>
                {feels ? 'How warm or cold it feels, with wind and humidity.' : 'The actual temperature.'}
              </Text>
            </>
          ) : (
            <Text style={{ color: AXIS, fontSize: 14 }}>Hourly details aren't available for this day yet.</Text>
          )}
        </Animated.View>

        {hours.length ? (
          <>
            <Animated.View key={`p${sel}`} entering={rowIn} style={st.card}>
              <Text style={st.title}>Chance of Precipitation</Text>
              <Text style={st.sub}>{`${weekday}'s chance: ${Math.round(d.chance * 100)}%`}</Text>
              <Chart points={hours.map((h) => ({ x: (h.time - dayStart) / HOUR, y: h.chance * 100 }))} color="#5AB2FF" height={150} unit="%" fixed={[0, 100]} />
            </Animated.View>

            <Animated.View key={`w${sel}`} entering={rowIn} style={st.card}>
              <Text style={st.title}>Wind</Text>
              <Text style={st.sub}>{`Up to ${Math.round(Math.max(...hours.map((h) => h.windMph)))} mph`}</Text>
              <Chart points={hours.map((h) => ({ x: (h.time - dayStart) / HOUR, y: h.windMph }))} color="#A7B4C4" height={130} unit=" mph" fixed={[0, Math.max(20, Math.ceil(Math.max(...hours.map((h) => h.windMph)) / 10) * 10)]} />
            </Animated.View>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

/** A day chart (12 AM to midnight) with a soft filled area, dashed 6-hour lines and labels on the right. */
function Chart({
  points,
  color,
  topColor,
  height,
  unit,
  fixed,
  markHiLo,
}: {
  points: { x: number; y: number }[];
  color: string;
  topColor?: string;
  height: number;
  unit: string;
  fixed?: [number, number];
  markHiLo?: boolean;
}) {
  const [width, setWidth] = useState(0);
  const axisW = 44;
  const bottom = 22;
  const top = 14;
  const plotW = Math.max(1, width - axisW);
  const plotH = height - bottom - top;

  const ys = points.map((p) => p.y);
  let min = fixed ? fixed[0] : Math.floor((Math.min(...ys) - 6) / 8) * 8;
  let max = fixed ? fixed[1] : Math.ceil((Math.max(...ys) + 6) / 8) * 8;
  if (max - min < 8) max = min + 8;
  const X = (x: number) => (x / 24) * plotW;
  const Y = (y: number) => top + (1 - (y - min) / (max - min)) * plotH;
  const steps = fixed ? 5 : Math.min(6, Math.round((max - min) / 8));
  const ticks = Array.from({ length: steps + 1 }, (_, i) => min + ((max - min) / steps) * i);

  const line = points.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join(' ');
  const area = points.length ? `${line} L${X(points[points.length - 1].x).toFixed(1)},${top + plotH} L${X(points[0].x).toFixed(1)},${top + plotH} Z` : '';
  const hi = points.reduce((a, b) => (b.y > a.y ? b : a), points[0]);
  const lo = points.reduce((a, b) => (b.y < a.y ? b : a), points[0]);
  const id = `g${color.slice(1)}`;

  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height }}>
      {width > 0 && points.length ? (
        <Svg width={width} height={height}>
          <Defs>
            <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={topColor ?? color} stopOpacity="0.45" />
              <Stop offset="1" stopColor={color} stopOpacity="0.08" />
            </LinearGradient>
          </Defs>
          {ticks.map((t) => (
            <React.Fragment key={t}>
              <Line x1={0} x2={plotW} y1={Y(t)} y2={Y(t)} stroke={GRID} strokeWidth={1} />
              <SvgText x={plotW + 6} y={Y(t) + 4} fill={AXIS} fontSize={11} fontWeight="600">
                {`${Math.round(t)}${unit === '°' ? '°' : unit === '%' ? '%' : ''}`}
              </SvgText>
            </React.Fragment>
          ))}
          {[0, 6, 12, 18].map((h) => (
            <React.Fragment key={h}>
              <Line x1={X(h)} x2={X(h)} y1={top} y2={top + plotH} stroke={GRID} strokeDasharray="3,4" strokeWidth={1} />
              <SvgText x={X(h) + 3} y={height - 4} fill={AXIS} fontSize={11} fontWeight="600">
                {['12AM', '6AM', '12PM', '6PM'][h / 6]}
              </SvgText>
            </React.Fragment>
          ))}
          <Line x1={plotW} x2={plotW} y1={top} y2={top + plotH} stroke={GRID} strokeWidth={1} />
          <Path d={area} fill={`url(#${id})`} />
          <Path d={line} fill="none" stroke={color} strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
          {markHiLo ? (
            <>
              <Circle cx={X(hi.x)} cy={Y(hi.y)} r={4.5} fill={C.text} stroke={APPLE_BG} strokeWidth={2} />
              <SvgText x={Math.min(plotW - 10, Math.max(6, X(hi.x)))} y={Y(hi.y) - 10} fill={AXIS} fontSize={12} fontWeight="700" textAnchor="middle">H</SvgText>
              <Circle cx={X(lo.x)} cy={Y(lo.y)} r={4.5} fill={C.text} stroke={APPLE_BG} strokeWidth={2} />
              <SvgText x={Math.min(plotW - 10, Math.max(6, X(lo.x)))} y={Y(lo.y) - 10} fill={AXIS} fontSize={12} fontWeight="700" textAnchor="middle">L</SvgText>
            </>
          ) : null}
        </Svg>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  days: { flexDirection: 'row', paddingHorizontal: 10, marginTop: 4 },
  dayNum: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  date: { color: C.text, fontSize: 16, textAlign: 'center', marginTop: 8, marginBottom: 4 },
  card: { backgroundColor: APPLE_BG, borderRadius: 18, padding: 16 },
  iconRow: { flexDirection: 'row', justifyContent: 'space-between', paddingRight: 52, paddingLeft: 2, marginBottom: 2 },
  seg: { flexDirection: 'row', backgroundColor: '#2C2C2E', borderRadius: 12, padding: 3, marginTop: 12 },
  segBtn: { flex: 1, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: '#636366' },
  title: { color: C.text, fontSize: 20, fontWeight: '700' },
  sub: { color: AXIS, fontSize: 15, marginTop: 2, marginBottom: 8 },
});
