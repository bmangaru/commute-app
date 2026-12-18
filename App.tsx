import { StatusBar } from 'expo-status-bar';
import React, { useState } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import HomeScreen from './src/screens/HomeScreen';
import PlaceEditor from './src/screens/PlaceEditor';
import SearchScreen from './src/screens/SearchScreen';
import SetupScreen from './src/screens/SetupScreen';
import TripScreen from './src/screens/TripScreen';
import WeatherScreen from './src/screens/WeatherScreen';
import { SettingsProvider, useSettings } from './src/storage';
import { C } from './src/theme';
import UpdateGate from './src/UpdateGate';
import type { Place } from './src/types';
import type { Weather } from './modules/commute-route';

type Route =
  | { name: 'home' }
  | { name: 'search' }
  | { name: 'weather'; current: Weather | null }
  | { name: 'trip'; place: Place }
  | { name: 'setup' }
  | { name: 'edit'; placeId: string | null; back: 'home' | 'setup' };

function Router() {
  const { ready } = useSettings();
  const [route, setRoute] = useState<Route>({ name: 'home' });
  const home = () => setRoute({ name: 'home' });

  if (!ready) return <View style={{ flex: 1, backgroundColor: C.bg }} />;

  switch (route.name) {
    case 'trip':
      return <TripScreen key={route.place.id} place={route.place} onDone={home} />;
    case 'weather':
      return <WeatherScreen initial={route.current} onBack={home} />;
    case 'search':
      return <SearchScreen onCancel={home} onGo={(place) => setRoute({ name: 'trip', place })} />;
    case 'setup':
      return <SetupScreen onBack={home} onEditPlace={(placeId) => setRoute({ name: 'edit', placeId, back: 'setup' })} />;
    case 'edit':
      return <PlaceEditor placeId={route.placeId} onClose={() => setRoute(route.back === 'setup' ? { name: 'setup' } : { name: 'home' })} />;
    default:
      return (
        <HomeScreen
          onStart={(place) => setRoute({ name: 'trip', place })}
          onWeather={(current) => setRoute({ name: 'weather', current })}
          onSearch={() => setRoute({ name: 'search' })}
          onSetup={() => setRoute({ name: 'setup' })}
          onAddPlace={() => setRoute({ name: 'edit', placeId: null, back: 'home' })}
        />
      );
  }
}

export default function App() {
  return (
    <SafeAreaProvider>
      <UpdateGate>
        <SettingsProvider>
          <Router />
        </SettingsProvider>
      </UpdateGate>
      <StatusBar style="light" />
    </SafeAreaProvider>
  );
}
