import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Linking, ScrollView, useWindowDimensions, View } from 'react-native';
import { backupNow, findBackup, savedLabel } from './src/backup';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { Weather } from './modules/commute-route';
import { endTripCard, readTripCard } from './modules/commute-trip';
import { sendCheckIn } from './src/actions';
import OverlayPage from './src/components/OverlayPage';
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
import DayWeatherScreen from './src/screens/DayWeatherScreen';
import WeatherScreen from './src/screens/WeatherScreen';
import { SettingsProvider, useSettings } from './src/storage';
import { C } from './src/theme';
import type { Place } from './src/types';
import UpdateGate from './src/UpdateGate';
import * as haptic from './src/haptics';

/** Full-screen pages that open on top of the tabs. They stack, so closing one shows the one under it. */
export type Overlay =
  | { name: 'search' }
  | { name: 'weather'; current: Weather | null }
  | { name: 'weatherDay'; w: Weather; day: number }
  | { name: 'trip'; place: Place }
  | { name: 'music' }
  | { name: 'setup' }
  | { name: 'editPlace'; placeId: string | null }
  | { name: 'fuelLog'; vehicleId: string }
  | { name: 'vehicle'; vehicleId: string | null };

export type Nav = {
  open: (p: Overlay) => void;
  back: () => void;
  /** Swap the top page for another (search → trip). */
  replace: (p: Overlay) => void;
};

/** One open page. `closing` = sliding away; `replaces` = the page it swaps out once it has slid in. */
type Entry = { id: number; page: Overlay; closing: boolean; replaces?: number };

/**
 * Round 28: iCloud backup. Saves 4 s after anything changes and when Commute goes to the
 * background. On a new install with a backup in iCloud, asks once to restore it first.
 */
function useICloudBackup() {
  const { ready, fresh, settings, update } = useSettings();
  const checked = useRef(false);
  const dirty = useRef(false);
  const latest = useRef(settings);
  latest.current = settings;

  // New install: offer the backup before saving anything over it.
  useEffect(() => {
    if (!ready || checked.current) return;
    if (!fresh) {
      checked.current = true;
      return;
    }
    findBackup().then((found) => {
      if (!found) {
        checked.current = true;
        return;
      }
      Alert.alert('Restore from iCloud?', `Commute found a backup from ${savedLabel(found.savedAt)}: your places, contacts and fill-ups.`, [
        { text: 'Not now', style: 'cancel', onPress: () => (checked.current = true) },
        {
          text: 'Restore',
          onPress: () => {
            update(() => found.settings);
            checked.current = true;
          },
        },
      ]);
    });
  }, [ready, fresh]);

  // Save 4 seconds after a change.
  useEffect(() => {
    if (!ready || !checked.current) return;
    dirty.current = true;
    const t = setTimeout(() => {
      dirty.current = false;
      backupNow(latest.current);
    }, 4000);
    return () => clearTimeout(t);
  }, [settings, ready]);

  // And right away when Commute goes to the background with unsaved changes.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'background' && dirty.current && checked.current) {
        dirty.current = false;
        backupNow(latest.current);
      }
    });
    return () => sub.remove();
  }, []);
}

