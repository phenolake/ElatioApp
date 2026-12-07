// Elatio — Android app for the BuyerJourney operations team dashboard.
// It shows https://buyerjourney.workflowcloud.in inside the app, keeps the team signed in,
// and opens phone, WhatsApp, email and map links in their own apps.
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Linking, Pressable, StyleSheet, Text, ToastAndroid, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView, WebViewNavigation } from 'react-native-webview';
import type { WebViewErrorEvent, WebViewHttpErrorEvent, WebViewProgressEvent } from 'react-native-webview/lib/WebViewTypes';

SplashScreen.preventAutoHideAsync().catch(() => {});

const START_URL = 'https://buyerjourney.workflowcloud.in/';
// Pages on these sites stay inside the app; any other website opens in the phone's browser.
const INSIDE_HOSTS = ['workflowcloud.in'];

const C = { bg: '#1C1C1E', gold: '#C9A25A', text: '#F0ECE4', text2: '#A8A39A' };

function isInside(url: string) {
  const m = /^https?:\/\/([^/:?#]+)/i.exec(url);
  if (!m) return false;
  const host = m[1].toLowerCase();
  return INSIDE_HOSTS.some((h) => host === h || host.endsWith('.' + h));
}

function Main() {
  const insets = useSafeAreaInsets();
  const web = useRef<{ goBack(): void } | null>(null);
  const canGoBack = useRef(false);
  const lastBack = useRef(0);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [key, setKey] = useState(0);

  // Android back button: go back a page; on the first page, press twice to leave.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (canGoBack.current && !error) {
        web.current?.goBack();
        return true;
      }
      const now = Date.now();
      if (now - lastBack.current < 2000) return false;
      lastBack.current = now;
      ToastAndroid.show('Press back again to close Elatio', ToastAndroid.SHORT);
      return true;
    });
    return () => sub.remove();
  }, [error]);

  const onNav = useCallback((nav: WebViewNavigation) => {
    canGoBack.current = nav.canGoBack;
  }, []);

  // tel:, whatsapp:, mailto:, maps, PDFs on other sites… open outside the app.
  const onShouldStart = useCallback((req: { url: string }) => {
    const url = req.url;
    if (url.startsWith('about:') || url.startsWith('data:') || url.startsWith('blob:')) return true;
    if (isInside(url)) return true;
    Linking.openURL(url.startsWith('intent:') ? url.replace(/^intent:/, 'https:').split('#Intent')[0] : url).catch(() =>
      ToastAndroid.show("Can't open this link on this phone", ToastAndroid.SHORT),
    );
    return false;
  }, []);

  const retry = () => {
    setError('');
    setProgress(0);
    setKey((k) => k + 1);
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <StatusBar style="light" />
      {progress > 0 && progress < 1 && !error && (
        <View style={styles.barTrack}>
          <View style={[styles.bar, { width: `${Math.round(progress * 100)}%` }]} />
        </View>
      )}
      {error ? (
        <View style={styles.center}>
          <Text style={styles.logo}>E</Text>
          <Text style={styles.title}>Can't reach BuyerJourney</Text>
          <Text style={styles.msg}>{error}</Text>
          <Pressable onPress={retry} style={({ pressed }) => [styles.btn, pressed && { opacity: 0.7 }]}>
            <Text style={styles.btnText}>Try again</Text>
          </Pressable>
        </View>
      ) : (
        <WebView
          key={key}
          ref={web as any}
          source={{ uri: START_URL }}
          style={styles.web}
          originWhitelist={['*']}
          javaScriptEnabled
          domStorageEnabled
          sharedCookiesEnabled
          thirdPartyCookiesEnabled
          cacheEnabled
          allowFileAccess
          allowsBackForwardNavigationGestures
          setSupportMultipleWindows={false}
          mediaPlaybackRequiresUserAction={false}
          pullToRefreshEnabled
          textZoom={100}
          applicationNameForUserAgent="ElatioApp/1.0"
          onShouldStartLoadWithRequest={onShouldStart}
          onNavigationStateChange={onNav}
          onLoadProgress={(e: WebViewProgressEvent) => setProgress(e.nativeEvent.progress)}
          onLoadEnd={() => SplashScreen.hideAsync().catch(() => {})}
          onError={(e: WebViewErrorEvent): void => {
            SplashScreen.hideAsync().catch(() => {});
            setError(
              /INTERNET|NAME_NOT_RESOLVED|DISCONNECTED|TIMED_OUT/i.test(e.nativeEvent.description)
                ? 'Check that this phone has internet (mobile data or Wi-Fi), then try again.'
                : e.nativeEvent.description || 'The page did not load.',
            );
          }}
          onHttpError={(e: WebViewHttpErrorEvent): void => {
            if (e.nativeEvent.statusCode >= 500 && e.nativeEvent.url.replace(/\/$/, '') === START_URL.replace(/\/$/, ''))
              setError(`The server answered with an error (${e.nativeEvent.statusCode}). Try again in a minute.`);
          }}
          onRenderProcessGone={() => retry()}
          renderLoading={() => (
            <View style={[StyleSheet.absoluteFill, styles.center]}>
              <ActivityIndicator color={C.gold} size="large" />
            </View>
          )}
          startInLoadingState
        />
      )}
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <Main />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  web: { flex: 1, backgroundColor: '#FFFFFF' },
  barTrack: { height: 3, backgroundColor: C.bg },
  bar: { height: 3, backgroundColor: C.gold },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, backgroundColor: C.bg },
  logo: { fontSize: 72, color: C.gold, fontFamily: 'serif', fontWeight: '700', marginBottom: 12 },
  title: { fontSize: 20, color: C.text, fontWeight: '600', marginBottom: 8, textAlign: 'center' },
  msg: { fontSize: 15, color: C.text2, textAlign: 'center', lineHeight: 22, marginBottom: 24 },
  btn: { backgroundColor: C.gold, paddingHorizontal: 28, paddingVertical: 12, borderRadius: 24 },
  btnText: { color: C.bg, fontSize: 16, fontWeight: '700' },
});
