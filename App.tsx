import { StatusBar } from 'expo-status-bar';
import React, { useState } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import HomeScreen from './src/screens/HomeScreen';
import PlaceEditor from './src/screens/PlaceEditor';
import SetupScreen from './src/screens/SetupScreen';
import TripScreen from './src/screens/TripScreen';
import { SettingsProvider, useSettings } from './src/storage';
import { C } from './src/theme';

type Route =
  | { name: 'home' }
  | { name: 'trip'; placeId: string }
  | { name: 'setup' }
  | { name: 'edit'; placeId: string | null; back: 'home' | 'setup' };

function Router() {
  const { ready } = useSettings();
  const [route, setRoute] = useState<Route>({ name: 'home' });

  if (!ready) return <View style={{ flex: 1, backgroundColor: C.bg }} />;

  switch (route.name) {
    case 'trip':
      return <TripScreen key={route.placeId} placeId={route.placeId} onDone={() => setRoute({ name: 'home' })} />;
    case 'setup':
      return (
        <SetupScreen
          onBack={() => setRoute({ name: 'home' })}
          onEditPlace={(placeId) => setRoute({ name: 'edit', placeId, back: 'setup' })}
        />
      );
    case 'edit':
      return <PlaceEditor placeId={route.placeId} onClose={() => setRoute(route.back === 'setup' ? { name: 'setup' } : { name: 'home' })} />;
    default:
      return (
        <HomeScreen
          onStart={(placeId) => setRoute({ name: 'trip', placeId })}
          onSetup={() => setRoute({ name: 'setup' })}
          onAddPlace={() => setRoute({ name: 'edit', placeId: null, back: 'home' })}
        />
      );
  }
}

export default function App() {
  return (
    <SafeAreaProvider>
      <SettingsProvider>
        <Router />
      </SettingsProvider>
      <StatusBar style="light" />
    </SafeAreaProvider>
  );
}
