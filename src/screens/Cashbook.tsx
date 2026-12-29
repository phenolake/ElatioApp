// Supervisor Payment (cash book) for the Operations team.
// Same tblPayments as the website's Supervisor Payment dashboard. New entries are Pending until Admin approves them.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, Image, KeyboardAvoidingView, type LayoutChangeEvent, Modal, Pressable, RefreshControl, ScrollView, type ScrollViewInstance, StyleSheet, Text, TextInput, View } from 'react-native';
import { BASE, del, get, post, upload } from '../api';
import { getFixedClient, setFixedClient } from '../fixedClient';
import { chooseSource, pickMedia } from '../media';
import { useDictation } from '../useDictation';
import { Btn, C, Card, ErrorBox, fmtDate, H, Loading, Muted, Pill } from '../ui';

type Book = { id: string; name: string };
type Entry = {
  id: number; date: string; type: string; label: string; payee: string; amount: number; in: boolean; mode: string;
  client: string; description: string; status: string; reject_reason: string; created_by: string; created_at: string; photo?: boolean;
};
type Data = {
  /** Entry types the server refuses without a photo of the payment. Missing on older servers. */
  photo_types?: string[];
  books: Book[]; message?: string; book?: Book; 
  /** balance counts Pending entries too; approved is without them. Older servers send no approved, and count approved entries only. */
  summary?: { in: number; out: number; balance: number; approved?: number }; entries?: Entry[];
  /** vendors: missing on older servers, which also can't add a new contractor / vendor. */
  lists?: { heads: string[]; contractors: string[]; vendors?: string[]; clients: { id: string; name: string }[]; supervisors: Book[] };
};
type Tab = 'All' | 'Pending' | 'Approved' | 'Rejected';
const TYPES = [
  { type: 'PROJECT_EXPENSE', label: 'Site', payee: 'Expense name' },
  { type: 'CONTRACTOR_PAYMENT', label: 'Contractor', payee: 'Contractor' },
  { type: 'VENDOR_PAYMENT', label: 'Vendor', payee: 'Vendor' },
  { type: 'CASH_TRANSFER', label: 'Transfer', payee: 'Given to' },
] as const;
const MODES = ['Cash', 'UPI'];

export const rupees = (n: number) => '₹' + (Math.round(n * 100) / 100).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

