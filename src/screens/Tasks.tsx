import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, FlatList, Image, KeyboardAvoidingView, Linking, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { BASE, get, post, Task, User } from '../api';
import { dmy, pickDate } from '../dates';
import { chooseSource, collectPhotos, pickMedia, prepareMedia, Ready, uploadReady } from '../media';
import NewTask, { TaskForm } from './NewTask';
import { Btn, C, ErrorBox, fmtDate, fmtTime, H, Loading, Muted, Pill } from '../ui';

// done_date may be "YYYY-MM-DD" or "YYYY-MM-DD HH:MM[:SS]" (also with a "T").
function doneTime(d: string) {
  const m = /[ T](\d{1,2}:\d{2})/.exec(d || '');
  return m ? m[1] : '';
}

const hasKind = (t: Task, kind: 'photo' | 'video') => (t.files || []).some((f) => f.kind === kind);
const missingProof = (t: Task) => [t.photo_required && !hasKind(t, 'photo') ? 'photo' : '', t.video_required && !hasKind(t, 'video') ? 'video' : ''].filter(Boolean);

const isDone = (t: Task) => t.status.toLowerCase().startsWith('done');

// Due today = everything still pending whose deadline is today or already past.
const isDue = (t: Task, today: string) => !isDone(t) && !!t.deadline && t.deadline <= today;

// Late = finished after the deadline day, or on the deadline day after the deadline time (when both times are known).
function isLate(t: Task) {
  if (/late/i.test(t.status)) return true;
  const day = (t.done_date || '').slice(0, 10);
  if (!day || !t.deadline) return false;
  if (day > t.deadline) return true;
  if (day < t.deadline) return false;
  const dt = doneTime(t.done_date);
  if (!dt || !/^\d{1,2}:\d{2}/.test(t.time || '')) return false;
  const mins = (x: string) => { const [h, mm] = x.split(':').map(Number); return h * 60 + mm; };
  return mins(dt) > mins(t.time);
}

type Review = { id: string; name: string; by: string; reason: string; deadline: string };
const isFail = (t: Task) => (t.result || '').toLowerCase() === 'fail';

type Tab = 'Pending' | 'Today' | 'Done' | 'Ext';

