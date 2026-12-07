import * as ImagePicker from 'expo-image-picker';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { BASE, get, PhotoFlags, upload } from '../api';
import { getFix } from '../gps';
import { C, Card, ErrorBox, fmtTime, H, Loading, Muted, Pill } from '../ui';

type FileRow = { id: number; kind: string; time: string; name: string; is_video: boolean };
const KINDS: { kind: keyof Omit<PhotoFlags, 'id'>; label: string; hint: string; video?: boolean }[] = [
  { kind: 'site_enter', label: 'Site Enter Photo', hint: 'Photo when you reach the site' },
  { kind: 'photo', label: 'Work Photo', hint: 'Photo of the work done' },
  { kind: 'video', label: 'Work Video', hint: 'Short video, up to 30 seconds', video: true },
  { kind: 'subah', label: 'Subah Ki Baat', hint: 'Morning talk with the team' },
  { kind: 'hisab', label: 'Hisab Site Wise', hint: 'Photo of the site account / bill' },
  { kind: 'site_exit', label: 'Site Exit Photo', hint: 'Photo when you leave the site' },
];

export default function Photos({ viewUser }: { viewUser?: string }) {
  const [flags, setFlags] = useState<PhotoFlags | null>(null);
  const [files, setFiles] = useState<FileRow[]>([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const readOnly = !!viewUser;

  const load = useCallback(async () => {
    setErr('');
    try {
      const r = await get<{ flags: PhotoFlags; files: FileRow[] }>('/api/m/photos' + (viewUser ? `?user=${encodeURIComponent(viewUser)}` : ''));
      setFlags(r.flags);
      setFiles(r.files);
    } catch (e: any) {
      setErr(e.message);
    }
  }, [viewUser]);

  useEffect(() => {
    load();
  }, [load]);

  const pick = (kind: string, video?: boolean) => {
    Alert.alert(video ? 'Add video' : 'Add photo', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Gallery', onPress: () => send(kind, video, false) },
      { text: video ? 'Record now' : 'Take photo', onPress: () => send(kind, video, true) },
    ]);
  };

  const send = async (kind: string, video: boolean | undefined, camera: boolean) => {
    setErr('');
    try {
      const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) throw new Error(camera ? 'Camera permission is needed. Allow it in phone Settings → Apps → Elatio.' : 'Allow Elatio to open your photos in phone Settings.');
      const opts: ImagePicker.ImagePickerOptions = {
        mediaTypes: video ? ['videos'] : ['images'],
        quality: 0.6,
        videoMaxDuration: 30,
        allowsEditing: false,
      };
      const res = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
      if (res.canceled || !res.assets?.length) return;
      const a = res.assets[0];
      if (a.fileSize && a.fileSize > 90 * 1024 * 1024) throw new Error('This video is too big (over 90 MB). Record a shorter one.');
      setBusy(kind);
      let fix: { lat: number; lng: number; accuracy: number | null } | null = null;
      try {
        fix = await getFix();
      } catch {}
      const ext = (a.fileName?.split('.').pop() || a.uri.split('.').pop() || (video ? 'mp4' : 'jpg')).toLowerCase().split('?')[0];
      const type = a.mimeType || (video ? 'video/mp4' : 'image/jpeg');
      const r = await upload<{ flags: PhotoFlags }>(
        '/api/m/photos',
        { uri: a.uri, name: `${kind}.${ext}`, type },
        { kind, lat: fix ? String(fix.lat) : '', lng: fix ? String(fix.lng) : '', accuracy: fix?.accuracy != null ? String(fix.accuracy) : '' },
      );
      setFlags(r.flags);
      load();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy('');
    }
  };

  if (!flags) return err ? <View style={{ padding: 16 }}><ErrorBox text={err} onRetry={load} /></View> : <Loading />;
  const done = KINDS.filter((k) => flags[k.kind]).length;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} colors={[C.gold]} />}>
      <ErrorBox text={err} />
      <Card>
        <H>{done} of 6 sent today</H>
        <Muted>{readOnly ? `Uploads by ${viewUser} today.` : 'Tap an item to take a photo or pick one from the gallery. You can add more than one.'}</Muted>
      </Card>
      {KINDS.map((k) => {
        const mine = files.filter((f) => f.kind === k.kind);
        return (
          <Card key={k.kind} style={{ paddingVertical: 14 }}>
            <Pressable disabled={readOnly || !!busy} onPress={() => pick(k.kind, k.video)} style={st.row}>
              <Text style={[st.tick, flags[k.kind] && st.tickOn]}>{flags[k.kind] ? '✓' : ''}</Text>
              <View style={{ flex: 1 }}>
                <Text style={st.label}>{k.label}</Text>
                <Muted>{k.hint}</Muted>
              </View>
              {!readOnly && (busy === k.kind ? <Pill text="UPLOADING…" tone="blue" /> : <Text style={st.add}>{k.video ? '🎥' : '📷'} Add</Text>)}
            </Pressable>
            {!!mine.length && (
              <ScrollView horizontal style={{ marginTop: 10 }} showsHorizontalScrollIndicator={false}>
                {mine.map((f) => (
                  <View key={f.id} style={st.thumbWrap}>
                    {f.is_video ? (
                      <View style={[st.thumb, st.vid]}>
                        <Text style={{ fontSize: 24 }}>▶</Text>
                      </View>
                    ) : (
                      <Image source={{ uri: `${BASE}/api/m/file/${f.id}` }} style={st.thumb} />
                    )}
                    <Text style={st.thumbTime}>{fmtTime(f.time)}</Text>
                  </View>
                ))}
              </ScrollView>
            )}
          </Card>
        );
      })}
    </ScrollView>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  tick: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: C.line, textAlign: 'center', lineHeight: 26, fontSize: 16, fontWeight: '900', color: '#fff', overflow: 'hidden' },
  tickOn: { backgroundColor: C.green, borderColor: C.green },
  label: { fontSize: 16, fontWeight: '800', color: C.ink },
  add: { fontSize: 14, fontWeight: '800', color: C.gold },
  thumbWrap: { marginRight: 8, alignItems: 'center' },
  thumb: { width: 76, height: 76, borderRadius: 10, backgroundColor: C.line },
  vid: { alignItems: 'center', justifyContent: 'center' },
  thumbTime: { fontSize: 11, color: C.ink2, marginTop: 3 },
});
