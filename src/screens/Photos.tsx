import { useCallback, useEffect, useState } from 'react';
import { Alert, Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { BASE, get, PhotoFlags } from '../api';
import { pickMedia, prepareMedia, uploadReady } from '../media';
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
      const a = await pickMedia(!!video, camera ? 'camera' : 'gallery');
      if (!a) return;
      const ready = await prepareMedia(a, !!video, camera, kind);
      if (!ready) return;
      setBusy(kind);
      const r = await uploadReady<{ flags: PhotoFlags }>('/api/m/photos', ready, { kind });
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
