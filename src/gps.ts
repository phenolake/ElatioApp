import * as Location from 'expo-location';

export type Fix = { lat: number; lng: number; accuracy: number | null };

/** Current GPS position. Throws a clear message if location is off or not allowed. */
export async function getFix(): Promise<Fix> {
  const perm = await Location.requestForegroundPermissionsAsync();
  if (perm.status !== 'granted') {
    throw new Error('Location permission is needed. Allow location for Elatio in phone Settings → Apps → Elatio → Permissions.');
  }
  const on = await Location.hasServicesEnabledAsync();
  if (!on) {
    try {
      await Location.enableNetworkProviderAsync();
    } catch {
      throw new Error('Turn on Location (GPS) on your phone, then try again.');
    }
  }
  try {
    const pos = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), 20000)),
    ]);
    return { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy ?? null };
  } catch {
    const last = await Location.getLastKnownPositionAsync({ maxAge: 5 * 60 * 1000 });
    if (last) return { lat: last.coords.latitude, lng: last.coords.longitude, accuracy: last.coords.accuracy ?? null };
    throw new Error("Couldn't get your location. Step outside or near a window and try again.");
  }
}

export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371;
  const toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
