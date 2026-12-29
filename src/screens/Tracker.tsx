import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, FlatList, Image, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { BASE, DaySummary, get, post, TrackRow } from '../api';
import { distanceKm, Fix, getFix } from '../gps';
import { pickMedia, uploadReady } from '../media';
import { stampCameraPhoto } from '../stamp';
import { Btn, C, Card, ErrorBox, fmtMins, fmtTime, H, Loading, Muted, Pill } from '../ui';

type Kind = 'visit' | 'travel' | 'lunch' | 'work';
type Day = { rows: TrackRow[]; total_km: number; site_photos?: boolean; journey?: boolean; summary?: DaySummary };
const KINDS: { kind: Kind; label: string; icon: string; color: string }[] = [
  { kind: 'visit', label: 'Visit', icon: '📍', color: C.blue },
  { kind: 'travel', label: 'Travel', icon: '🚗', color: C.amber },
  { kind: 'lunch', label: 'Lunch', icon: '🍽️', color: C.green },
  { kind: 'work', label: 'Work', icon: '💼', color: C.dark },
];
const kindOf = (type: string) => KINDS.find((k) => k.label === type) ?? KINDS[3];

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
  const [summary, setSummary] = useState<DaySummary | null>(null); // servers with the four buttons
  const [loadedAt, setLoadedAt] = useState(Date.now());
  const [now, setNow] = useState(Date.now());
  const [note, setNote] = useState<string | null>(null); // Work: the small "what are you working on" window
  const readOnly = !!viewUser;

  const show = useCallback((r: Day) => {
    setRows(r.rows);
    setKm(r.total_km);
    setSitePhotos(!!r.site_photos);
    setSummary(r.journey && r.summary ? r.summary : null);
    setLoadedAt(Date.now());
    setNow(Date.now());
  }, []);

  const load = useCallback(async () => {
    setErr('');
    try {
      show(await get<Day>('/api/m/tracker' + (viewUser ? `?user=${encodeURIComponent(viewUser)}` : '')));
    } catch (e: any) {
      setErr(e.message);
    }
  }, [viewUser, show]);

  useEffect(() => {
    load();
  }, [load]);

  // The running time on screen moves on without asking the server
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 20000);
    return () => clearInterval(t);
  }, []);
  const running = summary && rows?.length && !rows[rows.length - 1].exit && !summary.check_out ? rows[rows.length - 1] : undefined;
  const since = Math.max(0, Math.floor((now - loadedAt) / 60000));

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

  // Back from lunch to the same site: the visit goes on, so no new photo
  const backFromLunch = (place: string) => {
    const before = running?.type === 'Lunch' && rows ? rows[rows.length - 2] : undefined;
    return !!before?.site && before.place.trim().toLowerCase() === place.trim().toLowerCase();
  };

  // One tap ends what is running and starts the next. A photo is taken when reaching a site and when leaving one (not for lunch).
  const start = async (kind: Kind, place = '', workNote = '') => {
    setPicker(false);
    setNote(null);
    setBusy(kind);
    setErr('');
    try {
      const f = await getFix();
      const fields = { action: 'start', kind, place, note: workNote };
      if ((kind === 'visit' && !backFromLunch(place)) || (kind !== 'lunch' && running?.site)) {
        const a = await pickMedia(false, 'camera');
        if (!a) return;
        const s = await stampCameraPhoto({ uri: a.uri, width: a.width, height: a.height }, f);
        if (!s) return;
        show(await uploadReady<Day>('/api/m/tracker', { uri: s.uri, name: `${kind}.jpg`, type: 'image/jpeg', fix: f }, fields));
      } else {
        show(await post<Day>('/api/m/tracker', { ...fields, lat: f.lat, lng: f.lng, accuracy: f.accuracy }));
      }
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy('');
    }
  };

  const tapKind = (kind: Kind) => {
    if (kind === 'visit') return openPicker();
    if (kind === 'work') return setNote('');
    const ends = running ? `${running.type}${running.place ? ` at ${running.place}` : ''} ends now.` : '';
    const photo = kind === 'travel' && running?.site ? ' Take a photo of the site before you leave.' : '';
    Alert.alert(`Start ${kind === 'travel' ? 'Travel' : 'Lunch'}?`, `${ends}${photo} The time cannot be changed later.`.trim(), [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Start', onPress: () => start(kind) },
    ]);
  };

  const arrive = async (place: string) => {
    if (summary) return start('visit', place);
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
        {summary ? (
          <Card>
            {running ? (
              <>
                <Pill text={`${kindOf(running.type).icon} ${running.type.toUpperCase()}`} tone="blue" />
                <Text style={st.big}>{running.place || (running.type === 'Travel' ? `From ${running.from}` : running.type)}</Text>
                <Muted>Since {fmtTime(running.entry)} · {fmtMins((running.mins ?? 0) + since)}</Muted>
              </>
            ) : (
              <>
                <Pill text={summary.check_out ? 'DAY ENDED' : summary.check_in ? 'NOTHING RUNNING' : 'NOT CHECKED IN'} tone="grey" />
                <Text style={st.big}>{summary.check_out ? `Checked out at ${fmtTime(summary.check_out)}` : summary.check_in ? 'What are you doing now?' : 'Check in first'}</Text>
                {!summary.check_in && <Muted>Your day starts from the check in in Daily Attendance.</Muted>}
              </>
            )}
            {!readOnly && !!summary.check_in && !summary.check_out && (
              <>
                <View style={st.grid}>
                  {KINDS.map((k) => {
                    const on = running?.type === k.label;
                    const off = !!busy || (on && k.kind !== 'visit');
                    return (
                      <Pressable
                        key={k.kind}
                        disabled={off}
                        onPress={() => tapKind(k.kind)}
                        style={({ pressed }) => [st.kind, { backgroundColor: k.color, opacity: off && !on ? 0.5 : pressed ? 0.8 : 1 }, on && st.kindOn]}
                      >
                        <Text style={{ fontSize: 24 }}>{k.icon}</Text>
                        <Text style={st.kindText}>{busy === k.kind || (busy === 'pick' && k.kind === 'visit') ? 'Wait…' : k.label}</Text>
                        {on && <Text style={st.kindNow}>Running</Text>}
                      </Pressable>
                    );
                  })}
                </View>
                <Muted style={{ textAlign: 'center', fontSize: 12, marginTop: 10 }}>One tap ends the last entry and starts the new one. Your day ends when you check out in Daily Attendance.</Muted>
              </>
            )}
          </Card>
        ) : (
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
        )}

        {!!summary && !!summary.check_in && (
          <Card>
            <H>{fmtTime(summary.check_in)} – {summary.check_out ? fmtTime(summary.check_out) : 'now'} · {fmtMins(summary.total)}</H>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
              {KINDS.map((k) => (
                <Pill key={k.kind} text={`${k.icon} ${k.label} ${fmtMins(summary[k.kind])}`} tone="grey" />
              ))}
              {summary.red > 0 && <Pill text={`${summary.red} travel not marked`} tone="red" />}
            </View>
            {summary.sites.map((x) => (
              <View key={x.place} style={st.stay}>
                <Text style={[st.place, { flex: 1 }]}>{x.place}</Text>
                <Text style={st.place}>Stay {fmtMins(x.mins)}</Text>
              </View>
            ))}
          </Card>
        )}

        <Card>
          <H>Today · {summary?.visits ?? rows.filter((r) => r.type === 'Work').length} visits · {km} km</H>
          {!!summary?.boxes?.length && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10, marginBottom: 12 }} contentContainerStyle={{ gap: 10 }}>
              {summary.boxes.map((b, i) => (
                <View key={i} style={st.box}>
                  <Text style={st.boxTitle} numberOfLines={1}>{b.title === 'Attendance' ? '🕘' : '📍'} {b.title}</Text>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {([[b.start_photo, 'Start', b.start], [b.end_photo, 'End', b.end]] as const).map(([id, label, time]) => (
                      <Pressable key={label} disabled={!id} onPress={() => id && setView({ id, title: `${b.title} · ${label} ${fmtTime(time)}` })}>
                        {id ? <Image source={{ uri: `${BASE}/api/m/file/${id}` }} style={st.boxPic} /> : <View style={[st.boxPic, st.boxNone]}><Muted>–</Muted></View>}
                        <Text style={st.boxCap}>{label}{'\n'}{time ? fmtTime(time) : '–'}</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              ))}
            </ScrollView>
          )}
          {rows.map((r) => (
            <View key={r.id} style={st.line}>
              <View style={{ width: 84, gap: 4 }}>
                <TimeBox time={fmtTime(r.entry)} flag={r.start_flag} />
                <TimeBox time={r.exit ? fmtTime(r.exit) : !summary || running?.id === r.id ? 'now' : '--'} flag={r.end_flag} soft />
              </View>
              <View style={[st.dot, { backgroundColor: summary ? kindOf(r.type).color : r.type === 'Travel' ? C.amber : C.blue }]} />
              <View style={{ flex: 1 }}>
                {r.type === 'Travel' ? (
                  <>
                    <Text style={st.place}>🚗 {r.from} → {r.to || '…'}</Text>
                    <Muted>{r.km != null ? `${r.km} km` : r.exit ? 'Distance not known' : 'On the way'}{/approx/i.test(r.description) ? ' (approx.)' : ''}{r.mins != null ? ` · ${fmtMins(r.mins)}` : ''}</Muted>
                  </>
                ) : (
                  <>
                    <Text style={st.place}>{summary ? `${kindOf(r.type).icon} ${r.type}${r.place ? ` · ${r.place}` : ''}` : `📍 ${r.place || '-'}`}</Text>
                    {r.mins != null && <Muted>{r.site ? 'Stay ' : ''}{fmtMins(r.mins)}</Muted>}
                    {!!r.description && <Muted>{r.description}</Muted>}
                    {!summary && (!!r.arrive_photo || !!r.leave_photo) && (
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

      <Modal visible={note !== null} transparent animationType="fade" onRequestClose={() => setNote(null)}>
        <View style={st.noteBack}>
          <View style={st.noteBox}>
            <Text style={st.mTitle}>Start Work?</Text>
            <Muted style={{ marginTop: 4 }}>
              {running ? `${running.type}${running.place ? ` at ${running.place}` : ''} ends now. ` : ''}
              {running?.site ? 'Take a photo of the site before you leave. ' : ''}The time cannot be changed later.
            </Muted>
            <TextInput value={note ?? ''} onChangeText={setNote} placeholder="What are you working on? (optional)" placeholderTextColor="#9A948A" style={[st.search, { marginHorizontal: 0, marginTop: 12 }]} maxLength={250} />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Btn label="Cancel" kind="ghost" style={{ flex: 1 }} onPress={() => setNote(null)} />
              <Btn label="Start" style={{ flex: 1 }} onPress={() => start('work', '', (note ?? '').trim())} />
            </View>
          </View>
        </View>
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

/** A time of the day. On red with the reason when it was missed. */
function TimeBox({ time, flag, soft }: { time: string; flag?: string; soft?: boolean }) {
  return (
    <View style={flag ? st.red : undefined}>
      <Text style={[st.time, soft && { color: C.ink2 }, !!flag && { color: '#fff' }]}>{time}</Text>
      {!!flag && <Text style={st.redText}>{flag}</Text>}
    </View>
  );
}

const st = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 },
  kind: { flexGrow: 1, flexBasis: '45%', borderRadius: 16, paddingVertical: 14, alignItems: 'center', minHeight: 84, justifyContent: 'center', borderWidth: 3, borderColor: 'transparent' },
  kindOn: { borderColor: C.gold },
  kindText: { color: '#fff', fontWeight: '800', fontSize: 16, marginTop: 2 },
  kindNow: { color: '#fff', fontSize: 11, fontWeight: '700' },
  stay: { flexDirection: 'row', gap: 10, paddingTop: 10, marginTop: 10, borderTopWidth: 1, borderTopColor: C.line },
  red: { backgroundColor: C.red, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 3 },
  redText: { color: '#fff', fontSize: 10, fontWeight: '700', lineHeight: 13 },
  noteBack: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 24 },
  noteBox: { backgroundColor: C.bg, borderRadius: 16, padding: 18 },
  big: { fontSize: 22, fontWeight: '800', color: C.ink, marginTop: 8 },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 10, borderTopWidth: 1, borderTopColor: C.line },
  time: { fontSize: 12, fontWeight: '700', color: C.ink, lineHeight: 18 },
  dot: { width: 10, height: 10, borderRadius: 5, marginTop: 4 },
  place: { fontSize: 15, fontWeight: '700', color: C.ink },
  thumb: { width: 84, height: 112, borderRadius: 10, backgroundColor: C.line },
  thumbCap: { fontSize: 11, color: C.ink2, marginTop: 3 },
  box: { borderWidth: 1, borderColor: C.line, borderRadius: 14, padding: 8, backgroundColor: C.bg },
  boxTitle: { fontSize: 13, fontWeight: '700', color: C.ink, marginBottom: 6, maxWidth: 150 },
  boxPic: { width: 72, height: 96, borderRadius: 8, backgroundColor: C.line },
  boxNone: { alignItems: 'center', justifyContent: 'center', backgroundColor: 'transparent', borderWidth: 1, borderStyle: 'dashed', borderColor: C.ink2 },
  boxCap: { fontSize: 10.5, color: C.ink2, marginTop: 3, textAlign: 'center', width: 72 },
  viewer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', alignItems: 'center', justifyContent: 'center', padding: 12 },
  viewerText: { color: '#fff', fontWeight: '700', fontSize: 14, marginTop: 8, textAlign: 'center' },
  mHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, paddingTop: 48 },
  mTitle: { fontSize: 20, fontWeight: '800', color: C.ink },
  search: { marginHorizontal: 16, marginBottom: 10, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 14, fontSize: 16, backgroundColor: '#fff', color: C.ink },
  opt: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#fff', borderRadius: 12, padding: 14, marginBottom: 8, borderWidth: 1, borderColor: C.line },
  optName: { fontSize: 15, fontWeight: '700', color: C.ink },
});
