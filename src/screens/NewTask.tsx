// "New Tasks For MDO Team" — the same fields, order and choices as the form on the BuyerJourney website.
// The server decides who may create tasks and sends every list (GET /api/m/tasks/form).
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Modal, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, TextInput, ToastAndroid, View } from 'react-native';
import { post } from '../api';
import { Btn, C, ErrorBox, fmtTime, H } from '../ui';
import { SearchPicker } from './Cashbook';

type Option = { id: string; name: string };
type Lists = { status: string[]; type: string[]; related_to: string[]; frequency: string[]; priority: string[] };
export type TaskForm = { can_create: boolean; me: string; user_name: string; members: Option[]; clients: Option[]; today: string; options?: Lists };

const p2 = (n: number) => String(n).padStart(2, '0');
const dmy = (d: string) => d.split('-').reverse().join('-');

function pickDate(value: string, onPick: (d: string) => void) {
  const [y, m, d] = value.split('-').map(Number);
  DateTimePickerAndroid.open({
    mode: 'date',
    value: new Date(y, m - 1, d, 12),
    onValueChange: (_e, date) => onPick(`${date.getFullYear()}-${p2(date.getMonth() + 1)}-${p2(date.getDate())}`),
  });
}

function pickTime(value: string, onPick: (t: string) => void) {
  const [h, m] = value.split(':').map(Number);
  DateTimePickerAndroid.open({
    mode: 'time',
    value: new Date(2026, 0, 1, h, m),
    onValueChange: (_e, date) => onPick(`${p2(date.getHours())}:${p2(date.getMinutes())}`),
  });
}

type Picking = keyof Lists | 'member' | 'client' | null;

export default function NewTask({ form, onClose, onSaved }: { form: TaskForm & { options: Lists }; onClose: () => void; onSaved: () => void }) {
  const opts = form.options;
  const [status, setStatus] = useState('Pending');
  const [taskDate, setTaskDate] = useState(form.today);
  const [relatedTo, setRelatedTo] = useState('');
  const [frequency, setFrequency] = useState('One-Time');
  const [priority, setPriority] = useState('Regular');
  const [name, setName] = useState('');
  const [client, setClient] = useState<Option | null>(null);
  const [contact, setContact] = useState('');
  const [mobile, setMobile] = useState('');
  const [type, setType] = useState('Fresh');
  const [member, setMember] = useState<Option | null>(form.members.find((m) => m.id === form.me) || null);
  const [deadline, setDeadline] = useState(form.today);
  const [time, setTime] = useState('19:00');
  const [remarks, setRemarks] = useState('');
  const [picking, setPicking] = useState<Picking>(null);
  const [busy, setBusy] = useState<'' | 'add' | 'new'>('');
  const [err, setErr] = useState('');
  const [added, setAdded] = useState(0);
  const scroll = useRef<ScrollViewInstance>(null);

  const setters: Record<keyof Lists, (v: string) => void> = { status: setStatus, type: setType, related_to: setRelatedTo, frequency: setFrequency, priority: setPriority };
  const values: Record<keyof Lists, string> = { status, type, related_to: relatedTo, frequency, priority };
  const titles: Record<keyof Lists, string> = { status: 'Task Status', type: 'Task Type', related_to: 'Task Related To', frequency: 'Task Frequency', priority: 'Priority' };

  const close = () => (added ? onSaved() : onClose());

  const save = async (andNew: boolean) => {
    setErr('');
    if (name.trim().length < 3) return setErr('Please enter Task Name.');
    if (!member) return setErr('Choose Task Assign To.');
    setBusy(andNew ? 'new' : 'add');
    try {
      const r = await post<{ id: string }>('/api/m/tasks/new', {
        status, task_date: taskDate, related_to: relatedTo, frequency, priority, task_name: name.trim(),
        client_id: client?.id || '', client_name: client?.name || '', contact_person: contact.trim(), contact_mobile: mobile.trim(),
        type, assigned_to: member.id, deadline, time, remarks: remarks.trim(),
      });
      ToastAndroid.show(`Task ${r.id} added`, ToastAndroid.SHORT);
      if (!andNew) return onSaved();
      // Same as the website: keep the other fields, ready for the next task
      setAdded((n) => n + 1);
      setName('');
      setRemarks('');
      setStatus('Pending');
      scroll.current?.scrollTo({ y: 0 });
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy('');
    }
  };

  const select = (label: string, text: string, hint: string, press: () => void, icon = '▾') => (
    <View style={st.field}>
      <Text style={st.label}>{label}</Text>
      <Pressable onPress={press} style={st.select}>
        <Text style={[st.selectText, !text && st.hint]} numberOfLines={1}>{text || hint}</Text>
        <Text style={st.caret}>{icon}</Text>
      </Pressable>
    </View>
  );
  const list = (k: keyof Lists) => select(titles[k], values[k], '-- Select --', () => setPicking(k));

  return (
    <Modal visible transparent animationType="slide" onRequestClose={close}>
      <KeyboardAvoidingView behavior="padding" style={st.overlay}>
        <View style={st.sheet}>
          <H style={st.title}>New Tasks For MDO Team</H>
          <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: 12 }}>
            <View style={st.row}>
              <View style={st.field}>
                <Text style={st.label}>User Name</Text>
                <View style={[st.select, { backgroundColor: C.bg }]}>
                  <Text style={[st.selectText, { color: C.ink2 }]} numberOfLines={1}>{form.user_name}</Text>
                </View>
              </View>
              {list('status')}
            </View>
            <View style={st.row}>
              {select('Task Date', dmy(taskDate), '', () => pickDate(taskDate, setTaskDate), '📅')}
              {list('related_to')}
            </View>
            <View style={st.row}>
              {list('frequency')}
              {list('priority')}
            </View>
            <View>
              <Text style={st.label}>Task Name *</Text>
              <TextInput value={name} onChangeText={setName} maxLength={255} placeholder="Enter task name..." placeholderTextColor={HINT} multiline style={[st.input, { minHeight: 76, textAlignVertical: 'top' }]} />
            </View>
            <View style={{ flexDirection: 'row' }}>{select('Company Name', client?.name || '', 'Type company name...', () => setPicking('client'))}</View>
            <View style={st.row}>
              <View style={st.field}>
                <Text style={st.label}>Contact Person</Text>
                <TextInput value={contact} onChangeText={setContact} placeholder="Name" placeholderTextColor={HINT} style={st.input} />
              </View>
              <View style={st.field}>
                <Text style={st.label}>Contact Mobile</Text>
                <TextInput value={mobile} onChangeText={setMobile} keyboardType="phone-pad" placeholder="Mobile number" placeholderTextColor={HINT} style={st.input} />
              </View>
            </View>
            <View style={st.row}>
              {list('type')}
              {select('Task Assign To *', member?.name || '', '-- Assign --', () => setPicking('member'))}
            </View>
            <View style={st.row}>
              {select('Deadline Date', dmy(deadline), '', () => pickDate(deadline, setDeadline), '📅')}
              {select('Time', fmtTime(time), '', () => pickTime(time, setTime), '🕒')}
            </View>
            <View>
              <Text style={st.label}>Remarks</Text>
              <TextInput value={remarks} onChangeText={setRemarks} placeholder="Enter remarks..." placeholderTextColor={HINT} multiline style={[st.input, { minHeight: 60, textAlignVertical: 'top' }]} />
            </View>
          </ScrollView>
          <ErrorBox text={err} />
          <View style={st.buttons}>
            <Btn label="Cancel" kind="ghost" onPress={close} disabled={!!busy} style={st.btn} />
            <Btn label="Add & New" kind="primary" busy={busy === 'new'} disabled={!!busy} onPress={() => save(true)} style={st.btn} />
            <Btn label="Add" kind="gold" busy={busy === 'add'} disabled={!!busy} onPress={() => save(false)} style={st.btn} />
          </View>
        </View>
      </KeyboardAvoidingView>

      {(picking === 'member' || picking === 'client') && (
        <SearchPicker
          title={picking === 'member' ? 'Task Assign To' : 'Company Name'}
          options={picking === 'member' ? form.members : form.clients}
          allowTyped={picking === 'client'}
          onPick={(o) => {
            if (picking === 'member') setMember(o);
            else setClient(o.name ? o : null);
            setPicking(null);
          }}
          onClose={() => setPicking(null)}
        />
      )}
      {!!picking && picking !== 'member' && picking !== 'client' && (
        <ListPicker
          title={titles[picking]}
          options={picking === 'related_to' ? ['', ...opts.related_to] : opts[picking]}
          value={values[picking]}
          onPick={(v) => {
            setters[picking](v);
            setPicking(null);
          }}
          onClose={() => setPicking(null)}
        />
      )}
    </Modal>
  );
}

