import { requireOptionalNativeModule } from 'expo';

/** What the trip's Lock Screen card starts with. */
export interface TripCard {
  latitude: number;
  longitude: number;
  /** "School" */
  destination: string;
  placeId: string;
  /** Arrived = within this many miles (Setup's "I'm at a place if I'm within"). */
  radiusMiles: number;
  /** When you'll get there, ms since 1970. */
  etaMs: number;
  trafficLabel: string;
  trafficHex: string;
  delayMin: number;
  /** "Texted Mom & Dad", or "" when no start text was sent. */
  textedLine: string;
  /** "Tap to text “I am at school”" */
  arrivedLine: string;
  /** "I am at school": what the Messages sheet opens with after you tap the card. */
  arrivedMessage: string;
  /** Round 25: the whole drive in miles (for the progress bar). */
  totalMiles?: number;
  /** The place's icon as an SF Symbol ("graduationcap.fill") and its colours. */
  symbol?: string;
  colorHex?: string;
  deepHex?: string;
}

type NativeModule = {
  start(cfg: TripCard): Promise<void>;
  setTexted(line: string): Promise<void>;
  end(): Promise<void>;
  read(): { arrivedMessage: string; arrived: boolean };
  isEnabled(): boolean;
  addListener?(event: string, listener: () => void): { remove(): void };
};

/** Missing in Expo Go and older builds, so every call is optional. */
const Native = requireOptionalNativeModule<NativeModule>('CommuteTrip');

export const isTripCardAvailable = !!Native;

/** Shows the trip on the Lock Screen and follows the drive until you arrive or end it. */
export function startTripCard(cfg: TripCard) {
  Native?.start(cfg).catch(() => {});
}

/** The trip screen's latest arrival time and traffic, so the Lock Screen card shows the same. */
export function setTripEta(etaMs: number, delayMin: number, label: string, hex: string) {
  (Native as any)?.setEta?.(etaMs, delayMin, label, hex)?.catch?.(() => {});
}

export function setTripTexted(line: string) {
  Native?.setTexted(line).catch(() => {});
}

export function endTripCard() {
  Native?.end().catch(() => {});
}

/** The arrival text waiting to be sent. */
export function readTripCard(): { arrivedMessage: string; arrived: boolean } | null {
  try {
    return Native?.read() ?? null;
  } catch {
    return null;
  }
}

/** Fires when the drive reaches the destination (within the radius). */
export function onTripArrived(listener: () => void) {
  const sub = Native?.addListener?.('onTripArrived', listener);
  return () => sub?.remove();
}
