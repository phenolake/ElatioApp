import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, FlatList, Image, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { BASE, get, post, TrackRow } from '../api';
import { distanceKm, Fix, getFix } from '../gps';
import { pickMedia, uploadReady } from '../media';
import { stampCameraPhoto } from '../stamp';
import { Btn, C, Card, ErrorBox, fmtTime, H, Loading, Muted, Pill } from '../ui';

type Place = { name: string; lat: number | null; lng: number | null };

export default function Tracker({ viewUser }: { viewUser?: string }) {
  const [rows, setRows] = useState<TrackRow[] | null>(null);
  const [km, setKm] = useState(0);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [picker, setPicker] = useState(false);
  const [places, setPlaces] = useState<Place[]>([]);
  const [clients, setClients] = useState<string[]>([]);
  const [fix, setFix] = useState<Fix | null>(null);
  const [q, setQ] = useState('');
  const [sitePhotos, setSitePhotos] = useState(false); // the server can save Reached / Leave photos
  const [view, setView] = useState<{ id: number; title: string } | null>(null);
  const readOnly = !!viewUser;

  const load = useCallback(async () => {
    setErr('');
    try {
      const r = await get<{ rows: TrackRow[]; total_km: number; site_photos?: boolean }>('/api/m/tracker' + (viewUser ? `?user=${encodeURIComponent(viewUser)}` : ''));
      setRows(r.rows);
      setKm(r.total_km);
      setSitePhotos(!!r.site_photos);
    } catch (e: any) {
      setErr(e.message);
    }
  }, [viewUser]);

  useEffect(() => {
    load();
  }, [load]);

  const openSite = rows ? [...rows].reverse().find((r) => r.type === 'Work' && r.entry && !r.exit) : undefined;

  const openPicker = async () => {
    setErr('');
    setQ('');
    setBusy('pick');
    try {
      const [p, f] = await Promise.all([get<{ locations: Place[]; clients: string[] }>('/api/m/places'), getFix()]);
      setPlaces(p.locations);
      setClients(p.clients);
      setFix(f);
      setPicker(true);
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy('');
    }
  };

  const options = useMemo(() => {
    const ql = q.trim().toLowerCase();
    const locs = places
      .map((p) => ({ name: p.name, km: fix && p.lat != null && p.lng != null ? distanceKm(fix, { lat: p.lat, lng: p.lng }) : null, kind: 'Saved site' }))
      .sort((a, b) => (a.km ?? 9999) - (b.km ?? 9999));
    const names = new Set(locs.map((l) => l.name.toLowerCase()));
    const cl = clients.filter((c) => !names.has(c.toLowerCase())).map((c) => ({ name: c, km: null as number | null, kind: 'Client' }));
    let all = [...locs, ...cl];
    if (ql) all = all.filter((o) => o.name.toLowerCase().includes(ql));
    else all = all.slice(0, 40);
    if (ql && !all.some((o) => o.name.toLowerCase() === ql)) all.push({ name: q.trim(), km: null, kind: 'New place' });
    return all;
  }, [q, places, clients, fix]);

  // Live camera photo with the GPS stamp (no gallery), saved together with the visit. Returns null if the person cancelled.
  const mark = async (action: 'arrive' | 'leave', place: string) => {
    const f = await getFix();
    if (!sitePhotos) return post<{ rows: TrackRow[] }>('/api/m/tracker', { action, place, lat: f.lat, lng: f.lng, accuracy: f.accuracy });
    const a = await pickMedia(false, 'camera');
    if (!a) return null;
    const s = await stampCameraPhoto({ uri: a.uri, width: a.width, height: a.height }, f);
    if (!s) return null;
    return uploadReady<{ rows: TrackRow[] }>('/api/m/tracker', { uri: s.uri, name: `${action}.jpg`, type: 'image/jpeg', fix: f }, { action, place });
  };

  const arrive = async (place: string) => {
    setPicker(false);
    setBusy('arrive');
    setErr('');
    try {
      const r = await mark('arrive', place);
      if (!r) return;
      setRows(r.rows);
      load();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy('');
    }
  };

  const leave = () =>
    Alert.alert(`Leave ${openSite?.place}?`, sitePhotos ? 'Take a photo of the site now. Your exit time and location will be saved with it.' : 'Your exit time and location will be saved.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Leave site',
        onPress: async () => {
          setBusy('leave');
          setErr('');
          try {
            const r = await mark('leave', '');
            if (!r) return;
            setRows(r.rows);
            load();
          } catch (e: any) {
            setErr(e.message);
          } finally {
            setBusy('');
          }
        },
      },
    ]);

  if (!rows) return err ? <View style={{ padding: 16 }}><ErrorBox text={err} onRetry={load} /></View> : <Loading />;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} colors={[C.gold]} />}>
        <ErrorBox text={err} />
        <Card>
          {openSite ? (
            <>
              <Pill text="AT SITE" tone="blue" />
              <Text style={st.big}>{openSite.place}</Text>
              <Muted>Since {fmtTime(openSite.entry)}</Muted>
            </>
          ) : (
            <>
              <Pill text="NOT AT A SITE" tone="grey" />
              <Text style={st.big}>{rows.length ? 'Travelling / office' : 'Start your day'}</Text>
              <Muted>Tap "Reached a site" as soon as you arrive anywhere.</Muted>
            </>
          )}
          {!readOnly && (
            <View style={{ gap: 10, marginTop: 14 }}>
              <Btn label={openSite ? 'Reached the next site' : 'Reached a site'} kind="green" big busy={busy === 'pick' || busy === 'arrive'} onPress={openPicker} />
              {openSite && <Btn label="Leave this site" kind="primary" busy={busy === 'leave'} onPress={leave} />}
              {sitePhotos && <Muted style={{ textAlign: 'center', fontSize: 12 }}>📷 A live photo with GPS location is taken when you reach and when you leave a site.</Muted>}
              <Muted style={{ textAlign: 'center', fontSize: 12 }}>Travel between sites and kilometres are added automatically.</Muted>
            </View>
          )}
        </Card>

        <Card>
          <H>Today · {rows.filter((r) => r.type === 'Work').length} visits · {km} km</H>
          {rows.map((r) => (
            <View key={r.id} style={st.line}>
              <Text style={st.time}>
                {fmtTime(r.entry)}
                {'\n'}
                <Text style={{ color: C.ink2 }}>{r.exit ? fmtTime(r.exit) : 'now'}</Text>
              </Text>
              <View style={[st.dot, { backgroundColor: r.type === 'Travel' ? C.amber : C.blue }]} />
              <View style={{ flex: 1 }}>
                {r.type === 'Travel' ? (
                  <>
                    <Text style={st.place}>🚗 {r.from} → {r.to}</Text>
                    <Muted>{r.km != null ? `${r.km} km` : 'Distance not known'}{/approx/i.test(r.description) ? ' (approx.)' : ''}</Muted>
                  </>
                ) : (
                  <>
                    <Text style={st.place}>📍 {r.place || '-'}</Text>
                    {!!r.description && <Muted>{r.description}</Muted>}
                    {(!!r.arrive_photo || !!r.leave_photo) && (
                      <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
                        {([[r.arrive_photo, 'Reached', r.entry], [r.leave_photo, 'Left', r.exit]] as const).map(([id, label, time]) =>
                          id ? (
                            <Pressable key={label} onPress={() => setView({ id, title: `${label} · ${r.place} · ${fmtTime(time)}` })}>
                              <Image source={{ uri: `${BASE}/api/m/file/${id}` }} style={st.thumb} />
                              <Text style={st.thumbCap}>{label} · {fmtTime(time)}</Text>
                            </Pressable>
                          ) : null,
                        )}
                      </View>
                    )}
                  </>
                )}
              </View>
            </View>
          ))}
          {!rows.length && <Muted style={{ marginTop: 6 }}>No entries yet today.</Muted>}
        </Card>
      </ScrollView>

      <Modal visible={!!view} transparent animationType="fade" onRequestClose={() => setView(null)}>
        <Pressable style={st.viewer} onPress={() => setView(null)}>
          {!!view && <Image source={{ uri: `${BASE}/api/m/file/${view.id}` }} style={{ width: '100%', height: '82%' }} resizeMode="contain" />}
          <Text style={st.viewerText}>{view?.title}</Text>
          <Text style={[st.viewerText, { fontWeight: '400', fontSize: 12 }]}>Tap to close</Text>
        </Pressable>
      </Modal>

      <Modal visible={picker} animationType="slide" onRequestClose={() => setPicker(false)}>
        <View style={{ flex: 1, backgroundColor: C.bg }}>
          <View style={st.mHead}>
            <Text style={st.mTitle}>Where are you?</Text>
            <Pressable onPress={() => setPicker(false)} hitSlop={12}>
              <Text style={{ color: C.red, fontWeight: '700', fontSize: 15 }}>Cancel</Text>
            </Pressable>
          </View>
          <TextInput value={q} onChangeText={setQ} placeholder="Search site or client, or type a new place" placeholderTextColor="#9A948A" style={st.search} autoFocus={false} />
          <FlatList
            data={options}
            keyExtractor={(o, i) => o.kind + o.name + i}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }}
            renderItem={({ item }) => (
              <Pressable onPress={() => arrive(item.name)} style={({ pressed }) => [st.opt, pressed && { backgroundColor: C.goldSoft }]}>
                <View style={{ flex: 1 }}>
                  <Text style={st.optName}>{item.kind === 'New place' ? `Use "${item.name}"` : item.name}</Text>
                  <Muted style={{ fontSize: 12 }}>{item.kind}</Muted>
                </View>
                {item.km != null && <Pill text={item.km < 1 ? `${Math.round(item.km * 1000)} m` : `${item.km.toFixed(1)} km`} tone={item.km < 0.5 ? 'green' : 'grey'} />}
              </Pressable>
            )}
            ListHeaderComponent={fix && !q ? <Muted style={{ marginBottom: 8 }}>Nearest saved sites first.</Muted> : undefined}
          />
        </View>
      </Modal>
    </View>
  );
}

