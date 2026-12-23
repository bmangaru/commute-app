import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getWeather, Weather } from '../../modules/commute-route';
import { IconButton, s as ui } from '../components/ui';
import WeatherPanel from '../components/WeatherPanel';
import { getHere } from '../geo';
import { C } from '../theme';

export default function WeatherScreen({
  initial,
  onBack,
  onDay,
}: {
  initial: Weather | null;
  onBack: () => void;
  onDay: (w: Weather, day: number) => void;
}) {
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
            <WeatherPanel w={w} onDay={(day) => onDay(w, day)} />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
