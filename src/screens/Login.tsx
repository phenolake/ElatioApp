import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { post, User } from '../api';
import { Btn, C, ErrorBox } from '../ui';

export default function Login({ onLogin }: { onLogin: (u: User) => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const go = async () => {
    setErr('');
    setBusy(true);
    try {
      const r = await post<{ user: User }>('/api/m/login', { username: username.trim(), password });
      onLogin(r.user);
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.dark }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={st.wrap} keyboardShouldPersistTaps="handled">
        <Text style={st.logo}>E</Text>
        <Text style={st.brand}>ELATIO</Text>
        <Text style={st.sub}>Operations</Text>
        <View style={st.box}>
          <Text style={st.label}>Username</Text>
          <TextInput
            value={username}
            onChangeText={setUsername}
            autoCapitalize="none"
            autoCorrect={false}
            style={st.input}
            placeholder="Same as BuyerJourney"
            placeholderTextColor="#9A948A"
            returnKeyType="next"
          />
          <Text style={st.label}>Password</Text>
          <TextInput
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            style={st.input}
            placeholder="Password"
            placeholderTextColor="#9A948A"
            returnKeyType="go"
            onSubmitEditing={go}
          />
          <ErrorBox text={err} />
          <Btn label="Log in" kind="gold" big onPress={go} busy={busy} disabled={!username || !password} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const st = StyleSheet.create({
  wrap: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  logo: { fontSize: 76, color: C.gold, fontFamily: 'serif', fontWeight: '700', textAlign: 'center' },
  brand: { fontSize: 22, color: '#F0ECE4', letterSpacing: 6, textAlign: 'center', fontFamily: 'serif', fontWeight: '700' },
  sub: { fontSize: 14, color: '#A8A39A', textAlign: 'center', marginTop: 4, marginBottom: 28 },
  box: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 20 },
  label: { fontSize: 13, fontWeight: '700', color: C.ink2, marginBottom: 6 },
  input: { borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 14, fontSize: 16, color: C.ink, marginBottom: 14, backgroundColor: '#FBFAF7' },
});