const st = StyleSheet.create({
  big: { fontSize: 22, fontWeight: '800', color: C.ink, marginTop: 8 },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 10, borderTopWidth: 1, borderTopColor: C.line },
  time: { width: 70, fontSize: 12, fontWeight: '700', color: C.ink, lineHeight: 18 },
  dot: { width: 10, height: 10, borderRadius: 5, marginTop: 4 },
  place: { fontSize: 15, fontWeight: '700', color: C.ink },
  thumb: { width: 84, height: 112, borderRadius: 10, backgroundColor: C.line },
  thumbCap: { fontSize: 11, color: C.ink2, marginTop: 3 },
  viewer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', alignItems: 'center', justifyContent: 'center', padding: 12 },
  viewerText: { color: '#fff', fontWeight: '700', fontSize: 14, marginTop: 8, textAlign: 'center' },
  mHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, paddingTop: 48 },
  mTitle: { fontSize: 20, fontWeight: '800', color: C.ink },
  search: { marginHorizontal: 16, marginBottom: 10, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 14, fontSize: 16, backgroundColor: '#fff', color: C.ink },
  opt: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#fff', borderRadius: 12, padding: 14, marginBottom: 8, borderWidth: 1, borderColor: C.line },
  optName: { fontSize: 15, fontWeight: '700', color: C.ink },
});