function Router() {
  const { ready, settings } = useSettings();
  useArrivalTextLink(settings.contacts);
  useICloudBackup();
  const [tab, setTab] = useState<Tab>('drive');
  const [pages, setPages] = useState<Entry[]>([]);
  const nextId = useRef(1);
  const tabBarHeight = useTabBarHeight();

  /** Start sliding a page away. With no id, the top page that isn't already leaving. */
  const close = useCallback((id?: number) => {
    setPages((s) => {
      const target = id ?? [...s].reverse().find((e) => !e.closing)?.id;
      return s.map((e) => (e.id === target ? { ...e, closing: true } : e));
    });
  }, []);
  const remove = useCallback((id: number) => setPages((s) => s.filter((e) => e.id !== id)), []);

  const nav: Nav = {
    open: useCallback((p: Overlay) => setPages((s) => [...s, { id: nextId.current++, page: p, closing: false }]), []),
    back: useCallback(() => close(), [close]),
    // The new page slides in over the old one; the old one goes once it's covered.
    replace: useCallback(
      (p: Overlay) =>
        setPages((s) => {
          const top = [...s].reverse().find((e) => !e.closing);
          return [...s, { id: nextId.current++, page: p, closing: false, replaces: top?.id }];
        }),
      [],
    ),
  };

  if (!ready) return <View style={{ flex: 1, backgroundColor: C.bg }} />;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <TabPager tab={tab} onTab={setTab} nav={nav} bottomInset={tabBarHeight} covered={pages.length > 0} />
      {/* Every open page stays mounted, so a trip keeps going while its music page is open. */}
      {pages.map((e) => (
        <OverlayPage
          key={e.id}
          // Music rises from the bottom; every other page (the day pages too) slides in from the right.
          from={e.page.name === 'music' ? 'bottom' : 'right'}
          // A trip can't be swiped away by accident: use its own back or End button.
          swipe={e.page.name !== 'trip'}
          closing={e.closing}
          onSwipeClose={() => close(e.id)}
          onShown={() => e.replaces != null && remove(e.replaces)}
          onGone={() => remove(e.id)}
        >
          {renderPage(e.page, nav)}
        </OverlayPage>
      ))}
    </View>
  );
}

function renderPage(page: Overlay, nav: Nav) {
  switch (page.name) {
    case 'trip':
      return <TripScreen key={page.place.id} place={page.place} onDone={nav.back} onMusic={() => nav.open({ name: 'music' })} />;
    case 'search':
      return (
        <SearchScreen
          onCancel={nav.back}
          onGo={(place) => nav.replace({ name: 'trip', place })}
          onEditPlace={(placeId) => nav.open({ name: 'editPlace', placeId })}
        />
      );
    case 'weather':
      return <WeatherScreen initial={page.current} onBack={nav.back} onDay={(w, day) => nav.open({ name: 'weatherDay', w, day })} />;
    case 'weatherDay':
      return <DayWeatherScreen w={page.w} day={page.day} onBack={nav.back} />;
    case 'music':
      return <MusicScreen onClose={nav.back} />;
    case 'setup':
      return (
        <SetupScreen
          onBack={nav.back}
          onEditPlace={(placeId) => nav.open({ name: 'editPlace', placeId })}
          onMusic={() => nav.open({ name: 'music' })}
        />
      );
    case 'editPlace':
      return <PlaceEditor placeId={page.placeId} onClose={nav.back} />;
    case 'fuelLog':
      return <FuelLogScreen vehicleId={page.vehicleId} onClose={nav.back} />;
    case 'vehicle':
      return <VehicleEditor vehicleId={page.vehicleId} onClose={nav.back} />;
  }
}

/**
 * Tapping the trip's Lock Screen card after you arrive opens commute://text-arrived:
 * the Messages sheet opens with "I am at school" filled in. You still tap Send.
 */
function useArrivalTextLink(contacts: Parameters<typeof sendCheckIn>[0]) {
  const contactsRef = useRef(contacts);
  contactsRef.current = contacts;
  useEffect(() => {
    const handle = async (url?: string | null) => {
      if (!url || !url.includes('text-arrived')) return;
      const card = readTripCard();
      if (!card?.arrivedMessage) return;
      // Let the app finish coming to the front before the sheet opens.
      await new Promise((r) => setTimeout(r, 500));
      const r = await sendCheckIn(contactsRef.current, card.arrivedMessage);
      if (r === 'sent') {
        haptic.success();
        endTripCard();
      }
    };
    Linking.getInitialURL().then(handle);
    const sub = Linking.addEventListener('url', (e) => handle(e.url));
    return () => sub.remove();
  }, []);
}

const ORDER: Tab[] = ['news', 'drive', 'fuel'];

/**
 * Conditions · Drive · Fuel side by side: swipe between them, or tap the tab bar.
 * The tab bar follows the swipe. All three stay loaded, so each keeps its place.
 * Built like Lift's pager, so both apps in the suite feel the same.
 */
