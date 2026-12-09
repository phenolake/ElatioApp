// Burns a "GPS Map Camera" style stamp (time, date, day, address, lat/long) into photos taken in the app.
// <StampHost /> is mounted once in App.tsx; stampPhoto() shows the stamped photo for a moment and returns the new file.
import * as Location from 'expo-location';
import { useEffect, useRef, useState } from 'react';
import { Image, Modal, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { Fix, getFix } from './gps';
import { Btn } from './ui';

type Req = { uri: string; width: number; height: number; fix: Fix | null; place: string; address: string; when: Date; resolve: (uri: string | null) => void };
let open: ((r: Req) => void) | null = null;

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const p2 = (n: number) => String(n).padStart(2, '0');

async function lookupAddress(fix: Fix | null) {
  if (!fix) return { place: '', address: '' };
  try {
    const [a] = await Promise.race([
      Location.reverseGeocodeAsync({ latitude: fix.lat, longitude: fix.lng }),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), 8000)),
    ]);
    if (!a) return { place: '', address: '' };
    const place = [a.city || a.subregion || a.district, a.region, a.country].filter(Boolean).join(', ');
    const address = a.formattedAddress || [a.name, a.street, a.district, a.city, [a.region, a.postalCode].filter(Boolean).join(' '), a.country].filter(Boolean).join(', ');
    return { place, address };
  } catch {
    return { place: '', address: '' };
  }
}

/** Adds the location stamp to a camera photo. Returns the stamped photo and the GPS fix, or null if the person cancelled. */
export async function stampCameraPhoto(asset: { uri: string; width: number; height: number }, knownFix?: Fix | null) {
  let fix = knownFix ?? null;
  if (knownFix === undefined) {
    try {
      fix = await getFix();
    } catch {
      fix = null;
    }
  }
  const { place, address } = await lookupAddress(fix);
  if (!open) return { uri: asset.uri, fix };
  const uri = await new Promise<string | null>((resolve) => open!({ ...asset, fix, place, address, when: new Date(), resolve }));
  return uri ? { uri, fix } : null;
}

export function StampHost() {
  const [req, setReq] = useState<Req | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const shot = useRef<any>(null);
  const win = useWindowDimensions();

  useEffect(() => {
    open = (r) => {
      setLoaded(false);
      setBusy(false);
      setReq(r);
    };
    return () => {
      open = null;
    };
  }, []);

  if (!req) return null;
  const ratio = req.width && req.height ? req.height / req.width : 4 / 3;
  let w = win.width - 24;
  let h = w * ratio;
  const maxH = win.height * 0.68;
  if (h > maxH) {
    h = maxH;
    w = h / ratio;
  }
  const u = w / 100; // stamp sizes scale with the photo
  const d = req.when;
  const hr = d.getHours() % 12 || 12;
  const time = `${p2(hr)}:${p2(d.getMinutes())} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
  const date = `${p2(d.getDate())} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;

  const finish = (uri: string | null) => {
    const r = req;
    setReq(null);
    r.resolve(uri);
  };
  const use = async () => {
    setBusy(true);
    try {
      const outW = Math.min(req.width || 1200, 1600);
      const uri = await captureRef(shot, { format: 'jpg', quality: 0.85, width: outW, height: Math.round(outW * ratio), result: 'tmpfile' });
      finish(uri);
    } catch {
      finish(req.uri); // could not stamp: send the plain photo rather than lose it
    }
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => finish(null)}>
      <View style={st.overlay}>
        <View ref={shot} collapsable={false} style={{ width: w, height: h, backgroundColor: '#000' }}>
          <Image source={{ uri: req.uri }} style={{ width: w, height: h }} onLoad={() => setLoaded(true)} onError={() => setLoaded(true)} />
          <View style={[st.box, { left: 3 * u, right: 3 * u, bottom: 3 * u, padding: 3 * u, borderRadius: 2 * u }]}>
            <Text style={[st.brand, { fontSize: 2.6 * u, top: -5.2 * u, right: 0, paddingHorizontal: 1.6 * u, paddingVertical: 0.6 * u, borderRadius: 1.2 * u }]}>📍 Elatio · GPS Camera</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={[st.white, { fontSize: 8.4 * u, fontWeight: '700' }]}>{time}</Text>
              <View style={{ width: 0.6 * u, alignSelf: 'stretch', backgroundColor: '#F5B700', marginHorizontal: 3 * u }} />
              <View>
                <Text style={[st.white, { fontSize: 5 * u, fontWeight: '700' }]}>{date}</Text>
                <Text style={[st.white, { fontSize: 5 * u, fontWeight: '700' }]}>{DAYS[d.getDay()]}</Text>
              </View>
            </View>
            {!!req.place && <Text style={[st.white, { fontSize: 4.4 * u, fontWeight: '700', marginTop: 1.5 * u }]}>{req.place} 🇮🇳</Text>}
            {!!req.address && <Text style={[st.white, { fontSize: 3.4 * u, marginTop: 0.8 * u }]}>{req.address}</Text>}
            <Text style={[st.white, { fontSize: 3.4 * u, marginTop: 0.8 * u }]}>
              {req.fix ? `Lat ${req.fix.lat.toFixed(6)}° Long ${req.fix.lng.toFixed(6)}°` : 'Location not available'}
            </Text>
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 10, width: w, marginTop: 14 }}>
          <Btn label="Cancel" kind="ghost" onPress={() => finish(null)} style={{ flex: 1, backgroundColor: '#fff' }} />
          <Btn label="Use photo" kind="gold" busy={busy} disabled={!loaded} onPress={use} style={{ flex: 2 }} />
        </View>
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', alignItems: 'center', justifyContent: 'center' },
  box: { position: 'absolute', backgroundColor: 'rgba(28,28,30,0.72)' },
  brand: { position: 'absolute', color: '#fff', fontWeight: '700', backgroundColor: 'rgba(28,28,30,0.72)', overflow: 'hidden' },
  white: { color: '#fff' },
});
