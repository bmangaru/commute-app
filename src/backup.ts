import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { icloudIsOn, icloudLoad, icloudSave } from '../modules/commute-route';
import { DEFAULTS } from './storage';
import type { Settings } from './types';

/**
 * Round 28: automatic backup to the user's own iCloud Drive (iCloud Drive › Commute), the same
 * way Lift does it. One JSON file, no server. Nothing secret lives in Commute's settings, so the
 * whole thing is backed up (places, contacts, fill-ups, vehicles, choices).
 */

const STATE_KEY = 'commute.backup.v1';

export type BackupState = {
  /** The Setup switch (on by default). */
  on: boolean;
  /** When the last backup was saved (ms), if ever. */
  savedAt: number | null;
  /** Why the last save didn't happen, e.g. "iCloud Drive is off on this iPhone". */
  error: string | null;
};

let state: BackupState = { on: true, savedAt: null, error: null };
const listeners = new Set<(s: BackupState) => void>();
let loaded = false;

function set(next: Partial<BackupState>) {
  state = { ...state, ...next };
  AsyncStorage.setItem(STATE_KEY, JSON.stringify({ on: state.on, savedAt: state.savedAt })).catch(() => {});
  listeners.forEach((l) => l(state));
}

export async function loadBackupState() {
  if (loaded) return state;
  loaded = true;
  try {
    const raw = await AsyncStorage.getItem(STATE_KEY);
    if (raw) state = { ...state, ...JSON.parse(raw) };
  } catch {
    // keep the defaults
  }
  listeners.forEach((l) => l(state));
  return state;
}

/** For Setup: the switch and "Saved 5 min ago". */
export function useBackupState() {
  const [s, setS] = useState(state);
  useEffect(() => {
    listeners.add(setS);
    loadBackupState();
    return () => {
      listeners.delete(setS);
    };
  }, []);
  return s;
}

export function setBackupOn(on: boolean) {
  set({ on });
}

export function makeBackup(s: Settings) {
  return JSON.stringify({ app: 'commute', version: 1, savedAt: Date.now(), settings: s }, null, 1);
}

/** The settings inside a backup file, or null if it isn't a Commute backup. */
export function readBackup(text: string): Settings | null {
  try {
    const data = JSON.parse(text);
    if (data?.app !== 'commute' || !data.settings) return null;
    return { ...DEFAULTS, ...data.settings };
  } catch {
    return null;
  }
}

/** Saves now (if the switch is on). Quietly notes why when it can't. */
export async function backupNow(s: Settings, force = false) {
  await loadBackupState();
  if (!state.on && !force) return;
  if (!icloudIsOn()) {
    set({ error: 'iCloud Drive is off on this iPhone' });
    return;
  }
  try {
    const savedAt = await icloudSave(makeBackup(s));
    set({ savedAt, error: null });
  } catch (e: any) {
    set({ error: e?.message ?? "Couldn't save to iCloud" });
  }
}

/** The backup in iCloud, if there is one (waits up to 15 s for it to download on a new phone). */
export async function findBackup(): Promise<{ settings: Settings; savedAt: number } | null> {
  if (!icloudIsOn()) return null;
  const file = await icloudLoad();
  if (!file) return null;
  const settings = readBackup(file.text);
  return settings ? { settings, savedAt: file.savedAt } : null;
}

/** "5 min ago, 9:14 PM" */
export function savedLabel(t: number) {
  const mins = Math.round((Date.now() - t) / 60000);
  const time = new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  if (mins < 1) return `Just now, ${time}`;
  if (mins < 60) return `${mins} min ago, ${time}`;
  const sameDay = new Date(t).toDateString() === new Date().toDateString();
  return sameDay ? `Today, ${time}` : `${new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${time}`;
}
