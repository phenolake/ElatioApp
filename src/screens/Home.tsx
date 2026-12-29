import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { expo } from '../../app.json';
import { ButtonKey, get, Me, post, Task } from '../api';
import { C, ErrorBox, fmtDate, fmtTime, Loading, Pill } from '../ui';

export type Route = 'attendance' | 'photos' | 'tracker' | 'tasks' | 'team' | 'team_tasks' | 'web' | 'payment';

export default function Home({ go, onLogout }: { go: (r: Route) => void; onLogout: () => void }) {
  const [me, setMe] = useState<Me | null>(null);
  const [tasks, setTasks] = useState<{ pending: number; overdue: number; today: number } | null>(null);
  const [err, setErr] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setErr('');
    try {
      const m = await get<Me>('/api/m/me');
      setMe(m);
      if (!visibleButtons(m).includes('tasks')) return; // no Task Manager button: no need to load tasks
      get<{ tasks: Task[]; today: string }>('/api/m/tasks')
        .then((r) => {
          const mine = r.tasks; // the server sends only this person's own tasks
          const open = mine.filter((t) => t.status.toLowerCase() !== 'done');
          setTasks({
            pending: open.length,
            overdue: open.filter((t) => t.deadline && t.deadline < r.today).length,
            today: open.filter((t) => t.deadline && t.deadline <= r.today).length,
          });
        })
        .catch(() => {});
    } catch (e: any) {
      setErr(e.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const logout = () =>
    Alert.alert('Log out?', 'You will need your password to log in again.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Log out',
        style: 'destructive',
        onPress: async () => {
          try {
            await post('/api/m/logout', {});
          } catch {}
          onLogout();
        },
      },
    ]);

  if (!me) return err ? <View style={{ padding: 16 }}><ErrorBox text={err} onRetry={load} /></View> : <Loading />;

  const a = me.attendance;
  const photoKeys = ['photo', 'video', 'subah', 'hisab', 'site_enter', 'site_exit'] as const;
  const photosDone = photoKeys.filter((k) => me.photos[k]).length;
  const first = (me.user.fullname || me.user.username).split(' ').filter((w) => !['MD', 'MOHD'].includes(w.toUpperCase()))[0] || me.user.username;
  const name = first.charAt(0).toUpperCase() + first.slice(1).toLowerCase();
  const buttons = visibleButtons(me);
  const show = (k: ButtonKey) => buttons.includes(k);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[C.gold]} />}>
      <View style={st.top}>
        <View style={{ flex: 1 }}>
          <Text style={st.hello}>Hello, {name}</Text>
          <Text style={st.date}>{fmtDate(me.today)} · {me.user.role}</Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Pressable onPress={logout} hitSlop={10}>
            <Text style={st.logout}>Log out</Text>
          </Pressable>
          <Text style={st.version}>v{expo.version}</Text>
        </View>
      </View>
      <ErrorBox text={err} onRetry={load} />
      {!buttons.length && <Text style={st.status}>No buttons are switched on for you yet. Ask the admin to turn them on in BuyerJourney.</Text>}

      {show('attendance') && (
        <Tile
          title="Daily Attendance"
          icon="🕘"
          onPress={() => go('attendance')}
          status={a?.time_in ? (a.time_out ? `In ${fmtTime(a.time_in)} · Out ${fmtTime(a.time_out)}` : `Checked in at ${fmtTime(a.time_in)}`) : 'Not checked in yet'}
          pill={a?.time_in ? (a.status === 'Late' ? { t: `LATE ${a.late_by}`, tone: 'red' } : { t: a.time_out ? 'DONE' : 'PRESENT', tone: 'green' }) : { t: 'PENDING', tone: 'amber' }}
        />
      )}
      {show('photos') && (
        <Tile
          title="Daily Photo"
          icon="📷"
          onPress={() => go('photos')}
          status={`${photosDone} of 6 sent today`}
          pill={photosDone === 6 ? { t: 'ALL SENT', tone: 'green' } : { t: `${6 - photosDone} LEFT`, tone: photosDone ? 'amber' : 'grey' }}
        />
      )}
      {show('tracker') && (
        <Tile
          title="Day Tracker"
          icon="📍"
          onPress={() => go('tracker')}
          status={me.open_entry ? `${me.open_entry.type}${me.open_entry.place ? ` · ${me.open_entry.place}` : ''} since ${fmtTime(me.open_entry.entry)}` : me.open_site ? `At ${me.open_site.place} since ${fmtTime(me.open_site.entry)}` : me.tracker_count ? 'Not at a site right now' : 'No site visits yet today'}
          pill={me.open_site ? { t: 'AT SITE', tone: 'blue' } : { t: 'TRAVEL / OFFICE', tone: 'grey' }}
        />
      )}
      {show('tasks') && (
        <Tile
          title="Task Manager"
          icon="✅"
          onPress={() => go('tasks')}
          status={tasks ? `${tasks.pending} pending · ${tasks.today} due today` : 'Loading…'}
          pill={tasks && tasks.overdue ? { t: `${tasks.overdue} OVERDUE`, tone: 'red' } : { t: 'ON TRACK', tone: 'green' }}
        />
      )}
      {show('payment') && <Tile title="Supervisor Payment" icon="💰" onPress={() => go('payment')} status="Update your daily expenses" />}

      {(show('team') || show('team_tasks') || show('web')) && (
        <>
          <Text style={st.section}>FOR HEAD</Text>
          {show('team') && <Tile title="Team Today" icon="👥" onPress={() => go('team')} status="Attendance, photos and sites of every member" />}
          {show('team_tasks') && <Tile title="Team Tasks" icon="📋" onPress={() => go('team_tasks')} status="Tasks of every member" />}
          {show('web') && <Tile title="Full BuyerJourney" icon="🖥" onPress={() => go('web')} status="Open the complete website" />}
        </>
      )}
    </ScrollView>
  );
}

