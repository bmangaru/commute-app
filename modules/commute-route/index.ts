import { requireOptionalNativeModule } from 'expo';

export type DriveRoute = {
  seconds: number;
  meters: number;
  coordinates: { latitude: number; longitude: number }[];
};

type NativeModule = {
  getDriveRoute(fromLat: number, fromLng: number, toLat: number, toLng: number): Promise<DriveRoute>;
};

// Missing in Expo Go (it only exists in your own TestFlight build), so the app
// still runs there; drive times just show as "—".
const Native = requireOptionalNativeModule<NativeModule>('CommuteRoute');

export const isRouteAvailable = Native != null;

export async function getDriveRoute(
  from: { latitude: number; longitude: number },
  to: { latitude: number; longitude: number },
): Promise<DriveRoute | null> {
  if (!Native) return null;
  try {
    return await Native.getDriveRoute(from.latitude, from.longitude, to.latitude, to.longitude);
  } catch {
    return null;
  }
}
