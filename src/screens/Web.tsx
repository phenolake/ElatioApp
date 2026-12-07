// The complete BuyerJourney website inside the app (for the Head / Admin).
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Linking, StyleSheet, Text, ToastAndroid, View } from 'react-native';
import { WebView, WebViewNavigation } from 'react-native-webview';
import type { WebViewErrorEvent, WebViewProgressEvent } from 'react-native-webview/lib/WebViewTypes';
import { BASE } from '../api';
import { Btn, C } from '../ui';

const INSIDE_HOSTS = ['workflowcloud.in'];

function isInside(url: string) {
  const m = /^https?:\/\/([^/:?#]+)/i.exec(url);
  if (!m) return false;
  const host = m[1].toLowerCase();
  return INSIDE_HOSTS.some((h) => host === h || host.endsWith('.' + h));
}

export default function Web({ onExit }: { onExit: () => void }) {
  const web = useRef<{ goBack(): void } | null>(null);
  const canGoBack = useRef(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [key, setKey] = useState(0);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (canGoBack.current && !error) {
        web.current?.goBack();
      } else {
        onExit();
      }
      return true;
    });
    return () => sub.remove();
  }, [error, onExit]);

  const onNav = useCallback((nav: WebViewNavigation) => {
    canGoBack.current = nav.canGoBack;
  }, []);

  const onShouldStart = useCallback((req: { url: string }) => {
    const url = req.url;
    if (url.startsWith('about:') || url.startsWith('data:') || url.startsWith('blob:')) return true;
    if (isInside(url)) return true;
    Linking.openURL(url.startsWith('intent:') ? url.replace(/^intent:/, 'https:').split('#Intent')[0] : url).catch(() =>
      ToastAndroid.show("Can't open this link on this phone", ToastAndroid.SHORT),
    );
    return false;
  }, []);

  if (error) {
    return (
      <View style={st.center}>
        <Text style={st.title}>Can't reach BuyerJourney</Text>
        <Text style={st.msg}>{error}</Text>
        <Btn label="Try again" kind="gold" onPress={() => { setError(''); setKey((k) => k + 1); }} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      {progress > 0 && progress < 1 && (
        <View style={st.track}>
          <View style={[st.bar, { width: `${Math.round(progress * 100)}%` }]} />
        </View>
      )}
      <WebView
        key={key}
        ref={web as any}
        source={{ uri: BASE + '/' }}
        style={{ flex: 1 }}
        originWhitelist={['*']}
        javaScriptEnabled
        domStorageEnabled
        sharedCookiesEnabled
        thirdPartyCookiesEnabled
        cacheEnabled
        allowFileAccess
        setSupportMultipleWindows={false}
        textZoom={100}
        applicationNameForUserAgent="ElatioApp/1.1"
        onShouldStartLoadWithRequest={onShouldStart}
        onNavigationStateChange={onNav}
        onLoadProgress={(e: WebViewProgressEvent) => setProgress(e.nativeEvent.progress)}
        onError={(e: WebViewErrorEvent): void => {
          setError(/INTERNET|NAME_NOT_RESOLVED|DISCONNECTED|TIMED_OUT/i.test(e.nativeEvent.description) ? 'Check that this phone has internet, then try again.' : e.nativeEvent.description || 'The page did not load.');
        }}
        onRenderProcessGone={() => setKey((k) => k + 1)}
      />
    </View>
  );
}

const st = StyleSheet.create({
  track: { height: 3, backgroundColor: C.line },
  bar: { height: 3, backgroundColor: C.gold },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, backgroundColor: C.bg, gap: 10 },
  title: { fontSize: 20, color: C.ink, fontWeight: '700' },
  msg: { fontSize: 15, color: C.ink2, textAlign: 'center' },
});