function ymd(d: Date) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export default function Cashbook() {
  const [data, setData] = useState<Data | null>(null);
  const [bookId, setBookId] = useState('');
  const [tab, setTab] = useState<Tab>('All');
  const [err, setErr] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState(0);
  const [viewing, setViewing] = useState(0);

  const load = useCallback(async (book = bookId) => {
    setErr('');
    try {
      const r = await get<Data>('/api/m/cashbook' + (book ? `?book=${encodeURIComponent(book)}` : ''));
      setData(r);
      if (r.book) setBookId(r.book.id);
    } catch (e: any) {
      setErr(e.message);
    }
  }, [bookId]);

  useEffect(() => {
    load('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const entries = data?.entries || [];
  const counts = useMemo(() => ({
    All: entries.length,
    Pending: entries.filter((e) => e.status === 'Pending').length,
    Approved: entries.filter((e) => e.status === 'Approved').length,
    Rejected: entries.filter((e) => e.status === 'Rejected').length,
  }), [entries]);
  const list = tab === 'All' ? entries : entries.filter((e) => e.status === tab);
  const today = ymd(new Date());
  const todayOut = entries.filter((e) => e.date === today && !e.in && e.status !== 'Rejected').reduce((s, e) => s + e.amount, 0);

  const remove = (e: Entry) =>
    Alert.alert('Delete this entry?', `${e.label} · ${rupees(e.amount)}`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          setBusyId(e.id);
          try {
            await del(`/api/m/cashbook/${e.id}`);
            await load();
          } catch (x: any) {
            Alert.alert('Could not delete', x.message);
          } finally {
            setBusyId(0);
          }
        },
      },
    ]);

  if (!data) return err ? <View style={{ padding: 16 }}><ErrorBox text={err} onRetry={() => load()} /></View> : <Loading />;
  if (!data.books.length)
    return (
      <View style={{ padding: 16 }}>
        <Card>
          <H>No cash book yet</H>
          <Muted>{data.message}</Muted>
        </Card>
      </View>
    );

  const s = data.summary!;
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <FlatList
        data={list}
        keyExtractor={(e) => String(e.id)}
        contentContainerStyle={{ padding: 16, paddingBottom: 110 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} colors={[C.gold]} />}
        ListHeaderComponent={
          <>
            <ErrorBox text={err} />
            {data.books.length > 1 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
                {data.books.map((b) => (
                  <Pressable key={b.id} onPress={() => { setBookId(b.id); load(b.id); }} style={[st.chip, bookId === b.id && st.chipOn]}>
                    <Text style={[st.chipText, bookId === b.id && { color: '#fff' }]}>{b.name}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            )}
            <View style={st.bookCard}>
              <Text style={st.bookName}>{data.book?.name} · Cash Book</Text>
              <View style={st.sumRow}>
                <View style={{ flex: 1 }}>
                  <Text style={st.sumLabel}>IN</Text>
                  <Text style={[st.sumVal, { color: '#7BD9A6' }]}>+{rupees(s.in)}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={st.sumLabel}>OUT</Text>
                  <Text style={[st.sumVal, { color: '#F29B8B' }]}>−{rupees(s.out)}</Text>
                </View>
              </View>
              <View style={st.balRow}>
                <Text style={st.balLabel}>Net balance</Text>
                <Text style={[st.balVal, s.balance < 0 && { color: '#F29B8B' }]}>{rupees(s.balance)}</Text>
              </View>
              <Text style={st.note}>
                {s.approved === undefined ? 'Balance counts approved entries only' : s.approved === s.balance ? 'Balance counts pending entries too' : `Pending entries included · Approved only ${rupees(s.approved)}`}
                {' · '}Spent today {rupees(todayOut)}
              </Text>
            </View>
            <View style={st.tabs}>
              {(['All', 'Pending', 'Approved', 'Rejected'] as Tab[]).map((k) => (
                <Pressable key={k} onPress={() => setTab(k)} style={[st.tab, tab === k && st.tabOn]}>
                  <Text style={[st.tabText, tab === k && st.tabTextOn, k === 'Rejected' && counts.Rejected > 0 && { color: C.red }]}>
                    {k} {counts[k]}
                  </Text>
                </Pressable>
              ))}
            </View>
          </>
        }
        ListEmptyComponent={<Muted style={{ textAlign: 'center', marginTop: 30 }}>No entries in the last 60 days.</Muted>}
        renderItem={({ item: e }) => {
          const canDelete = e.status !== 'Approved';
          return (
            <View style={[st.row, e.status === 'Rejected' && { borderColor: C.red, backgroundColor: '#FBEDEA' }]}>
              <View style={{ flex: 1, gap: 2 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <Text style={st.rowDate}>{fmtDate(e.date)}</Text>
                  <Pill text={e.status.toUpperCase()} tone={e.status === 'Approved' ? 'green' : e.status === 'Rejected' ? 'red' : 'amber'} />
                </View>
                <Text style={st.rowLabel}>{e.label}</Text>
                {!!e.payee && e.type !== 'CASH_TRANSFER' && <Muted>{e.payee}</Muted>}
                {!!e.client && <Muted>🏢 {data.lists?.clients.find((c) => c.id === e.client)?.name || e.client}</Muted>}
                {!!e.description && <Muted>{e.description}</Muted>}
                {e.status === 'Rejected' && !!e.reject_reason && <Text style={st.reject}>Rejected: {e.reject_reason}</Text>}
                {!!e.photo && (
                  <Pressable onPress={() => setViewing(e.id)} hitSlop={8} style={{ alignSelf: 'flex-start', paddingVertical: 2 }}>
                    <Text style={st.viewPhoto}>📷 Payment photo</Text>
                  </Pressable>
                )}
                {canDelete && (
                  <Text style={st.delete} onPress={() => remove(e)}>
                    {busyId === e.id ? 'Deleting…' : 'Delete'}
                  </Text>
                )}
              </View>
              <Text style={[st.amount, { color: e.in ? C.green : C.red }]}>
                {e.in ? '+' : '−'}
                {rupees(e.amount)}
              </Text>
            </View>
          );
        }}
      />
      <View style={st.fabWrap}>
        <Btn label="+ Add expense" kind="gold" big onPress={() => setAdding(true)} />
      </View>
      {!!viewing && (
        <Modal visible transparent animationType="fade" onRequestClose={() => setViewing(0)}>
          <Pressable style={st.viewer} onPress={() => setViewing(0)}>
            <Image source={{ uri: `${BASE}/api/m/cashbook/${viewing}/photo` }} resizeMode="contain" style={{ flex: 1, width: '100%' }} />
            <Text style={st.viewerText}>Tap to close</Text>
          </Pressable>
        </Modal>
      )}
      {adding && data.book && (
        <AddEntry
          book={data.book}
          lists={data.lists!}
          photoTypes={data.photo_types || []}
          onClose={() => setAdding(false)}
          onListsChanged={() => load()}
          onSaved={async () => {
            setAdding(false);
            setTab('All');
            await load();
          }}
        />
      )}
    </View>
  );
}

function AddEntry({ book, lists, photoTypes, onClose, onSaved, onListsChanged }: { onListsChanged: () => void; photoTypes: string[]; book: Book; lists: NonNullable<Data['lists']>; onClose: () => void; onSaved: () => void }) {
  const [type, setType] = useState<(typeof TYPES)[number]['type']>('PROJECT_EXPENSE');
  const [date, setDate] = useState(ymd(new Date()));
  const [fixedId, setFixedId] = useState(() => getFixedClient(book.id));
  const fixed = lists.clients.find((c) => c.id === fixedId) || null;
  const [client, setClient] = useState<{ id: string; name: string } | null>(fixed);
  const [payee, setPayee] = useState<{ id: string; name: string } | null>(null);
  const [vendor, setVendor] = useState('');
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState('Cash');
  const [desc, setDesc] = useState('');
  const [photo, setPhoto] = useState<{ uri: string; name: string; type: string } | null>(null);
  const [picker, setPicker] = useState<'client' | 'payee' | 'new' | null>(null);
  const [newName, setNewName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const t = TYPES.find((x) => x.type === type)!;
  const mic = useDictation(desc, setDesc, setErr);
  const typedVendor = type === 'VENDOR_PAYMENT' && !lists.vendors;
  const newKind = !lists.vendors ? null : type === 'CONTRACTOR_PAYMENT' ? 'contractor' : type === 'VENDOR_PAYMENT' ? 'vendor' : null;
  const needPhoto = photoTypes.includes(type);
  const yesterday = ymd(new Date(Date.now() - 86400000));

  // Keep the field being typed in above the keypad: scroll to it on focus, and again when the keypad shrinks the form.
  const scroll = useRef<ScrollViewInstance>(null);
  const fieldY = useRef<Record<string, number>>({});
  const focused = useRef('');
  const reveal = () => {
    if (focused.current) scroll.current?.scrollTo({ y: Math.max(0, (fieldY.current[focused.current] ?? 0) - 8), animated: true });
  };
  const place = (key: string) => (e: LayoutChangeEvent) => {
    fieldY.current[key] = e.nativeEvent.layout.y;
  };
  const focus = (key: string) => ({
    onFocus: () => { focused.current = key; reveal(); },
    onBlur: () => { if (focused.current === key) focused.current = ''; },
  });

  const isFixed = !!client && client.id === fixedId;
  const toggleFixed = () => {
    const id = isFixed || !client ? '' : client.id;
    try {
      setFixedClient(book.id, id);
      setFixedId(id);
    } catch {
      setErr('Could not save the fixed client on this phone.');
    }
  };

  const payeeOptions = type === 'PROJECT_EXPENSE' ? lists.heads.map((h) => ({ id: h, name: h }))
    : type === 'CONTRACTOR_PAYMENT' ? lists.contractors.map((h) => ({ id: h, name: h }))
    : type === 'VENDOR_PAYMENT' ? (lists.vendors || []).map((h) => ({ id: h, name: h }))
    : lists.supervisors;

  // Sent as it is: the location stamp would cover the amount on a receipt or UPI screenshot.
  const addPhoto = async () => {
    const source = await chooseSource(false);
    if (!source) return;
    setErr('');
    try {
      const a = await pickMedia(false, source);
      if (!a) return;
      const ext = (a.fileName?.split('.').pop() || a.uri.split('.').pop() || 'jpg').toLowerCase().split('?')[0];
      setPhoto({ uri: a.uri, name: `payment.${ext}`, type: a.mimeType || 'image/jpeg' });
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const save = async () => {
    setErr('');
    const amt = parseFloat(amount.replace(/,/g, ''));
    const payeeVal = typedVendor ? vendor.trim() : payee?.id || '';
    if (!(amt > 0)) return setErr('Enter the amount.');
    if (!payeeVal) return setErr(`Choose ${t.payee.toLowerCase()}.`);
    if (type !== 'CASH_TRANSFER' && !client) return setErr('Choose the client / site.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setErr('Enter the date as YYYY-MM-DD.');
    if (needPhoto && !photo) return setErr('Attach a photo as proof of payment.');
    setBusy(true);
    try {
      const entry = { book: book.id, type, date, payee: payeeVal, client_id: type === 'CASH_TRANSFER' ? '' : client?.id || '', amount: amt, mode, description: desc.trim() };
      if (needPhoto && photo) await upload('/api/m/cashbook', photo, { ...entry, amount: String(amt) });
      else await post('/api/m/cashbook', entry);
      onSaved();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={st.overlay}>
        <View style={st.sheet}>
          <H>Add expense · {book.name}</H>
          <ScrollView ref={scroll} onLayout={reveal} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10, paddingBottom: 10 }}>
            <Text style={st.label}>TYPE</Text>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {TYPES.map((x) => (
                <Pressable key={x.type} onPress={() => { setType(x.type); setPayee(null); setErr(''); }} style={[st.chip, st.typeChip, type === x.type && st.chipOn]}>
                  <Text numberOfLines={1} adjustsFontSizeToFit style={[st.chipText, type === x.type && { color: '#fff' }]}>{x.label}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={st.label}>DATE</Text>
            <View onLayout={place('date')} style={[st.wrap, { alignItems: 'center' }]}>
              <Pressable onPress={() => setDate(ymd(new Date()))} style={[st.chip, date === ymd(new Date()) && st.chipOn]}>
                <Text style={[st.chipText, date === ymd(new Date()) && { color: '#fff' }]}>Today</Text>
              </Pressable>
              <Pressable onPress={() => setDate(yesterday)} style={[st.chip, date === yesterday && st.chipOn]}>
                <Text style={[st.chipText, date === yesterday && { color: '#fff' }]}>Yesterday</Text>
              </Pressable>
              <TextInput {...focus('date')} value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" placeholderTextColor="#9A948A" style={[st.input, { flex: 1, minWidth: 120, marginBottom: 0 }]} keyboardType="numbers-and-punctuation" />
            </View>

            {type !== 'CASH_TRANSFER' && (
              <>
                <Text style={st.label}>CLIENT / SITE</Text>
                <Pressable onPress={() => setPicker('client')} style={st.select}>
                  <Text style={[st.selectText, !client && { color: '#9A948A' }]}>{client?.name || 'Choose client / site'}</Text>
                  <Text style={st.caret}>▾</Text>
                </Pressable>
                {!!client && (
                  <Pressable onPress={toggleFixed} hitSlop={6} accessibilityRole="checkbox" accessibilityState={{ checked: isFixed }} style={st.fix}>
                    <View style={[st.box, isFixed && st.boxOn]}>{isFixed && <Text style={st.tick}>✓</Text>}</View>
                    <View style={{ flex: 1 }}>
                      <Text style={st.fixText}>Fix this client for my next entries</Text>
                      {!!fixed && !isFixed && <Muted style={{ fontSize: 12 }}>Fixed now: {fixed.name}</Muted>}
                    </View>
                  </Pressable>
                )}
              </>
            )}

            <Text style={st.label}>{t.payee.toUpperCase()}</Text>
            {typedVendor ? (
              <View onLayout={place('vendor')}>
                <TextInput {...focus('vendor')} value={vendor} onChangeText={setVendor} placeholder="Vendor / shop name" placeholderTextColor="#9A948A" style={st.input} />
              </View>
            ) : (
              <Pressable onPress={() => setPicker('payee')} style={st.select}>
                <Text style={[st.selectText, !payee && { color: '#9A948A' }]}>{payee?.name || `Choose ${t.payee.toLowerCase()}`}</Text>
                <Text style={st.caret}>▾</Text>
              </Pressable>
            )}

            <View onLayout={place('amount')} style={{ flexDirection: 'row', gap: 12 }}>
              <View style={{ flex: 1, gap: 10 }}>
                <Text style={st.label}>AMOUNT (₹)</Text>
                <TextInput {...focus('amount')} value={amount} onChangeText={setAmount} placeholder="0" placeholderTextColor="#9A948A" keyboardType="decimal-pad" style={[st.input, { fontSize: 22, fontWeight: '800' }]} />
              </View>
              <View style={{ gap: 10 }}>
                <Text style={st.label}>PAID BY</Text>
                <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
                  {MODES.map((m) => (
                    <Pressable key={m} onPress={() => setMode(m)} style={[st.chip, { paddingVertical: 12 }, mode === m && st.chipOn]}>
                      <Text style={[st.chipText, mode === m && { color: '#fff' }]}>{m}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            </View>

            {needPhoto && (
              <>
                <Text style={st.label}>PROOF OF PAYMENT *</Text>
                <Pressable onPress={addPhoto} style={[st.proof, !photo && { borderColor: C.gold, borderStyle: 'dashed' }]}>
                  {photo ? <Image source={{ uri: photo.uri }} style={st.proofImg} /> : <Text style={{ fontSize: 24 }}>📷</Text>}
                  <View style={{ flex: 1 }}>
                    <Text style={st.fixText}>{photo ? 'Photo attached ✓' : 'Attach payment photo'}</Text>
                    <Muted style={{ fontSize: 12 }}>{photo ? 'Tap to change' : 'Bill, receipt or UPI screenshot. Needed to save.'}</Muted>
                  </View>
                </Pressable>
              </>
            )}

            <View onLayout={place('desc')} style={{ gap: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={[st.label, { flex: 1 }]}>{mic.lang ? 'LISTENING… SPEAK NOW' : 'DETAILS'}</Text>
                {([['en-IN', 'English'], ['hi-IN', 'हिंदी']] as const).map(([l, name]) => (
                  (!mic.lang || mic.lang === l) && (
                    <Pressable key={l} onPress={() => mic.toggle(l)} hitSlop={4} accessibilityLabel={`Speak in ${name}`} style={[st.chip, { marginRight: 0 }, mic.lang === l && { backgroundColor: C.red, borderColor: C.red }]}>
                      <Text style={[st.chipText, mic.lang === l && { color: '#fff' }]}>{mic.lang === l ? '■ Stop' : `🎤 ${name}`}</Text>
                    </Pressable>
                  )
                ))}
              </View>
              <TextInput {...focus('desc')} editable={!mic.lang} value={desc} onChangeText={setDesc} placeholder="What was it for? (e.g. Rapido to Sector 50 site)" placeholderTextColor="#9A948A" multiline style={[st.input, { height: 80, textAlignVertical: 'top' }]} />
            </View>
            <Muted>{lists.vendors ? 'Goes to Admin for approval. Your balance changes as soon as you save.' : 'Goes to Admin for approval. It counts in your balance once approved.'}</Muted>
          </ScrollView>
          <ErrorBox text={err} />
          <View style={{ flexDirection: 'row', gap: 8, paddingTop: 10 }}>
            <Btn label="Cancel" kind="ghost" onPress={onClose} style={{ flex: 1 }} />
            <Btn label="Save" kind="gold" busy={busy} disabled={!!mic.lang} onPress={save} style={{ flex: 2 }} />
          </View>
        </View>
      </KeyboardAvoidingView>
      {picker === 'new' && newKind && (
        <NewPayee
          kind={newKind}
          initial={newName}
          onClose={() => setPicker('payee')}
          onAdded={(name) => {
            setPayee({ id: name, name });
            setPicker(null);
            onListsChanged();
          }}
        />
      )}
      {(picker === 'client' || picker === 'payee') && (
        <SearchPicker
          key={picker}
          newLabel={picker === 'payee' && newKind ? `+ New ${newKind}` : undefined}
          onNew={(q) => { setNewName(q); setPicker('new'); }}
          title={picker === 'client' ? 'Client / site' : t.payee}
          options={picker === 'client' ? lists.clients : payeeOptions}
          onPick={(o) => {
            if (picker === 'client') setClient(o);
            else setPayee(o);
            setPicker(null);
          }}
          onClose={() => setPicker(null)}
        />
      )}
    </Modal>
  );
}

/** Adds a contractor / vendor to the master list on the website. Full name in capitals and mobile number are both needed. */
function NewPayee({ kind, initial, onClose, onAdded }: { kind: 'contractor' | 'vendor'; initial: string; onClose: () => void; onAdded: (name: string) => void }) {
  const [name, setName] = useState(initial.toUpperCase());
  const [mobile, setMobile] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const add = async () => {
    const n = name.trim().replace(/\s+/g, ' ');
    if (!n) return setErr('Write the full name.');
    if (kind === 'contractor' && !n.includes(' ')) return setErr("Write the contractor's full name (first name and surname).");
    if (!/^[6-9]\d{9}$/.test(mobile)) return setErr('Enter a correct 10-digit mobile number.');
    setErr('');
    setBusy(true);
    try {
      const r = await post<{ name: string }>('/api/m/cashbook/payee', { kind, name: n, mobile });
      onAdded(r.name);
    } catch (e: any) {
      setErr(e.message);
      setBusy(false);
    }
  };
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={st.overlay}>
        <View style={[st.sheet, { gap: 10 }]}>
          <H>New {kind}</H>
          <Text style={st.label}>FULL NAME (CAPITAL LETTERS) *</Text>
          <TextInput value={name} onChangeText={(v) => setName(v.toUpperCase())} autoFocus autoCapitalize="characters" autoCorrect={false} maxLength={150} placeholder={kind === 'contractor' ? 'e.g. RAMESH KUMAR' : 'e.g. SHARMA HARDWARE'} placeholderTextColor="#9A948A" style={st.input} />
          <Text style={st.label}>MOBILE NUMBER *</Text>
          <TextInput
            value={mobile}
            onChangeText={(v) => {
              const d = v.replace(/\D/g, '');
              setMobile(d.length > 10 ? d.replace(/^(91|0)(?=\d{10})/, '').slice(0, 10) : d);
            }}
            keyboardType="phone-pad"
            placeholder="10-digit number"
            placeholderTextColor="#9A948A"
            style={st.input}
          />
          <ErrorBox text={err} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Btn label="Back" kind="ghost" onPress={onClose} style={{ flex: 1 }} />
            <Btn label={`Add ${kind}`} kind="gold" busy={busy} onPress={add} style={{ flex: 2 }} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function SearchPicker({ title, options, onPick, onClose, allowTyped, newLabel, onNew }: { newLabel?: string; onNew?: (q: string) => void; allowTyped?: boolean; title: string; options: { id: string; name: string }[]; onPick: (o: { id: string; name: string }) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? options.filter((o) => o.name.toLowerCase().includes(s)) : options;
  }, [q, options]);
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={st.overlay}>
        <View style={[st.sheet, { height: '80%' }]}>
          <H>{title}</H>
          <TextInput value={q} onChangeText={setQ} autoFocus placeholder="Search…" placeholderTextColor="#9A948A" style={[st.input, { marginTop: 8 }]} />
          {allowTyped && (
            <Pressable onPress={() => onPick({ id: '', name: q.trim() })} style={st.option}>
              <Text style={[st.optionText, { color: C.gold, fontWeight: '800' }]}>{q.trim() ? `Use “${q.trim()}”` : 'None'}</Text>
            </Pressable>
          )}
          {!!newLabel && (
            <Pressable onPress={() => onNew?.(q.trim())} style={st.option}>
              <Text style={[st.optionText, { color: C.gold, fontWeight: '800' }]}>{newLabel}{q.trim() ? ` “${q.trim().toUpperCase()}”` : ''}</Text>
            </Pressable>
          )}
          <FlatList
            data={shown}
            keyExtractor={(o) => o.id}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={allowTyped ? undefined : <Muted style={{ textAlign: 'center', marginTop: 20 }}>{newLabel ? `Name not found. Tap “${newLabel}” above to add it.` : 'Nothing found. Ask Admin to add it on the website.'}</Muted>}
            renderItem={({ item }) => (
              <Pressable onPress={() => onPick(item)} style={st.option}>
                <Text style={st.optionText}>{item.name}</Text>
              </Pressable>
            )}
          />
          <Btn label="Close" kind="ghost" onPress={onClose} style={{ marginTop: 8 }} />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const st = StyleSheet.create({
  bookCard: { backgroundColor: C.dark, borderRadius: 18, padding: 18, marginBottom: 12 },
  bookName: { color: '#fff', fontSize: 17, fontWeight: '800', marginBottom: 12 },
  sumRow: { flexDirection: 'row', gap: 10 },
  sumLabel: { color: '#A9A39A', fontSize: 11, fontWeight: '800', letterSpacing: 0.5 },
  sumVal: { fontSize: 18, fontWeight: '800', marginTop: 2 },
  balRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#3A3A3C' },
  balLabel: { color: '#D8D3CB', fontSize: 15, fontWeight: '700' },
  balVal: { color: '#7BD9A6', fontSize: 24, fontWeight: '900' },
  note: { color: '#8E887F', fontSize: 12, marginTop: 8 },
  tabs: { flexDirection: 'row', backgroundColor: '#E9E4DB', borderRadius: 12, padding: 3, marginBottom: 10 },
  tab: { flex: 1, paddingVertical: 8, borderRadius: 10, alignItems: 'center' },
  tabOn: { backgroundColor: '#fff' },
  tabText: { fontSize: 12, fontWeight: '700', color: C.ink2 },
  tabTextOn: { color: C.ink },
  row: { flexDirection: 'row', gap: 10, backgroundColor: '#fff', borderRadius: 14, padding: 14, borderWidth: 1, borderColor: C.line, marginBottom: 8 },
  rowDate: { fontSize: 12, fontWeight: '800', color: C.gold },
  rowLabel: { fontSize: 15, fontWeight: '800', color: C.ink },
  amount: { fontSize: 16, fontWeight: '900' },
  reject: { fontSize: 13, color: C.red, fontWeight: '700' },
  delete: { fontSize: 13, color: C.red, fontWeight: '800', marginTop: 4, alignSelf: 'flex-start', paddingVertical: 2 },
  fabWrap: { position: 'absolute', left: 16, right: 16, bottom: 20 },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#fff', borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 20, paddingBottom: 28, maxHeight: '92%' },
  label: { fontSize: 11, fontWeight: '800', color: C.ink2, letterSpacing: 0.5, marginTop: 4 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, marginRight: 6 },
  typeChip: { flex: 1, paddingHorizontal: 6, marginRight: 0, alignItems: 'center' },
  proof: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 12 },
  proofImg: { width: 52, height: 52, borderRadius: 8, backgroundColor: C.bg },
  viewPhoto: { fontSize: 13, fontWeight: '700', color: C.blue },
  viewer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', paddingVertical: 48, alignItems: 'center' },
  viewerText: { color: '#fff', fontSize: 14, marginTop: 12 },
  chipOn: { backgroundColor: C.dark, borderColor: C.dark },
  chipText: { fontSize: 13, fontWeight: '700', color: C.ink },
  input: { borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 12, fontSize: 15, backgroundColor: '#fff', color: C.ink },
  select: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 12 },
  selectText: { flex: 1, fontSize: 15, color: C.ink },
  fix: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: C.gold, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: C.gold },
  tick: { color: '#fff', fontSize: 13, lineHeight: 17, fontWeight: '900' },
  fixText: { fontSize: 14, fontWeight: '700', color: C.ink },
  caret: { fontSize: 16, color: C.ink2 },
  option: { paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: C.line },
  optionText: { fontSize: 15, color: C.ink },
});
