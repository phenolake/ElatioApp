import { useCallback, useEffect, useState } from 'react';
import { Alert, Image, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Attendance as Att, BASE, get, post } from '../api';
import { getFix } from '../gps';
import { pickMedia, uploadReady } from '../media';
import { sharePhotoToWhatsApp } from '../share';
import { stampCameraPhoto } from '../stamp';
import { Btn, C, Card, ErrorBox, fmtDate, fmtTime, H, Loading, Muted, Pill } from '../ui';

type Row = { date: string; time_in: string; time_out: string; status: string; late_by: string; overtime: string };

export default function Attendance({ viewUser }: { viewUser?: string }) {
  const [today, setToday] = useState<Att>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [shift, setShift] = useState<{ in: string; out: string; weekly_off: string } | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [selfies, setSelfies] = useState<{ id: number; kind: string; time: string }[]>([]);
  // the stamped selfie just taken, so it can be sent to the WhatsApp group again if the share sheet was closed
  const [lastShot, setLastShot] = useState<{ uri: string; action: 'in' | 'out' } | null>(null);
  const readOnly = !!viewUser;

  const load = useCallback(async () => {
    setErr('');
    try {
      const q = viewUser ? `?user=${encodeURIComponent(viewUser)}` : '';
      const [r, me] = await Promise.all([get<{ today: Att; rows: Row[]; selfies?: { id: number; kind: string; time: string }[] }>('/api/m/attendance' + q), viewUser ? null : get('/api/m/me')]);
      setToday(r.today);
      setRows(r.rows);
      setSelfies(r.selfies || []);
      if (me) setShift(me.shift);
    } catch (e: any) {
      setErr(e.message);
    }
  }, [viewUser]);

  useEffect(() => {
    load();
  }, [load]);

  const mark = async (action: 'in' | 'out') => {
    const doIt = async () => {
      setErr('');
      setBusy(action);
      try {
        const fix = await getFix();
        // Selfie with the GPS stamp (front camera). Cancelling the camera cancels the check in / out.
        const a = await pickMedia(false, 'camera', true);
        if (!a) return;
        const stamped = await stampCameraPhoto({ uri: a.uri, width: a.width, height: a.height }, fix);
        if (!stamped) return;
        const r = await post<{ attendance: Att }>('/api/m/attendance', { action, lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy });
        setToday(r.attendance);
        try {
          await uploadReady('/api/m/attendance/selfie', { uri: stamped.uri, name: `check${action}.jpg`, type: 'image/jpeg', fix }, { action });
        } catch (e: any) {
          Alert.alert('Selfie not uploaded', `Your ${action === 'in' ? 'check in' : 'check out'} is saved, but the selfie could not be sent: ${e.message}`);
        }
        load();
        // open WhatsApp sharing with the stamped selfie for the attendance group
        setLastShot({ uri: stamped.uri, action });
        await sharePhotoToWhatsApp(stamped.uri, action);
      } catch (e: any) {
        setErr(e.message);
      } finally {
        setBusy('');
      }
    };
    if (action === 'out') {
      Alert.alert('Check out now?', 'This ends your working day. You cannot check out twice.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Check out', onPress: doIt },
      ]);
    } else doIt();
  };

  if (!rows) return err ? <View style={{ padding: 16 }}><ErrorBox text={err} onRetry={load} /></View> : <Loading />;

  const presentDays = rows.filter((r) => r.time_in).length;
  const lateDays = rows.filter((r) => r.status === 'Late').length;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} colors={[C.gold]} />}>
      <ErrorBox text={err} />
      <Card>
        <H>Today</H>
        {shift && <Muted>Office time {fmtTime(shift.in)} – {fmtTime(shift.out)} · Weekly off {shift.weekly_off || '-'}</Muted>}
        <View style={st.row2}>
          <View style={st.box}>
            <Text style={st.boxLabel}>CHECK IN</Text>
            <Text style={st.boxVal}>{today?.time_in ? fmtTime(today.time_in) : '--'}</Text>
          </View>
          <View style={st.box}>
            <Text style={st.boxLabel}>CHECK OUT</Text>
            <Text style={st.boxVal}>{today?.time_out ? fmtTime(today.time_out) : '--'}</Text>
          </View>
        </View>
        {!!selfies.length && (
          <View style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
            {selfies.slice(-2).map((p) => (
              <View key={p.id} style={{ alignItems: 'center' }}>
                <Image source={{ uri: `${BASE}/api/m/file/${p.id}` }} style={st.selfie} />
                <Text style={st.selfieCap}>{p.kind === 'in' ? 'Check in' : 'Check out'} · {fmtTime(p.time)}</Text>
              </View>
            ))}
          </View>
        )}
        {!readOnly && lastShot && (
          <Btn
            label={`Send ${lastShot.action === 'in' ? 'check in' : 'check out'} photo to WhatsApp group`}
            kind="ghost"
            onPress={() => sharePhotoToWhatsApp(lastShot.uri, lastShot.action)}
            style={{ marginBottom: 10 }}
          />
        )}
        {today?.status === 'Late' && <Pill text={`LATE BY ${today.late_by}`} tone="red" />}
        {!!today?.overtime && <Muted style={{ marginTop: 6 }}>Overtime: {today.overtime}</Muted>}
        {!readOnly && (
          <View style={{ marginTop: 14 }}>
            {!today?.time_in ? (
              <Btn label="Check In" kind="green" big busy={busy === 'in'} onPress={() => mark('in')} />
            ) : !today.time_out ? (
              <Btn label="Check Out" kind="primary" big busy={busy === 'out'} onPress={() => mark('out')} />
            ) : (
              <Muted style={{ textAlign: 'center' }}>Attendance done for today ✓</Muted>
            )}
            <Muted style={{ marginTop: 8, textAlign: 'center', fontSize: 12 }}>A selfie with your GPS location is taken at every check in and check out. Then choose WhatsApp → attendance group → Send.</Muted>
          </View>
        )}
      </Card>

      <Card>
        <H>This month</H>
        <Muted>{presentDays} days present · {lateDays} late</Muted>
        {rows.map((r) => (
          <View key={r.date} style={st.line}>
            <Text style={st.lineDate}>{fmtDate(r.date)}</Text>
            <Text style={st.lineTimes}>{r.time_in ? `${fmtTime(r.time_in)} – ${r.time_out ? fmtTime(r.time_out) : '…'}` : '-'}</Text>
            <Pill text={(r.status || (r.time_in ? 'Present' : '-')).toUpperCase()} tone={r.status === 'Late' ? 'red' : r.status === 'Absent' ? 'amber' : r.time_in ? 'green' : 'grey'} />
          </View>
        ))}
        {!rows.length && <Muted style={{ marginTop: 8 }}>No attendance this month yet.</Muted>}
      </Card>
    </ScrollView>
  );
}

const st = StyleSheet.create({
  selfie: { width: 96, height: 128, borderRadius: 10, backgroundColor: C.line },
  selfieCap: { fontSize: 11, color: C.ink2, marginTop: 3 },
  row2: { flexDirection: 'row', gap: 10, marginVertical: 12 },
  box: { flex: 1, backgroundColor: C.bg, borderRadius: 12, padding: 12 },
  boxLabel: { fontSize: 11, fontWeight: '800', color: C.ink2, letterSpacing: 0.5 },
  boxVal: { fontSize: 22, fontWeight: '800', color: C.ink, marginTop: 4 },
  line: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderTopWidth: 1, borderTopColor: C.line, marginTop: 4, gap: 8 },
  lineDate: { width: 92, fontSize: 13, fontWeight: '700', color: C.ink },
  lineTimes: { flex: 1, fontSize: 13, color: C.ink2 },
});
