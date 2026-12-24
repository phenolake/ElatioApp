// "New task" form, opened from the Task Manager.
// The server decides who may create tasks and who they can be given to (GET /api/m/tasks/form).
import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { post } from '../api';
import { Btn, C, ErrorBox, fmtDate, H } from '../ui';
import { SearchPicker } from './Cashbook';

type Option = { id: string; name: string };
export type TaskForm = { can_create: boolean; me: string; members: Option[]; clients: Option[]; today: string };

const PRIORITIES = ['Regular', 'High', 'Critical'];
const TIMES = ['11:00', '13:00', '16:00', '19:00'];

/** Adds days to a YYYY-MM-DD date without time-zone shifts. */
function addDays(d: string, n: number) {
  const [y, m, day] = d.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, day + n)).toISOString().slice(0, 10);
}

function validDate(d: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(Date.parse(d)) && addDays(d, 0) === d;
}

export default function NewTask({ form, onClose, onSaved }: { form: TaskForm; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState('');
  const [member, setMember] = useState<Option | null>(form.members.find((m) => m.id === form.me) || null);
  const [client, setClient] = useState<Option | null>(null);
  const [deadline, setDeadline] = useState(form.today);
  const [time, setTime] = useState('19:00');
  const [priority, setPriority] = useState('Regular');
  const [photo, setPhoto] = useState(false);
  const [video, setVideo] = useState(false);
  const [remarks, setRemarks] = useState('');
  const [picker, setPicker] = useState<'member' | 'client' | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const save = async () => {
    setErr('');
    if (name.trim().length < 3) return setErr('Write the task name.');
    if (!member) return setErr('Choose who will do the task.');
    if (!validDate(deadline)) return setErr('Enter the deadline as YYYY-MM-DD.');
    if (deadline < form.today) return setErr('The deadline is already past.');
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return setErr('Enter the time as HH:MM, for example 19:00.');
    setBusy(true);
    try {
      await post('/api/m/tasks/new', {
        task_name: name.trim(), assigned_to: member.id, client_id: client?.id || '', deadline, time, priority,
        photo_required: photo, video_required: video, remarks: remarks.trim(),
      });
      onSaved();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const chip = (label: string, on: boolean, press: () => void) => (
    <Pressable key={label} onPress={press} style={[st.chip, on && st.chipOn]}>
      <Text style={[st.chipText, on && { color: '#fff' }]}>{label}</Text>
    </Pressable>
  );
  const select = (text: string | undefined, hint: string, press: () => void) => (
    <Pressable onPress={press} style={st.select}>
      <Text style={[st.selectText, !text && { color: '#9A948A' }]}>{text || hint}</Text>
      <Text style={st.caret}>▾</Text>
    </Pressable>
  );

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={st.overlay}>
        <View style={st.sheet}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10, paddingBottom: 10 }}>
            <H>New task</H>
            <Text style={st.label}>TASK</Text>
            <TextInput value={name} onChangeText={setName} placeholder="What needs to be done?" placeholderTextColor="#9A948A" multiline style={[st.input, { minHeight: 70, textAlignVertical: 'top' }]} />

            <Text style={st.label}>ASSIGN TO</Text>
            {select(member?.name, 'Choose team member', () => setPicker('member'))}

            <Text style={st.label}>CLIENT (OPTIONAL)</Text>
            {select(client?.name, 'Choose client', () => setPicker('client'))}

            <Text style={st.label}>DEADLINE{validDate(deadline) ? ` · ${fmtDate(deadline)}` : ''}</Text>
            <View style={st.wrap}>
              {[['Today', 0], ['Tomorrow', 1], ['In 3 days', 3], ['In 7 days', 7]].map(([l, n]) => {
                const d = addDays(form.today, n as number);
                return chip(l as string, deadline === d, () => setDeadline(d));
              })}
            </View>
            <TextInput value={deadline} onChangeText={setDeadline} placeholder="YYYY-MM-DD" placeholderTextColor="#9A948A" keyboardType="numbers-and-punctuation" style={st.input} />

            <Text style={st.label}>TIME</Text>
            <View style={st.wrap}>
              {TIMES.map((x) => chip(x, time === x, () => setTime(x)))}
              <TextInput value={time} onChangeText={setTime} placeholder="HH:MM" placeholderTextColor="#9A948A" keyboardType="numbers-and-punctuation" style={[st.input, st.time]} />
            </View>

            <Text style={st.label}>PRIORITY</Text>
            <View style={st.wrap}>{PRIORITIES.map((p) => chip(p, priority === p, () => setPriority(p)))}</View>

            <Text style={st.label}>PROOF NEEDED BEFORE DONE</Text>
            <View style={st.wrap}>
              {chip(photo ? '✓ Photo' : 'Photo', photo, () => setPhoto(!photo))}
              {chip(video ? '✓ Video' : 'Video', video, () => setVideo(!video))}
            </View>

            <Text style={st.label}>REMARKS (OPTIONAL)</Text>
            <TextInput value={remarks} onChangeText={setRemarks} placeholder="Any details" placeholderTextColor="#9A948A" multiline style={[st.input, { minHeight: 60, textAlignVertical: 'top' }]} />

            <ErrorBox text={err} />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn label="Cancel" kind="ghost" onPress={onClose} disabled={busy} style={{ flex: 1 }} />
              <Btn label="Create task" kind="gold" busy={busy} onPress={save} style={{ flex: 2 }} />
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
      {picker && (
        <SearchPicker
          title={picker === 'member' ? 'Assign to' : 'Client'}
          options={picker === 'member' ? form.members : form.clients}
          onPick={(o) => {
            if (picker === 'member') setMember(o);
            else setClient(o);
            setPicker(null);
          }}
          onClose={() => setPicker(null)}
        />
      )}
    </Modal>
  );
}

const st = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#fff', borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 20, paddingBottom: 28, maxHeight: '92%' },
  label: { fontSize: 11, fontWeight: '800', color: C.ink2, letterSpacing: 0.5, marginTop: 4 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  chip: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 20, backgroundColor: '#fff', borderWidth: 1, borderColor: C.line },
  chipOn: { backgroundColor: C.dark, borderColor: C.dark },
  chipText: { fontSize: 13, fontWeight: '700', color: C.ink },
  input: { borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 12, fontSize: 15, backgroundColor: '#fff', color: C.ink },
  time: { width: 90, paddingVertical: 8 },
  select: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 12 },
  selectText: { flex: 1, fontSize: 15, color: C.ink },
  caret: { fontSize: 16, color: C.ink2 },
});
