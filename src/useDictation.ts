// Speak-to-text with the phone's own (Google) speech service.
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { useEffect, useRef, useState } from 'react';

export type Lang = 'en-IN' | 'hi-IN';

/** Adds what the person says after `text`. Speaking again adds more. */
export function useDictation(text: string, setText: (t: string) => void, onError: (msg: string) => void) {
  const [lang, setLang] = useState<Lang | null>(null); // the language being listened to
  const before = useRef('');
  const starting = useRef(false);

  useSpeechRecognitionEvent('result', (e) => {
    const said = (e.results[0]?.transcript || '').trim();
    if (!said) return;
    const all = before.current ? `${before.current} ${said}` : said;
    setText(all);
    if (e.isFinal) before.current = all;
  });
  useSpeechRecognitionEvent('end', () => setLang(null));
  useSpeechRecognitionEvent('error', (e) => {
    setLang(null);
    if (e.error === 'aborted') return;
    onError(
      e.error === 'no-speech' || e.error === 'speech-timeout' ? 'Nothing was heard. Tap the mic and speak again.'
        : e.error === 'network' ? 'Speak to text needs internet. Try again or type it.'
        : e.error === 'not-allowed' ? 'Microphone permission is needed. Allow it in phone Settings → Apps → Elatio.'
        : e.error === 'language-not-supported' ? 'This phone does not support this language for speak to text.'
        : 'Speak to text did not work. Try again or type it.',
    );
  });
  useEffect(() => () => ExpoSpeechRecognitionModule.abort(), []);

  const toggle = async (l: Lang) => {
    if (lang) return ExpoSpeechRecognitionModule.stop();
    if (starting.current) return;
    starting.current = true;
    try {
      onError('');
      if (!ExpoSpeechRecognitionModule.isRecognitionAvailable()) return onError('Speak to text is not available. Install or turn on the Google app on this phone.');
      const p = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!p.granted) return onError('Microphone permission is needed. Allow it in phone Settings → Apps → Elatio.');
      before.current = text.trim();
      setLang(l);
      ExpoSpeechRecognitionModule.start({ lang: l, interimResults: true, continuous: false, maxAlternatives: 1 });
    } catch {
      setLang(null);
      onError('Speak to text did not work. Try again or type it.');
    } finally {
      starting.current = false;
    }
  };
  return { lang, toggle };
}
