import { useCallback, useEffect, useRef, useState } from 'react';
import type { Language } from '../data/mock';
import type { MicLevels } from './useMicLevel';
import { speakText } from './useSpeech';
import { SPEECH_CONFIG } from '../speech/config';
import { MicAccessError, startRecorder, type RecorderHandle, type StopReason } from '../speech/recorder';
import { browserSttSupported, BrowserSttError, startBrowserStt, type BrowserSttSession } from '../speech/browserStt';
import { getSttProvider, resetSttProvider, SttRequestError, transcribeOnServer } from '../speech/serverStt';
import { toWav16k } from '../speech/wav';
import { assessQuality, type QualityIssue } from '../speech/quality';
import type { SttProvider, SttResult } from '../speech/types';

export type VoicePhase = 'idle' | 'starting' | 'listening' | 'transcribing' | 'reprompting' | 'done' | 'error';

export type VoiceErrorCode =
  | 'mic_denied'
  | 'mic_unavailable'
  | 'unsupported'
  | 'offline'
  | 'server'
  | 'rate_limited'
  | 'low_quality';

export interface VoiceError {
  code: VoiceErrorCode;
  message: string;
}

export interface VoiceCaptureOptions {
  onResult?: (result: SttResult) => void;
  /**
   * When given, a recording made without network (or whose upload fails for lack of network) is
   * handed over as 16 kHz WAV instead of failing, so the page can queue it for later.
   */
  onOfflineRecording?: (wav: Blob) => void;
  barCount?: number;
  silenceMs?: number;
  maxMs?: number;
  minConfidence?: number;
  minChars?: number;
  maxRetries?: number;
}

const idleLevels = (n: number): MicLevels => ({ level: 0, bars: new Array(n).fill(0), source: 'idle', error: null });

/**
 * Voice capture pipeline:
 *   tap → record (MediaRecorder, NS + AEC) with live levels → auto-stop on 5 s silence / 60 s
 *   → Sarvam via POST /api/stt (or browser SpeechRecognition when the server has no key)
 *   → if the transcript is too short or confidence < 0.6: speak the localised re-prompt and listen again.
 */
