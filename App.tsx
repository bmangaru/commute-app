import { StatusBar } from 'expo-status-bar';
import React, { useState } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { Weather } from './modules/commute-route';
import TabBar, { Tab, useTabBarHeight } from './src/components/TabBar';
import FuelLogScreen from './src/screens/FuelLogScreen';
import FuelScreen from './src/screens/FuelScreen';
import HomeScreen from './src/screens/HomeScreen';
import MusicScreen from './src/screens/MusicScreen';
import NewsScreen from './src/screens/NewsScreen';
import PlaceEditor from './src/screens/PlaceEditor';
import SearchScreen from './src/screens/SearchScreen';
import SetupScreen from './src/screens/SetupScreen';
import TripScreen from './src/screens/TripScreen';
import VehicleEditor from './src/screens/VehicleEditor';
import WeatherScreen from './src/screens/WeatherScreen';
import { SettingsProvider, useSettings } from './src/storage';
import { C } from './src/theme';
import type { Place } from './src/types';
import UpdateGate from './src/UpdateGate';

/** Full-screen pages that open on top of the tabs. */
type Overlay =
  | { name: 'search' }
  | { name: 'weather'; current: Weather | null }
  | { name: 'trip'; place: Place }
  | { name: 'setup' }
  | { name: 'editPlace'; placeId: string | null; backToSetup: boolean }
  | { name: 'fuelLog'; vehicleId: string }
  | { name: 'vehicle'; vehicleId: string | null };

function Router() {
  const { ready } = useSettings();
  const [tab, setTab] = useState<Tab>('news');
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const tabBarHeight = useTabBarHeight();
  const close = () => setOverlay(null);

  if (!ready) return <View style={{ flex: 1, backgroundColor: C.bg }} />;

  if (overlay) {
    switch (overlay.name) {
      case 'trip':
        return <TripScreen key={overlay.place.id} place={overlay.place} onDone={close} />;
      case 'search':
        return <SearchScreen onCancel={close} onGo={(place) => setOverlay({ name: 'trip', place })} />;
      case 'weather':
        return <WeatherScreen initial={overlay.current} onBack={close} />;
      case 'setup':
        return <SetupScreen onBack={close} onEditPlace={(placeId) => setOverlay({ name: 'editPlace', placeId, backToSetup: true })} />;
      case 'editPlace':
        return <PlaceEditor placeId={overlay.placeId} onClose={() => setOverlay(overlay.backToSetup ? { name: 'setup' } : null)} />;
      case 'fuelLog':
        return <FuelLogScreen vehicleId={overlay.vehicleId} onClose={close} />;
      case 'vehicle':
        return <VehicleEditor vehicleId={overlay.vehicleId} onClose={close} />;
    }
  }

  const openSetup = () => setOverlay({ name: 'setup' });

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      {tab === 'news' ? (
        <NewsScreen bottomInset={tabBarHeight} onSetup={openSetup} onShowAlerts={() => setTab('drive')} />
      ) : tab === 'drive' ? (
        <HomeScreen
          bottomInset={tabBarHeight}
          onStart={(place) => setOverlay({ name: 'trip', place })}
          onWeather={(current) => setOverlay({ name: 'weather', current })}
          onSearch={() => setOverlay({ name: 'search' })}
          onSetup={openSetup}
          onAddPlace={() => setOverlay({ name: 'editPlace', placeId: null, backToSetup: false })}
        />
      ) : tab === 'music' ? (
        <MusicScreen bottomInset={tabBarHeight} onSetup={openSetup} />
      ) : (
        <FuelScreen
          bottomInset={tabBarHeight}
          onSetup={openSetup}
          onLog={(vehicleId) => setOverlay({ name: 'fuelLog', vehicleId })}
          onEditVehicle={(vehicleId) => setOverlay({ name: 'vehicle', vehicleId })}
        />
      )}
      <TabBar tab={tab} onChange={setTab} />
    </View>
  );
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
