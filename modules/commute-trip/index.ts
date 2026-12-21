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
  /** "Texted Mom & Dad: “I'm leaving home”" or "Not texted yet" */
  textedLine: string;
  /** "Tap to text Mom & Dad: “I am at school”" */
  arrivedLine: string;
  /** "I am at school": what the Messages sheet opens with after you tap the card. */
  arrivedMessage: string;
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
