// Fallback when the server has no Sarvam key: the browser's own SpeechRecognition
// (Chrome/Edge/Safari; not Firefox). It listens live, alongside the recorder that
// drives the level meter and silence auto-stop.

interface RecognitionAlternative {
  transcript: string;
  confidence: number;
}
interface RecognitionResult {
  isFinal: boolean;
  length: number;
  [i: number]: RecognitionAlternative;
}
interface RecognitionEvent {
  resultIndex: number;
  results: { length: number; [i: number]: RecognitionResult };
}
interface RecognitionErrorEvent {
  error: string;
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: RecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
}
type RecognitionCtor = new () => Recognition;

const getCtor = (): RecognitionCtor | undefined =>
  (window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }).SpeechRecognition ??
  (window as unknown as { webkitSpeechRecognition?: RecognitionCtor }).webkitSpeechRecognition;

export const browserSttSupported = () => Boolean(getCtor());

export class BrowserSttError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export interface BrowserSttSession {
  /** Ends recognition and resolves with everything heard. */
  stop: () => Promise<{ text: string; confidence: number | null }>;
  abort: () => void;
}

export function startBrowserStt(lang: string, onInterim?: (text: string) => void): BrowserSttSession {
  const Ctor = getCtor();
  if (!Ctor) throw new BrowserSttError('unsupported', 'Speech recognition is not available in this browser');

  const finals: RecognitionAlternative[] = [];
  let interim = '';
  let stopping = false;
  let fatal: BrowserSttError | null = null;
  let resolveEnd: (() => void) | null = null;

  const rec = new Ctor();
  rec.lang = lang;
  rec.continuous = true;
  rec.interimResults = true;
  rec.maxAlternatives = 1;

  rec.onresult = (e) => {
    interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) finals.push(r[0]);
      else interim += r[0].transcript;
    }
    onInterim?.([...finals.map((f) => f.transcript), interim].join(' ').replace(/\s+/g, ' ').trim());
  };
  rec.onerror = (e) => {
    // "no-speech" and "aborted" just mean nothing was heard; the quality check handles that.
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
      fatal = new BrowserSttError('denied', 'Speech recognition permission denied');
    } else if (e.error === 'network') {
      fatal = new BrowserSttError('network', 'Speech recognition needs an internet connection');
    } else if (e.error === 'language-not-supported') {
      fatal = new BrowserSttError('language', `This browser cannot recognise ${lang}`);
    }
  };
  rec.onend = () => {
    // Chrome ends continuous sessions on its own after a pause; keep going until we stop.
    if (!stopping && !fatal) {
      try {
        rec.start();
        return;
      } catch {
        /* fall through and finish */
      }
    }
    resolveEnd?.();
  };
  rec.start();

  return {
    stop: () =>
      new Promise((resolve, reject) => {
        stopping = true;
        const finish = () => {
          if (fatal) return reject(fatal);
          // Keep a trailing interim phrase if the engine never finalised it.
          const parts = finals.map((f) => f.transcript);
          if (interim) parts.push(interim);
          // Chrome reports 0 when it has no score; treat that as "unknown", not "zero".
          const scored = finals.filter((f) => f.confidence > 0);
          const confidence = scored.length ? scored.reduce((s, f) => s + f.confidence, 0) / scored.length : null;
          resolve({ text: parts.join(' ').replace(/\s+/g, ' ').trim(), confidence });
        };
        resolveEnd = finish;
        try {
          rec.stop();
        } catch {
          finish();
        }
        // Some engines never fire "end"; don't hang the UI.
        window.setTimeout(finish, 3000);
      }),
    abort: () => {
      stopping = true;
      try {
        rec.abort();
      } catch {
        /* already stopped */
      }
    },
  };
}