/** Task Manager: the person's own tasks. Team Tasks (team, heads only): every member's tasks with the member filter. */
export default function Tasks({ team = false }: { team?: boolean }) {
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [today, setToday] = useState('');
  const [tab, setTab] = useState<Tab>('Pending');
  const [member, setMember] = useState('');
  const [search, setSearch] = useState('');
  const [err, setErr] = useState('');
  const [busyId, setBusyId] = useState('');
  const [progress, setProgress] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [extTask, setExtTask] = useState<Task | null>(null);
  const [reason, setReason] = useState('');
  const [reviewTask, setReviewTask] = useState<Review | null>(null);
  const [newDeadline, setNewDeadline] = useState('');
  const [open, setOpen] = useState('');
  const [form, setForm] = useState<TaskForm | null>(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setErr('');
    try {
      const r = await get<{ tasks: Task[]; user: User; today: string }>('/api/m/tasks' + (team ? '?scope=team' : ''));
      setTasks(r.tasks);
      setUser(r.user);
      setToday(r.today);
    } catch (e: any) {
      setErr(e.message);
    }
  }, [team]);

  useEffect(() => {
    load();
  }, [load]);

  // Who may create tasks is decided by the server. If it says no (or is an older version), the button stays hidden.
  useEffect(() => {
    get<TaskForm>('/api/m/tasks/form')
      .then((f) => setForm(f.can_create && f.options ? f : null))
      .catch(() => setForm(null));
  }, []);

  const headView = team && !!user?.is_head;
  const members = useMemo(() => Array.from(new Set((tasks || []).map((t) => t.assigned_to).filter(Boolean))).sort(), [tasks]);

  const list = useMemo(() => {
    if (!tasks) return [];
    const q = search.trim().toLowerCase();
    return tasks
      .filter((t) => {
        const done = isDone(t);
        if (member && t.assigned_to !== member) return false;
        if (tab === 'Pending' && done) return false;
        if (tab === 'Today' && !isDue(t, today)) return false;
        if (tab === 'Done' && !done) return false;
        if (tab === 'Ext' && t.ext_status.toLowerCase() !== 'requested') return false;
        if (q && !`${t.name} ${t.client} ${t.id} ${t.assigned_to}`.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => (tab === 'Done' ? (b.done_date || '').localeCompare(a.done_date || '') : (a.deadline || '9').localeCompare(b.deadline || '9')));
  }, [tasks, tab, member, search, today]);

  const counts = useMemo(() => {
    const base = (tasks || []).filter((t) => !member || t.assigned_to === member);
    const open = base.filter((t) => !isDone(t));
    return { Pending: open.length, Today: open.filter((t) => isDue(t, today)).length, Done: base.length - open.length, Ext: base.filter((t) => t.ext_status.toLowerCase() === 'requested').length };
  }, [tasks, member, today]);

  // Photos: several at once. Video: one at a time.
  const attach = async (t: Task, kind: 'photo' | 'video') => {
    const video = kind === 'video';
    const source = await chooseSource(video);
    if (!source) return;
    setErr('');
    try {
      let ready: Ready[];
      if (video) {
        const a = await pickMedia(true, source);
        const r = a && (await prepareMedia(a, true, source === 'camera', `${t.id}_${kind}`));
        ready = r ? [r] : [];
      } else {
        ready = await collectPhotos(source, `${t.id}_${kind}`);
      }
      if (ready.length) await send(t, kind, ready);
    } catch (e: any) {
      Alert.alert('Could not upload', e.message);
    }
  };

  const send = async (t: Task, kind: 'photo' | 'video', ready: Ready[]) => {
    let sent = 0;
    let fail = '';
    setBusyId(`${t.id}:${kind}`);
    try {
      for (; sent < ready.length; sent++) {
        setProgress(ready.length > 1 ? `Uploading ${sent + 1} of ${ready.length}…` : '');
        // The server names files by the second: without a gap, a photo would overwrite the one before it.
        if (sent) await new Promise((r) => setTimeout(r, 1100));
        await uploadReady('/api/m/tasks/attach', ready[sent], { id: t.id, kind });
      }
    } catch (e: any) {
      fail = e.message;
    }
    await load();
    setProgress('');
    setBusyId('');
    if (!fail) return;
    const left = ready.slice(sent);
    Alert.alert('Could not upload', ready.length > 1 ? `${sent} of ${ready.length} photos uploaded.\n${fail}` : fail, [
      { text: 'Cancel', style: 'cancel' },
      { text: left.length > 1 ? `Retry ${left.length} left` : 'Retry', onPress: () => send(t, kind, left) },
    ]);
  };

  const openReview = (r: Review) => {
    setNewDeadline('');
    setReviewTask(r);
  };

  const markDone = (t: Task) => {
    const r = t.request;
    if (r) {
      Alert.alert('Clear the request first', `Answer the extension request on ${r.id} first. This task then closes by itself.`, [
        { text: 'Later', style: 'cancel' },
        { text: 'Answer now', onPress: () => openReview(r) },
      ]);
      return;
    }
    const missing = missingProof(t);
    if (missing.length) {
      Alert.alert('Proof needed', `Attach a ${missing.join(' and a ')} for this task first. Then mark it done.`);
      return;
    }
    Alert.alert('Mark as done?', t.name, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Done',
        onPress: async () => {
          setBusyId(t.id);
          setErr('');
          try {
            await post('/api/m/tasks/done', { id: t.id });
            await load();
          } catch (e: any) {
            setErr(e.message);
          } finally {
            setBusyId('');
          }
        },
      },
    ]);
  };

  const sendExt = async () => {
    if (!extTask) return;
    setBusyId(extTask.id);
    setErr('');
    try {
      const r = await post<{ message?: string }>('/api/m/tasks/extension', { id: extTask.id, reason });
      if (r.message) Alert.alert('Request sent', r.message);
      setExtTask(null);
      setReason('');
      await load();
    } catch (e: any) {
      Alert.alert('Could not send', e.message);
    } finally {
      setBusyId('');
    }
  };

  const review = async (action: 'Extend' | 'Return Back' | 'Done Late') => {
    if (!reviewTask) return;
    if (action === 'Extend' && !/^\d{4}-\d{2}-\d{2}$/.test(newDeadline)) {
      Alert.alert('New deadline', 'Choose the new deadline date.');
      return;
    }
    setBusyId(reviewTask.id);
    try {
      await post('/api/heads-tasks/review-extension', { id: reviewTask.id, action, new_deadline: action === 'Extend' ? newDeadline : undefined });
      setReviewTask(null);
      setNewDeadline('');
      await load();
    } catch (e: any) {
      Alert.alert('Could not save', e.message);
    } finally {
      setBusyId('');
    }
  };

  if (!tasks) return err ? <View style={{ padding: 16 }}><ErrorBox text={err} onRetry={load} /></View> : <Loading />;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={st.head}>
        <View style={st.searchRow}>
          <TextInput value={search} onChangeText={setSearch} placeholder="Search task, client or ID" placeholderTextColor="#9A948A" style={[st.search, { flex: 1, marginBottom: 0 }]} />
          {form && (
            <Pressable onPress={() => setCreating(true)} hitSlop={6} accessibilityRole="button" accessibilityLabel="New task" style={({ pressed }) => [st.addBtn, pressed && { opacity: 0.7 }]}>
              <View style={st.plusH} />
              <View style={st.plusV} />
            </Pressable>
          )}
        </View>
        <View style={st.tabs}>
          {(['Pending', 'Today', 'Done', 'Ext'] as Tab[]).map((k) => (
            <Pressable key={k} onPress={() => setTab(k)} style={[st.tab, tab === k && st.tabOn]}>
              <Text style={[st.tabText, tab === k && st.tabTextOn]}>
                {k === 'Ext' ? 'More time' : k === 'Today' ? 'Due today' : k} {counts[k]}
              </Text>
            </Pressable>
          ))}
        </View>
        {headView && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
            {['', ...members].map((m) => (
              <Pressable key={m || 'all'} onPress={() => setMember(m)} style={[st.chip, member === m && st.chipOn]}>
                <Text style={[st.chipText, member === m && { color: '#fff' }]}>{m || 'Everyone'}</Text>
              </Pressable>
            ))}
          </ScrollView>
        )}
      </View>
      <ErrorBox text={err} />
      <FlatList
        data={list}
        keyExtractor={(t) => t.id}
        contentContainerStyle={{ padding: 16, paddingTop: 8, paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} colors={[C.gold]} />}
        ListEmptyComponent={<Muted style={{ textAlign: 'center', marginTop: 40 }}>No tasks here.</Muted>}
        renderItem={({ item: t }) => {
          const done = isDone(t);
          const overdue = !done && !!t.deadline && t.deadline < today;
          const late = done && isLate(t);
          const dTime = doneTime(t.done_date);
          const ext = t.ext_status.toLowerCase();
          const pr = t.priority.toLowerCase();
          return (
            <Pressable onPress={() => setOpen(open === t.id ? '' : t.id)} style={[st.card, overdue && { borderColor: C.red }, late && st.lateCard]}>
              <View style={st.rowTop}>
                <Text style={st.id}>{t.id}</Text>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {pr !== 'regular' && <Pill text={t.priority.toUpperCase()} tone={pr.includes('critical') ? 'red' : pr.includes('high') ? 'amber' : 'grey'} />}
                  <Pill text={isFail(t) ? 'FAILED' : late ? 'DONE LATE' : done ? 'DONE' : overdue ? 'OVERDUE' : t.deadline === today ? 'TODAY' : t.status.toUpperCase()} tone={isFail(t) || late ? 'red' : done ? 'green' : overdue ? 'red' : t.deadline === today ? 'amber' : 'grey'} />
                </View>
              </View>
              <Text style={st.name}>{t.name}</Text>
              {!!t.client && <Muted>🏢 {t.client}</Muted>}
              {headView && <Muted>👤 {t.assigned_to}</Muted>}
              {done ? (
                <>
                  <Text style={[st.doneLine, late && st.lateLine]}>
                    Done {t.done_date ? fmtDate(t.done_date) : ''}{dTime ? ' · ' + fmtTime(dTime) : ''}
                  </Text>
                  {late && <Text style={st.lateLine}>Deadline was {fmtDate(t.deadline)}{t.time ? ' · ' + fmtTime(t.time) : ''}</Text>}
                </>
              ) : (
                <Muted>{`Deadline ${fmtDate(t.deadline)}${t.time ? ' · ' + t.time : ''}`}</Muted>
              )}
              {!!t.request && (
                <Text style={st.ext}>
                  ⏳ {t.request.by} asks: {t.request.reason}
                </Text>
              )}
              {!done && isFail(t) && <Text style={st.lateLine}>Not answered within 24 hours</Text>}
              {ext === 'requested' && <Text style={st.ext}>⏳ More time asked by {t.ext_by}: {t.ext_reason}</Text>}
              {ext === 'extended' && <Text style={[st.ext, { color: C.green }]}>Deadline extended</Text>}
              {ext === 'rejected' && <Text style={[st.ext, { color: C.red }]}>Extension returned</Text>}
              {(t.photo_required || t.video_required) && (
                <View style={st.proofRow}>
                  {t.photo_required && <Pill text={hasKind(t, 'photo') ? '📷 PHOTO ✓' : '📷 PHOTO NEEDED'} tone={hasKind(t, 'photo') ? 'green' : done ? 'grey' : 'amber'} />}
                  {t.video_required && <Pill text={hasKind(t, 'video') ? '🎥 VIDEO ✓' : '🎥 VIDEO NEEDED'} tone={hasKind(t, 'video') ? 'green' : done ? 'grey' : 'amber'} />}
                </View>
              )}
              {!!t.files?.length && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
                  {t.files.map((f) => (
                    <View key={f.id} style={st.thumbWrap}>
                      {f.is_video ? (
                        <View style={[st.thumb, st.vid]}>
                          <Text style={{ fontSize: 22 }}>▶</Text>
                        </View>
                      ) : (
                        <Image source={{ uri: `${BASE}/api/m/file/${f.id}` }} style={st.thumb} />
                      )}
                      <Text style={st.thumbTime}>{fmtTime(f.time)}</Text>
                    </View>
                  ))}
                </ScrollView>
              )}
              {open === t.id && (
                <View style={st.more}>
                  {!!t.contact && <Muted>Contact: {t.contact}</Muted>}
                  {!!t.mobile && (
                    <Text style={st.call} onPress={() => Linking.openURL(`tel:${t.mobile}`)}>
                      📞 Call {t.mobile}
                    </Text>
                  )}
                  {!!t.frequency && <Muted>Frequency: {t.frequency}</Muted>}
                  {!!t.category && <Muted>Related to: {t.category}</Muted>}
                  {!!t.remarks && <Muted>Remarks: {t.remarks}</Muted>}
                  <Muted>Task date: {fmtDate(t.task_date)}</Muted>
                </View>
              )}
              {!done && !t.request_for && (
                <View style={st.actions}>
                  <Btn label="📷 Attach photos" kind="ghost" busy={busyId === `${t.id}:photo`} disabled={!!busyId} onPress={() => attach(t, 'photo')} style={{ flex: 1 }} />
                  <Btn label="🎥 Attach video" kind="ghost" busy={busyId === `${t.id}:video`} disabled={!!busyId} onPress={() => attach(t, 'video')} style={{ flex: 1 }} />
                </View>
              )}
              {!!progress && busyId === `${t.id}:photo` && <Muted style={{ textAlign: 'center', marginTop: 6 }}>{progress}</Muted>}
              {!done && (
                <View style={st.actions}>
                  <Btn label="Mark done" kind="green" busy={busyId === t.id} disabled={!!busyId} onPress={() => markDone(t)} style={{ flex: 1 }} />
                  {t.request ? (
                    <Btn label="Answer request" kind="gold" onPress={() => openReview(t.request!)} style={{ flex: 1 }} />
                  ) : headView && ext === 'requested' ? (
                    <Btn label="Review" kind="gold" onPress={() => openReview({ id: t.id, name: t.name, by: t.ext_by, reason: t.ext_reason, deadline: t.deadline })} style={{ flex: 1 }} />
                  ) : ext !== 'requested' && !t.request_for ? (
                    <Btn label="Need more time" kind="ghost" onPress={() => setExtTask(t)} style={{ flex: 1 }} />
                  ) : null}
                </View>
              )}
            </Pressable>
          );
        }}
      />

      {creating && form?.options && (
        <NewTask
          form={{ ...form, options: form.options }}
          onClose={() => setCreating(false)}
          onSaved={async () => {
            setCreating(false);
            setTab('Pending');
            await load();
          }}
        />
      )}

      <Modal visible={!!extTask} transparent animationType="fade" onRequestClose={() => setExtTask(null)}>
        <KeyboardAvoidingView behavior="padding" style={st.overlay}>
          <View style={st.sheet}>
            <H>Ask for more time</H>
            <Muted>{extTask?.name}</Muted>
            <Muted>Current deadline: {fmtDate(extTask?.deadline || '')}</Muted>
            <TextInput value={reason} onChangeText={setReason} placeholder="Why can't it be done on time? (vendor late, site closed…)" placeholderTextColor="#9A948A" style={[st.search, { height: 100, textAlignVertical: 'top', marginTop: 12 }]} multiline />
            <View style={st.actions}>
              <Btn label="Cancel" kind="ghost" onPress={() => setExtTask(null)} style={{ flex: 1 }} />
              <Btn label="Send to Head" kind="gold" busy={busyId === extTask?.id} disabled={reason.trim().length < 5} onPress={sendExt} style={{ flex: 1 }} />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={!!reviewTask} transparent animationType="fade" onRequestClose={() => setReviewTask(null)}>
        <View style={st.overlay}>
          <View style={st.sheet}>
            <H>Review more-time request</H>
            <Muted>{reviewTask?.name}</Muted>
            <Muted>Asked by {reviewTask?.by} · deadline {fmtDate(reviewTask?.deadline || '')}</Muted>
            <Text style={[st.ext, { marginTop: 8 }]}>{reviewTask?.reason}</Text>
            <Pressable onPress={() => pickDate(newDeadline || today, setNewDeadline)} style={[st.search, { marginTop: 12 }]}>
              <Text style={{ fontSize: 15, color: newDeadline ? C.ink : '#9A948A' }}>📅 {newDeadline ? dmy(newDeadline) : 'Choose new deadline'}</Text>
            </Pressable>
            <Btn label="Extend deadline" kind="green" busy={busyId === reviewTask?.id} onPress={() => review('Extend')} />
            <View style={st.actions}>
              <Btn label="Return back" kind="red" onPress={() => review('Return Back')} style={{ flex: 1 }} />
              <Btn label="Done late" kind="primary" onPress={() => review('Done Late')} style={{ flex: 1 }} />
            </View>
            <Btn label="Close" kind="ghost" onPress={() => setReviewTask(null)} style={{ marginTop: 10 }} />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const st = StyleSheet.create({
  head: { padding: 16, paddingBottom: 4 },
  search: { borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 12, fontSize: 15, backgroundColor: '#fff', color: C.ink, marginBottom: 10 },
  tabs: { flexDirection: 'row', backgroundColor: '#E9E4DB', borderRadius: 12, padding: 3 },
  tab: { flex: 1, paddingVertical: 8, borderRadius: 10, alignItems: 'center' },
  tabOn: { backgroundColor: '#fff' },
  tabText: { fontSize: 12, fontWeight: '700', color: C.ink2 },
  tabTextOn: { color: C.ink },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, marginRight: 6 },
  chipOn: { backgroundColor: C.dark, borderColor: C.dark },
  chipText: { fontSize: 13, fontWeight: '700', color: C.ink },
  card: { backgroundColor: '#fff', borderRadius: 16, padding: 14, borderWidth: 1, borderColor: C.line, marginBottom: 10, gap: 3 },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  id: { fontSize: 12, fontWeight: '800', color: C.gold },
  name: { fontSize: 16, fontWeight: '700', color: C.ink, marginBottom: 2 },
  ext: { fontSize: 13, color: C.amber, fontWeight: '600', marginTop: 4 },
  more: { marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: C.line, gap: 3 },
  proofRow: { flexDirection: 'row', gap: 6, marginTop: 6, flexWrap: 'wrap' },
  thumbWrap: { marginRight: 8, alignItems: 'center' },
  thumb: { width: 64, height: 64, borderRadius: 10, backgroundColor: C.line },
  vid: { alignItems: 'center', justifyContent: 'center' },
  thumbTime: { fontSize: 11, color: C.ink2, marginTop: 2 },
  lateCard: { backgroundColor: '#F6D3CC', borderColor: C.red, borderWidth: 1.5 },
  doneLine: { fontSize: 14, color: C.ink2 },
  lateLine: { fontSize: 14, color: C.red, fontWeight: '700' },
  call: { fontSize: 15, fontWeight: '800', color: C.blue, paddingVertical: 4 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 10 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  addBtn: { width: 44, height: 44, borderRadius: 12, backgroundColor: C.gold, alignItems: 'center', justifyContent: 'center' },
  plusH: { position: 'absolute', width: 18, height: 2.5, borderRadius: 2, backgroundColor: '#fff' },
  plusV: { position: 'absolute', width: 2.5, height: 18, borderRadius: 2, backgroundColor: '#fff' },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#fff', borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 20, paddingBottom: 32, gap: 4 },
});
