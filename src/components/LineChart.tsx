import React, { useState } from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { C } from '../theme';

/** 20.0 → "20", 19.46 → "19.5" (one decimal, no trailing .0). */
export const fmt1short = (n: number) => {
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
};
const shortDate = (t: number) => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

/**
 * A simple line over time, drawn exactly like Lift's (suite chart card): one dot per entry,
 * evenly spaced; the range on the left, "Latest …" on the right, first and last date below.
 */
export default function LineChart({
  points,
  color = C.blue,
  unit = '',
  format = fmt1short,
}: {
  points: { at: number; value: number }[];
  color?: string;
  unit?: string;
  format?: (n: number) => string;
}) {
  const [width, setWidth] = useState(0);
  const height = 160;
  const pad = 10;
  const card = '#1A1F27';
  const grid = '#262C36';
  const sub = '#9AA4B2';

  if (points.length === 0) return null;
  const values = points.map((p) => p.value);
  let lo = Math.min(...values);
  let hi = Math.max(...values);
  if (hi === lo) {
    hi += 1;
    lo -= 1;
  }
  const x = (i: number) => (points.length === 1 ? width / 2 : pad + (i / (points.length - 1)) * (width - pad * 2));
  const y = (v: number) => pad + (1 - (v - lo) / (hi - lo)) * (height - pad * 2);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const last = points[points.length - 1];
  const label = (n: number) => `${format(n)}${unit ? ` ${unit}` : ''}`;

  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={{ color: sub, fontSize: 12 }}>
          {format(Math.min(...values))}–{label(Math.max(...values))}
        </Text>
        <Text style={{ color, fontSize: 12, fontWeight: '700' }}>Latest {label(last.value)}</Text>
      </View>
      <View
        style={{ height }}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        accessible
        accessibilityLabel={`From ${label(Math.min(...values))} to ${label(Math.max(...values))}, latest ${label(last.value)}`}
      >
        {width > 0 ? (
          <Svg width={width} height={height}>
            {[0.25, 0.5, 0.75].map((f) => (
              <Line key={f} x1={0} x2={width} y1={pad + f * (height - pad * 2)} y2={pad + f * (height - pad * 2)} stroke={grid} strokeWidth={1} />
            ))}
            {points.length > 1 ? <Path d={d} stroke={color} strokeWidth={2.5} fill="none" strokeLinejoin="round" strokeLinecap="round" /> : null}
            {points.map((p, i) => (
              <Circle
                key={i}
                cx={x(i)}
                cy={y(p.value)}
                r={i === points.length - 1 ? 5 : 3}
                fill={i === points.length - 1 ? color : card}
                stroke={color}
                strokeWidth={2}
              />
            ))}
          </Svg>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={{ color: sub, fontSize: 12 }}>{shortDate(points[0].at)}</Text>
        {points.length > 1 ? <Text style={{ color: sub, fontSize: 12 }}>{shortDate(last.at)}</Text> : null}
      </View>
    </View>
  );
}
