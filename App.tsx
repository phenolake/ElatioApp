// Elatio — Operations app on the BuyerJourney database.
// Screens: Daily Attendance, Daily Photo, Day Tracker, Task Manager (+ Team and full website for the Head).
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Image, Pressable, StyleSheet, Text, ToastAndroid, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { get, LoginRequired, Me, setLoginRequiredHandler, User } from './src/api';
import Attendance from './src/screens/Attendance';
import { StampHost } from './src/stamp';
import Cashbook from './src/screens/Cashbook';
import Home, { Route } from './src/screens/Home';
import Login from './src/screens/Login';
import Photos from './src/screens/Photos';
import Tasks from './src/screens/Tasks';
import Team from './src/screens/Team';
import Tracker from './src/screens/Tracker';
import Web from './src/screens/Web';
import { Btn, C, Loading } from './src/ui';

SplashScreen.preventAutoHideAsync().catch(() => {});

type Screen = { route: Route | 'home'; user?: string };

const TITLES: Record<string, string> = {
  attendance: 'Daily Attendance',
  photos: 'Daily Photo',
  tracker: 'Day Tracker',
  tasks: 'Task Manager',
  team: 'Team Today',
  team_tasks: 'Team Tasks',
  web: 'BuyerJourney',
  payment: 'Supervisor Payment',
};

function Main() {
  const insets = useSafeAreaInsets();
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  const [startErr, setStartErr] = useState('');
  const [stack, setStack] = useState<Screen[]>([{ route: 'home' }]);
  const [homeKey, setHomeKey] = useState(0);
  const lastBack = useRef(0);

  const check = useCallback(async () => {
    setStartErr('');
    setChecking(true);
    try {
      const me = await get<Me>('/api/m/me');
      setUser(me.user);
    } catch (e: any) {
      if (!(e instanceof LoginRequired)) setStartErr(e.message);
      else setUser(null);
    } finally {
      setChecking(false);
      SplashScreen.hideAsync().catch(() => {});
    }
  }, []);

  useEffect(() => {
    setLoginRequiredHandler(() => {
      setUser(null);
      setStack([{ route: 'home' }]);
    });
    check();
  }, [check]);

  const here = stack[stack.length - 1];
  const push = (s: Screen) => setStack((st) => [...st, s]);
  const back = useCallback(() => {
    setStack((st) => {
      if (st.length <= 1) return st;
      const next = st.slice(0, -1);
      if (next.length === 1) setHomeKey((k) => k + 1); // refresh the home tiles
      return next;
    });
  }, []);

  useEffect(() => {
    if (here.route === 'web') return; // the website handles its own back button
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (stack.length > 1) {
        back();
        return true;
      }
      const now = Date.now();
      if (now - lastBack.current < 2000) return false;
      lastBack.current = now;
      ToastAndroid.show('Press back again to close Elatio', ToastAndroid.SHORT);
      return true;
    });
    return () => sub.remove();
  }, [stack, here.route, back]);

  let body: React.ReactNode;
  if (checking) body = <Loading />;
  else if (startErr && !user)
    body = (
      <View style={st.center}>
        <Image source={require('./assets/logo.png')} style={st.logo} accessibilityLabel="Elatio logo" />
        <Text style={st.errTitle}>Can't reach BuyerJourney</Text>
        <Text style={st.errMsg}>{startErr}</Text>
        <Btn label="Try again" kind="gold" onPress={check} />
      </View>
    );
  else if (!user) body = <Login onLogin={(u) => { setUser(u); setStack([{ route: 'home' }]); }} />;
  else if (here.route === 'home') body = <Home key={homeKey} go={(r) => push({ route: r })} onLogout={() => { setUser(null); setStack([{ route: 'home' }]); }} />;
  else if (here.route === 'attendance') body = <Attendance viewUser={here.user} />;
  else if (here.route === 'photos') body = <Photos viewUser={here.user} />;
  else if (here.route === 'tracker') body = <Tracker viewUser={here.user} />;
  else if (here.route === 'tasks') body = <Tasks />;
  else if (here.route === 'team_tasks') body = <Tasks team />;
  else if (here.route === 'team') body = <Team open={(route, u) => push({ route, user: u })} />;
  else if (here.route === 'web') body = <Web onExit={back} />;
  else if (here.route === 'payment') body = <Cashbook />;

  const showBar = !!user && here.route !== 'home';
  const dark = !user && !checking;

  return (
    <View style={[st.root, { paddingTop: insets.top, paddingBottom: insets.bottom, backgroundColor: dark || showBar || checking ? C.dark : C.bg }]}>
      <StatusBar style={dark || showBar || checking ? 'light' : 'dark'} />
      {showBar && (
        <View style={st.bar}>
          <Pressable onPress={back} hitSlop={14} style={st.backBtn}>
            <Text style={st.backText}>‹</Text>
          </Pressable>
          <Text style={st.title} numberOfLines={1}>
            {TITLES[here.route]}
            {here.user ? ` · ${here.user}` : ''}
          </Text>
        </View>
      )}
      <View style={{ flex: 1, backgroundColor: C.bg }}>{body}</View>
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <Main />
      <StampHost />
    </SafeAreaProvider>
  );
}

const st = StyleSheet.create({
  root: { flex: 1 },
  bar: { height: 54, flexDirection: 'row', alignItems: 'center', backgroundColor: C.dark, paddingHorizontal: 8 },
  backBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  backText: { color: '#F0ECE4', fontSize: 34, marginTop: -4 },
  title: { color: '#F0ECE4', fontSize: 18, fontWeight: '700', flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 10 },
  logo: { width: 90, height: 90, marginBottom: 12 },
  errTitle: { fontSize: 20, fontWeight: '700', color: C.ink },
  errMsg: { fontSize: 15, color: C.ink2, textAlign: 'center', marginBottom: 8 },
});
