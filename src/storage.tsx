import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Settings } from './types';

const KEY = 'commute.settings.v1';

// Starting setup, copied from the "Commute" shortcut. Everything is editable in Setup.
export const DEFAULTS: Settings = {
  places: [
    {
      id: 'school',
      name: 'School',
      address: 'Pace University, Pleasantville, NY',
      latitude: null,
      longitude: null,
      icon: 'school',
    },
    {
      id: 'home',
      name: 'Home',
      address: 'Taconic Center Ln, NY',
      latitude: null,
      longitude: null,
      icon: 'home',
    },
  ],
  recents: [],
  alertsSource: 'off',
  // Filled into the To: line when you tap Text. Numbers are entered once in Setup.
  contacts: [
    { id: 'mom', name: 'Mom', phone: '' },
    { id: 'dad', name: 'Dad', phone: '' },
  ],
  radiusMiles: 1,
  tripDefaults: { text: false, music: true, nav: 'waze' },
  playlistName: 'lofi',
  vehicles: [],
  fillUps: [],
  activeVehicleId: null,
  milesSinceFill: {},
  newsFilter: 'roads',
};

type Ctx = {
  settings: Settings;
  ready: boolean;
  /** Nothing was saved on this phone yet (new install): a good time to offer an iCloud restore. */
  fresh: boolean;
  update: (fn: (s: Settings) => Settings) => void;
};

const SettingsContext = createContext<Ctx | null>(null);

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULTS);
  const [ready, setReady] = useState(false);
  const [fresh, setFresh] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (!raw) {
          setFresh(true);
          return;
        }
        try {
          setSettings({ ...DEFAULTS, ...JSON.parse(raw) });
        } catch {
          // Corrupt data: keep the defaults.
        }
      })
      .finally(() => setReady(true));
  }, []);

  const update = useCallback((fn: (s: Settings) => Settings) => {
    setSettings((prev) => {
      const next = fn(prev);
      AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  return (
    <SettingsContext.Provider value={{ settings, ready, fresh, update }}>{children}</SettingsContext.Provider>
  );
}

export function useSettings(): Ctx {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings must be used inside SettingsProvider');
  return ctx;
}

export const newId = () => Math.random().toString(36).slice(2, 10);