function TabPager({ tab, onTab, nav, bottomInset, covered }: { tab: Tab; onTab: (t: Tab) => void; nav: Nav; bottomInset: number; covered: boolean }) {
  const { width } = useWindowDimensions();
  const ref = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const index = ORDER.indexOf(tab);
  const shown = useRef(index);
  // While the Drive map is opened full screen, drags move the map instead of the pages.
  const [mapOpen, setMapOpen] = useState(false);

  // A tab tap slides to that page.
  useEffect(() => {
    if (shown.current !== index) {
      shown.current = index;
      ref.current?.scrollTo({ x: index * width, animated: true });
    }
  }, [index, width]);
  // Keep the page lined up if the screen width changes.
  useEffect(() => {
    ref.current?.scrollTo({ x: shown.current * width, animated: false });
  }, [width]);

  // The page you start on is set once. Passing it again on every redraw fought the swipe
  // and could leave it stuck halfway between two pages (found in Lift).
  const startOffset = useRef({ x: index * width, y: 0 }).current;

  /** Which page a scroll position is on, and light that tab. */
  const light = (x: number) => {
    const i = Math.max(0, Math.min(ORDER.length - 1, Math.round(x / width)));
    if (i !== shown.current) {
      shown.current = i;
      haptic.tick();
      onTab(ORDER[i]);
    }
    return i;
  };

  /** Safety net: if a swipe ever stops between pages, slide to the nearest one. */
  const snapTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const snap = (x: number) => {
    clearTimeout(snapTimer.current);
    snapTimer.current = setTimeout(() => {
      const i = light(x);
      if (Math.abs(x - i * width) > 1) ref.current?.scrollTo({ x: i * width, animated: true });
    }, 120);
  };
  useEffect(() => () => clearTimeout(snapTimer.current), []);

  const openSetup = () => nav.open({ name: 'setup' });
  // Only the page you can see refreshes itself (music polling, mostly).
  const visible = (t: Tab) => tab === t && !covered;

  return (
    <>
      <ScrollView
        ref={ref}
        horizontal
        pagingEnabled
        bounces={false}
        scrollEnabled={!(mapOpen && tab === 'drive')}
        showsHorizontalScrollIndicator={false}
        directionalLockEnabled
        keyboardShouldPersistTaps="handled"
        contentOffset={startOffset}
        scrollEventThrottle={32}
        onScroll={(e) => light(e.nativeEvent.contentOffset.x)}
        onScrollBeginDrag={() => clearTimeout(snapTimer.current)}
        onScrollEndDrag={(e) => snap(e.nativeEvent.contentOffset.x)}
        onMomentumScrollBegin={() => clearTimeout(snapTimer.current)}
        onMomentumScrollEnd={(e) => snap(e.nativeEvent.contentOffset.x)}
      >
        <View style={{ width }}>
          <NewsScreen
            bottomInset={bottomInset}
            onSetup={openSetup}
            onShowAlerts={() => onTab('drive')}
            onDay={(w, day) => nav.open({ name: 'weatherDay', w, day })}
          />
        </View>
        <View style={{ width }}>
          <HomeScreen
            bottomInset={bottomInset}
            active={visible('drive')}
            onMapOpen={setMapOpen}
            onPage={tab === 'drive'}
            onStart={(place) => nav.open({ name: 'trip', place })}
            onWeather={(current) => nav.open({ name: 'weather', current })}
            onSearch={() => nav.open({ name: 'search' })}
            onSetup={openSetup}
            onMusic={() => nav.open({ name: 'music' })}
            onAddPlace={() => nav.open({ name: 'editPlace', placeId: null })}
            onEditPlace={(placeId) => nav.open({ name: 'editPlace', placeId })}
          />
        </View>
        <View style={{ width }}>
          <FuelScreen
            bottomInset={bottomInset}
            onSetup={openSetup}
            onLog={(vehicleId) => nav.open({ name: 'fuelLog', vehicleId })}
            onEditVehicle={(vehicleId) => nav.open({ name: 'vehicle', vehicleId })}
          />
        </View>
      </ScrollView>
      <TabBar tab={tab} onChange={onTab} />
    </>
  );
}

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <UpdateGate>
          <SettingsProvider>
            <Router />
          </SettingsProvider>
        </UpdateGate>
        <StatusBar style="light" />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