function ListPicker({ title, options, value, onPick, onClose }: { title: string; options: string[]; value: string; onPick: (v: string) => void; onClose: () => void }) {
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={st.overlay} onPress={onClose}>
        <View style={[st.sheet, { maxHeight: '75%' }]} onStartShouldSetResponder={() => true}>
          <H>{title}</H>
          <FlatList
            data={options}
            keyExtractor={(o) => o || 'none'}
            renderItem={({ item }) => (
              <Pressable onPress={() => onPick(item)} style={st.option}>
                <Text style={[st.optionText, item === value && { fontWeight: '800', color: C.gold }]}>{item || '-- Select --'}</Text>
                {item === value && <Text style={{ color: C.gold, fontWeight: '800' }}>✓</Text>}
              </Pressable>
            )}
          />
        </View>
      </Pressable>
    </Modal>
  );
}

const HINT = '#9A948A';
const st = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#fff', borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 18, paddingBottom: 24, maxHeight: '93%' },
  title: { textAlign: 'center', marginBottom: 14 },
  row: { flexDirection: 'row', gap: 10 },
  field: { flex: 1, minWidth: 0 },
  label: { fontSize: 13, fontWeight: '700', color: C.ink2, marginBottom: 5 },
  input: { borderWidth: 1, borderColor: C.line, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, minHeight: 48, fontSize: 15, backgroundColor: '#fff', color: C.ink },
  select: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: C.line, borderRadius: 12, paddingHorizontal: 12, minHeight: 48, backgroundColor: '#fff' },
  selectText: { flex: 1, fontSize: 15, color: C.ink },
  hint: { color: HINT },
  caret: { fontSize: 14, color: C.ink2 },
  buttons: { flexDirection: 'row', gap: 8, paddingTop: 12, borderTopWidth: 1, borderTopColor: C.line },
  btn: { flex: 1, paddingHorizontal: 6 },
  option: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 15, borderBottomWidth: 1, borderBottomColor: C.line },
  optionText: { fontSize: 16, color: C.ink },
});