export function useVoiceCapture(language: Language, options: VoiceCaptureOptions = {}) {
  const {
    barCount = 13,
    silenceMs = SPEECH_CONFIG.silenceMs,
    maxMs = SPEECH_CONFIG.maxMs,
    minConfidence = SPEECH_CONFIG.minConfidence,
    minChars = SPEECH_CONFIG.minChars,
    maxRetries = SPEECH_CONFIG.maxRetries,
  } = options;

  const [phase, setPhase] = useState<VoicePhase>('idle');
  const [levels, setLevels] = useState<MicLevels>(() => idleLevels(barCount));
  const [result, setResult] = useState<SttResult | null>(null);
  const [interim, setInterim] = useState('');
  const [issue, setIssue] = useState<QualityIssue>(null);
  const [error, setError] = useState<VoiceError | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [provider, setProvider] = useState<SttProvider | null>(null);
  const [stopReason, setStopReason] = useState<StopReason | null>(null);

  const session = useRef(0);
  const active = useRef<{ finish: (reason: StopReason) => void; cancel: () => void } | null>(null);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const onResultRef = useRef(options.onResult);
  onResultRef.current = options.onResult;
  const onOfflineRef = useRef(options.onOfflineRecording);
  onOfflineRef.current = options.onOfflineRecording;
  const [offline, setOffline] = useState(false);
  const langRef = useRef(language);
  langRef.current = language;

  const fail = useCallback(
    (code: VoiceErrorCode, message: string) => {
      setError({ code, message });
      setPhase('error');
      setLevels(idleLevels(barCount));
    },
    [barCount],
  );

  const run = useCallback(
    async (attemptNo: number, fallbackRetried = false): Promise<void> => {
      const id = ++session.current;
      const alive = () => id === session.current;
      const lang = langRef.current;

      setPhase('starting');
      setError(null);
      setInterim('');
      setStopReason(null);
      setAttempt(attemptNo);

      // No network: just record; the page queues the audio and it is transcribed on reconnect.
      const offlineMode = !navigator.onLine && Boolean(onOfflineRef.current);
      setOffline(offlineMode);
      const prov = offlineMode ? 'sarvam' : await getSttProvider();
      if (!alive()) return;
      setProvider(prov);
      if (!offlineMode && prov === 'browser' && !browserSttSupported()) {
        fail('unsupported', 'इस ब्राउज़र में आवाज़ पहचान उपलब्ध नहीं है (Speech recognition not supported here)');
        return;
      }

      let handle: RecorderHandle;
      let browser: BrowserSttSession | null = null;
      let finishing = false;
      const abort = new AbortController();

      const finish = async (reason: StopReason) => {
        if (finishing || !alive()) return;
        finishing = true;
        setStopReason(reason);
        setPhase('transcribing');
        setLevels(idleLevels(barCount));
        const rec = await handle.stop(reason);

        const handOver = async () => {
          const wav = await toWav16k(rec.blob);
          if (!alive()) return;
          setOffline(true);
          setIssue(null);
          setPhase('done');
          onOfflineRef.current?.(wav);
        };
        if (offlineMode && rec.heardSpeech) {
          browser?.abort();
          await handOver();
          return;
        }

        let res: SttResult;
        try {
          if (!rec.heardSpeech) {
            // Nothing crossed the voice threshold. Skip the API call, and ignore anything the
            // browser engine "heard" in silence (Chrome can hallucinate a word from noise).
            browser?.abort();
            res = { text: '', confidence: null, language: null, provider: prov };
          } else if (browser) {
            const r = await browser.stop();
            res = { text: r.text, confidence: r.confidence, language: lang.bcp47, provider: 'browser' };
          } else {
            res = await transcribeOnServer(await toWav16k(rec.blob), abort.signal);
          }
        } catch (err) {
          if (!alive()) return;
          if (err instanceof SttRequestError && err.code === 'stt_unconfigured' && !fallbackRetried) {
            // Key was removed after the page loaded: switch to the browser engine and listen again.
            resetSttProvider('browser');
            void run(attemptNo, true);
            return;
          }
          const noNetwork =
            (err instanceof SttRequestError && err.code === 'offline') || (err instanceof BrowserSttError && err.code === 'network');
          if (noNetwork && onOfflineRef.current && rec.heardSpeech) {
            await handOver(); // the connection dropped mid-way: keep the recording
            return;
          }
          if (err instanceof SttRequestError) {
            if (err.code === 'offline') fail('offline', 'नेट नहीं है, फिर से कोशिश करें (No connection)');
            else if (err.status === 429) fail('rate_limited', 'अभी बहुत अनुरोध हैं, थोड़ी देर में बोलें (Too many requests)');
            else fail('server', 'आवाज़ समझ नहीं पाए, फिर से बोलें (Could not transcribe)');
          } else if (err instanceof BrowserSttError) {
            fail(err.code === 'denied' ? 'mic_denied' : err.code === 'network' ? 'offline' : 'unsupported', err.message);
          } else {
            fail('server', err instanceof Error ? err.message : 'Transcription failed');
          }
          return;
        }
        if (!alive()) return;

        const problem = assessQuality(res, minConfidence, minChars);
        if (problem) {
          setIssue(problem);
          if (attemptNo < maxRetries) {
            setPhase('reprompting');
            await speakText(lang.reprompt, lang.ttsLang);
            if (alive()) void run(attemptNo + 1);
          } else {
            fail('low_quality', lang.reprompt);
          }
          return;
        }

        setIssue(null);
        setResult(res);
        setPhase('done');
        onResultRef.current?.(res);
      };

      try {
        handle = await startRecorder({
          barCount,
          silenceMs,
          maxMs,
          onFrame: (f) => {
            if (alive()) setLevels({ level: f.level, bars: f.bars, source: 'mic', error: null });
          },
          onAutoStop: (reason) => void finish(reason),
        });
      } catch (err) {
        if (!alive()) return;
        if (err instanceof MicAccessError) {
          if (err.reason === 'denied') fail('mic_denied', 'माइक की अनुमति दें (Allow microphone access)');
          else if (err.reason === 'unsupported') fail('unsupported', err.message);
          else fail('mic_unavailable', 'माइक नहीं मिला (No microphone found)');
        } else fail('mic_unavailable', 'माइक चालू नहीं हो सका (Could not start the microphone)');
        return;
      }
      if (!alive()) {
        handle.cancel();
        return;
      }

      if (prov === 'browser' && !offlineMode) {
        try {
          browser = startBrowserStt(lang.speechRecognitionLang, (t) => alive() && setInterim(t));
        } catch (err) {
          handle.cancel();
          fail('unsupported', err instanceof Error ? err.message : 'Speech recognition unavailable');
          return;
        }
      }

      active.current = {
        finish: (reason) => void finish(reason),
        cancel: () => {
          abort.abort();
          handle.cancel();
          browser?.abort();
        },
      };
      setPhase('listening');
    },
    [barCount, silenceMs, maxMs, minConfidence, minChars, maxRetries, fail],
  );

  const busy = (p: VoicePhase) => p === 'starting' || p === 'listening' || p === 'transcribing' || p === 'reprompting';

  /** Begin a fresh capture (no-op while one is in progress). */
  const start = useCallback(() => {
    if (busy(phaseRef.current)) return;
    setResult(null);
    setIssue(null);
    void run(0);
  }, [run]);

  /** Stop recording now and transcribe what was said. */
  const stop = useCallback(() => {
    if (phaseRef.current === 'listening') active.current?.finish('manual');
  }, []);

  /** Abandon everything (recording, upload, re-prompt) and go idle. */
  const cancel = useCallback(() => {
    session.current++;
    active.current?.cancel();
    active.current = null;
    window.speechSynthesis?.cancel();
    setLevels(idleLevels(barCount));
    phaseRef.current = 'idle'; // so an immediate start() isn't blocked by the stale phase
    setPhase('idle');
  }, [barCount]);

  /** Cancel whatever is happening and listen again from attempt 0. */
  const restart = useCallback(() => {
    cancel();
    start();
  }, [cancel, start]);

  /** Tap behaviour for the mic button. */
  const toggle = useCallback(() => {
    const p = phaseRef.current;
    if (p === 'listening') stop();
    else if (p === 'reprompting' || p === 'starting') cancel();
    else if (p !== 'transcribing') start();
  }, [start, stop, cancel]);

  useEffect(
    () => () => {
      session.current++;
      active.current?.cancel();
      window.speechSynthesis?.cancel();
    },
    [],
  );

  return {
    phase,
    listening: phase === 'listening',
    levels,
    result,
    interim,
    issue,
    error,
    attempt,
    provider,
    stopReason,
    /** The last capture was recorded without network and handed to onOfflineRecording */
    offline,
    /** The localised "too noisy, speak again" line, shown while re-prompting */
    reprompt: phase === 'reprompting' || error?.code === 'low_quality' ? language.reprompt : null,
    start,
    stop,
    cancel,
    restart,
    toggle,
  };
}
