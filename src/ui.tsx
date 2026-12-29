import { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleProp, StyleSheet, Text, TextStyle, View, ViewStyle } from 'react-native';

export const C = {
  bg: '#F4F1EC',
  card: '#FFFFFF',
  ink: '#1C1C1E',
  ink2: '#6B665E',
  line: '#E4DED4',
  gold: '#B8893E',
  goldSoft: '#F3E7D0',
  dark: '#1C1C1E',
  green: '#1F8A5B',
  greenSoft: '#DDF1E7',
  red: '#C2412D',
  redSoft: '#F8E1DC',
  amber: '#B7791F',
  amberSoft: '#FBEFD5',
  blue: '#2F6FB0',
  blueSoft: '#DCE9F6',
};

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function Btn({
  label,
  onPress,
  kind = 'primary',
  busy,
  disabled,
  style,
  big,
}: {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'gold' | 'green' | 'red' | 'ghost';
  busy?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  big?: boolean;
}) {
  const bg = { primary: C.dark, gold: C.gold, green: C.green, red: C.red, ghost: 'transparent' }[kind];
  const fg = kind === 'ghost' ? C.ink : '#FFFFFF';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || busy}
      style={({ pressed }) => [
        s.btn,
        big && s.btnBig,
        { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.8 : 1 },
        kind === 'ghost' && { borderWidth: 1, borderColor: C.line },
        style,
      ]}
    >
      {busy ? <ActivityIndicator color={fg} /> : <Text style={[s.btnText, big && s.btnTextBig, { color: fg }]}>{label}</Text>}
    </Pressable>
  );
}

export function Pill({ text, tone = 'grey' }: { text: string; tone?: 'grey' | 'green' | 'red' | 'amber' | 'blue' | 'gold' }) {
  const map = {
    grey: ['#ECE8E1', C.ink2],
    green: [C.greenSoft, C.green],
    red: [C.redSoft, C.red],
    amber: [C.amberSoft, C.amber],
    blue: [C.blueSoft, C.blue],
    gold: [C.goldSoft, C.gold],
  } as const;
  const [bg, fg] = map[tone];
  return (
    <View style={[s.pill, { backgroundColor: bg }]}>
      <Text style={[s.pillText, { color: fg }]}>{text}</Text>
    </View>
  );
}

export function H({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[s.h, style]}>{children}</Text>;
}

export function Muted({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[s.muted, style]}>{children}</Text>;
}

export function ErrorBox({ text, onRetry }: { text: string; onRetry?: () => void }) {
  if (!text) return null;
  return (
    <View style={s.err}>
      <Text style={s.errText}>{text}</Text>
      {onRetry && (
        <Pressable onPress={onRetry}>
          <Text style={s.errRetry}>Try again</Text>
        </Pressable>
      )}
    </View>
  );
}

export function Loading() {
  return (
    <View style={{ padding: 40, alignItems: 'center' }}>
      <ActivityIndicator color={C.gold} size="large" />
    </View>
  );
}

export function fmtDate(d: string) {
  if (!d) return '-';
  const [y, m, day] = d.slice(0, 10).split('-').map(Number);
  if (!y) return d;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${day} ${months[m - 1]} ${y}`;
}

export function fmtTime(t: string) {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  if (isNaN(h)) return t;
  const ap = h >= 12 ? 'PM' : 'AM';
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${ap}`;
}

/** 95 -> "1h 35m" */
export function fmtMins(m?: number | null) {
  if (m == null) return '-';
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
}

const s = StyleSheet.create({
  card: { backgroundColor: C.card, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: C.line, marginBottom: 12 },
  btn: { borderRadius: 12, paddingVertical: 12, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', minHeight: 46 },
  btnBig: { paddingVertical: 18, borderRadius: 16, minHeight: 64 },
  btnText: { fontSize: 15, fontWeight: '700' },
  btnTextBig: { fontSize: 18 },
  pill: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 20, alignSelf: 'flex-start' },
  pillText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.3 },
  h: { fontSize: 17, fontWeight: '800', color: C.ink, marginBottom: 6 },
  muted: { fontSize: 13, color: C.ink2, lineHeight: 19 },
  err: { backgroundColor: C.redSoft, borderRadius: 12, padding: 12, marginBottom: 12 },
  errText: { color: C.red, fontSize: 14, lineHeight: 20 },
  errRetry: { color: C.red, fontWeight: '800', marginTop: 6 },
});
