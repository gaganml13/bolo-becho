import { useCallback, useEffect, useState } from 'react';

/**
 * Speaks `text` with the browser's speechSynthesis and resolves when it ends.
 * Picks a voice for `lang` if the device has one; never rejects, and resolves
 * after an estimated duration if the engine never fires "end" (a known Chrome
 * quirk) or speech is unavailable.
 */
export function speakText(text: string, lang = 'hi-IN'): Promise<void> {
  return new Promise((resolve) => {
    const estimateMs = 1200 + text.length * 90;
    const synth = window.speechSynthesis;
    if (!synth) {
      window.setTimeout(resolve, Math.min(estimateMs, 4000));
      return;
    }
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    u.rate = 0.9;
    const base = lang.split('-')[0].toLowerCase();
    const voice =
      synth.getVoices().find((v) => v.lang.replace('_', '-').toLowerCase() === lang.toLowerCase()) ??
      synth.getVoices().find((v) => v.lang.toLowerCase().startsWith(base));
    if (voice) u.voice = voice;

    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(guard);
      resolve();
    };
    const guard = window.setTimeout(done, Math.min(estimateMs * 1.5, 12_000));
    u.onend = done;
    u.onerror = done;
    synth.speak(u);
  });
}

/** Text-to-speech for the "सुनिए / Listen" buttons. */
export function useSpeech(defaultLang = 'hi-IN') {
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => () => window.speechSynthesis?.cancel(), []);

  const speak = useCallback(
    async (text: string, lang: string = defaultLang) => {
      setSpeaking(true);
      await speakText(text, lang);
      setSpeaking(false);
    },
    [defaultLang],
  );

  const stop = useCallback(() => {
    window.speechSynthesis?.cancel();
    setSpeaking(false);
  }, []);

  return { speak, stop, speaking };
}
