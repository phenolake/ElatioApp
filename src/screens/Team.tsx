import { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Attendance, get } from '../api';
import { C, Card, ErrorBox, fmtTime, Loading, Muted, Pill } from '../ui';

type M = { username: string; name: string; attendance: Attendance; photos_done: number; visits: number; km: number; at_site: string };

export default function Team({ open }: { open: (screen: 'attendance' | 'photos' | 'tracker', user: string) => void }) {
  const [members, setMembers] = useState<M[] | null>(null);
  const [err, setErr] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setErr('');
    try {
      const r = await get<{ members: M[] }>('/api/m/team');
      setMembers(r.members);
    } catch (e: any) {
      setErr(e.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (!members) return err ? <View style={{ padding: 16 }}><ErrorBox text={err} onRetry={load} /></View> : <Loading />;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} colors={[C.gold]} />}>
      <ErrorBox text={err} />
      <Muted style={{ marginBottom: 10 }}>{members.filter((m) => m.attendance?.time_in).length} of {members.length} checked in today. Tap a box to see details.</Muted>
      {members.map((m) => {
        const a = m.attendance;
        return (
          <Card key={m.username}>
            <View style={st.top}>
              <Text style={st.name}>{m.username}</Text>
              {a?.time_in ? <Pill text={a.status === 'Late' ? `LATE ${a.late_by}` : 'PRESENT'} tone={a.status === 'Late' ? 'red' : 'green'} /> : <Pill text="NOT IN" tone="amber" />}
            </View>
            <Muted>{m.at_site ? `📍 At ${m.at_site}` : 'Not at a site'}</Muted>
            <View style={st.row}>
              <Box label="Attendance" value={a?.time_in ? `${fmtTime(a.time_in)}${a.time_out ? ' – ' + fmtTime(a.time_out) : ''}` : '--'} onPress={() => open('attendance', m.username)} />
              <Box label="Photos" value={`${m.photos_done}/6`} onPress={() => open('photos', m.username)} />
              <Box label="Sites · km" value={`${m.visits} · ${m.km}`} onPress={() => open('tracker', m.username)} />
            </View>
          </Card>
        );
      })}
    </ScrollView>
  );
}

function Box({ label, value, onPress }: { label: string; value: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [st.box, pressed && { opacity: 0.7 }]}>
      <Text style={st.boxLabel}>{label}</Text>
      <Text style={st.boxVal}>{value}</Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  name: { fontSize: 17, fontWeight: '800', color: C.ink },
  row: { flexDirection: 'row', gap: 8, marginTop: 10 },
  box: { flex: 1, backgroundColor: C.bg, borderRadius: 10, padding: 10 },
  boxLabel: { fontSize: 11, fontWeight: '700', color: C.ink2 },
  boxVal: { fontSize: 14, fontWeight: '800', color: C.ink, marginTop: 3 },
});