/** Buttons admin allows for this person (BuyerJourney → Users → Elatio App Buttons).
 *  An older server sends no list: then members get Daily Attendance only and heads get everything. */
function visibleButtons(m: Me): ButtonKey[] {
  if (Array.isArray(m.buttons)) return m.buttons;
  if (!m.user.is_head) return ['attendance'];
  const all: ButtonKey[] = ['attendance', 'photos', 'tracker', 'tasks', 'team', 'team_tasks', 'web'];
  return /operation|execution/i.test(m.user.team || '') ? [...all, 'payment'] : all;
}

function Tile({ title, icon, status, pill, onPress }: { title: string; icon: string; status: string; pill?: { t: string; tone: any }; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [st.tile, pressed && { opacity: 0.85 }]}>
      <Text style={st.icon}>{icon}</Text>
      <View style={{ flex: 1 }}>
        <Text style={st.title}>{title}</Text>
        <Text style={st.status}>{status}</Text>
      </View>
      {pill && <Pill text={pill.t} tone={pill.tone} />}
      <Text style={st.chev}>›</Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
  version: { fontSize: 12, color: C.ink2, marginTop: 4 },
  hello: { fontSize: 24, fontWeight: '800', color: C.ink },
  date: { fontSize: 13, color: C.ink2, marginTop: 2 },
  logout: { color: C.red, fontWeight: '700', fontSize: 14 },
  tile: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.card, borderRadius: 18, padding: 16, borderWidth: 1, borderColor: C.line, marginBottom: 12 },
  icon: { fontSize: 28 },
  title: { fontSize: 17, fontWeight: '800', color: C.ink },
  status: { fontSize: 13, color: C.ink2, marginTop: 3 },
  chev: { fontSize: 26, color: C.ink2, marginLeft: 2 },
  section: { fontSize: 12, fontWeight: '800', color: C.ink2, letterSpacing: 1, marginTop: 12, marginBottom: 8 },
});
