import { useRef, useState } from 'react';
import { Image, KeyboardAvoidingView, ScrollView, StyleSheet, Text, TextInput, TextInputInstance, View } from 'react-native';
import { post, User } from '../api';
import { Btn, C, ErrorBox } from '../ui';

export default function Login({ onLogin }: { onLogin: (u: User) => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const passRef = useRef<TextInputInstance>(null);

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
    // Android draws edge-to-edge (behind the keyboard), so 'padding' is needed there too, or the keyboard hides the password box
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.dark }} behavior="padding">
      <ScrollView contentContainerStyle={st.wrap} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <Image source={require('../../assets/logo.png')} style={st.logo} accessibilityLabel="Elatio logo" />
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
            submitBehavior="submit"
            onSubmitEditing={() => passRef.current?.focus()}
          />
          <Text style={st.label}>Password</Text>
          <TextInput
            ref={passRef}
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
  logo: { width: 110, height: 110, alignSelf: 'center', marginBottom: 14 },
  brand: { fontSize: 22, color: '#F0ECE4', letterSpacing: 6, textAlign: 'center', fontFamily: 'serif', fontWeight: '700' },
  sub: { fontSize: 14, color: '#A8A39A', textAlign: 'center', marginTop: 4, marginBottom: 28 },
  box: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 20 },
  label: { fontSize: 13, fontWeight: '700', color: C.ink2, marginBottom: 6 },
  input: { borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 14, fontSize: 16, color: C.ink, marginBottom: 14, backgroundColor: '#FBFAF7' },
});
