import { SPEECH_CONFIG } from './config';

export type StopReason = 'manual' | 'silence' | 'max';

export interface LevelFrame {
  /** Smoothed loudness 0..1 (for meters) */
  level: number;
  /** Smoothed per-band amplitudes 0..1 (for waveforms) */
  bars: number[];
  /** True while the current frame counts as speech */
  voiced: boolean;
}

export interface Recording {
  blob: Blob;
  mimeType: string;
  durationMs: number;
  /** Whether any frame crossed the voice threshold. False = nothing worth uploading. */
  heardSpeech: boolean;
  stopReason: StopReason;
}

export interface RecorderOptions {
  barCount?: number;
  silenceMs?: number;
  maxMs?: number;
  onFrame?: (frame: LevelFrame) => void;
  /** Fired once when silence or the time cap ends the recording on its own */
  onAutoStop?: (reason: Exclude<StopReason, 'manual'>) => void;
}

export interface RecorderHandle {
  /** Stops and resolves with the recorded audio. Safe to call more than once. */
  stop: (reason?: StopReason) => Promise<Recording>;
  /** Stops and discards everything. */
  cancel: () => void;
  readonly mimeType: string;
}

export class MicAccessError extends Error {
  readonly reason: 'denied' | 'no-device' | 'unsupported' | 'other';
  constructor(reason: MicAccessError['reason'], message: string) {
    super(message);
    this.reason = reason;
  }
}

const MIME_CANDIDATES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];

function pickMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  return MIME_CANDIDATES.find((t) => MediaRecorder.isTypeSupported(t)) ?? '';
}

/**
 * Opens the mic with noise suppression + echo cancellation, records with
 * MediaRecorder and reports live levels from an AnalyserNode.
 * Auto-stops after `silenceMs` without speech or at `maxMs`.
 */
export async function startRecorder(opts: RecorderOptions = {}): Promise<RecorderHandle> {
  const barCount = opts.barCount ?? 13;
  const silenceMs = opts.silenceMs ?? SPEECH_CONFIG.silenceMs;
  const maxMs = opts.maxMs ?? SPEECH_CONFIG.maxMs;

  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    throw new MicAccessError('unsupported', 'This browser cannot record audio');
  }

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { noiseSuppression: true, echoCancellation: true, autoGainControl: true, channelCount: 1 },
    });
  } catch (err) {
    const name = err instanceof DOMException ? err.name : '';
    if (name === 'NotAllowedError' || name === 'SecurityError') throw new MicAccessError('denied', 'Microphone permission denied');
    if (name === 'NotFoundError' || name === 'OverconstrainedError') throw new MicAccessError('no-device', 'No microphone found');
    throw new MicAccessError('other', err instanceof Error ? err.message : 'Could not open the microphone');
  }

  const mimeType = pickMimeType();
  const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
  const chunks: Blob[] = [];
  recorder.addEventListener('dataavailable', (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  });

  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctor();
  if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 512;
  analyser.smoothingTimeConstant = 0.5;
  ctx.createMediaStreamSource(stream).connect(analyser);

  const freq = new Uint8Array(analyser.frequencyBinCount);
  const time = new Float32Array(analyser.fftSize);
  // Speech energy lives roughly in the lower third of the spectrum.
  const usableBins = Math.floor(analyser.frequencyBinCount * 0.35);
  const perBar = Math.max(1, Math.floor(usableBins / barCount));

  const startedAt = performance.now();
  let lastVoiceAt = startedAt;
  let heardSpeech = false;
  let noiseFloor = -1;
  let level = 0;
  let bars = new Array<number>(barCount).fill(0);
  let finished: Promise<Recording> | null = null;
  let stopReason: StopReason = 'manual';
  let autoStopped = false;

  const tick = () => {
    analyser.getFloatTimeDomainData(time);
    analyser.getByteFrequencyData(freq);
    let sum = 0;
    for (let i = 0; i < time.length; i++) sum += time[i] * time[i];
    const rms = Math.sqrt(sum / time.length);

    // Running noise floor: drops instantly to quieter readings, creeps up slowly.
    noiseFloor = noiseFloor < 0 ? rms : rms < noiseFloor ? rms : noiseFloor + (rms - noiseFloor) * 0.002;
    const voiced = rms > SPEECH_CONFIG.voiceRms && rms > noiseFloor * SPEECH_CONFIG.voiceOverNoise;

    const now = performance.now();
    if (voiced) {
      lastVoiceAt = now;
      heardSpeech = true;
    }

    const loud = Math.min(1, rms * 5);
    level = loud > level ? level + (loud - level) * 0.5 : level + (loud - level) * 0.15;
    bars = bars.map((prev, b) => {
      let acc = 0;
      for (let k = 0; k < perBar; k++) acc += freq[1 + b * perBar + k] ?? 0;
      const v = Math.min(1, acc / perBar / 200);
      return v > prev ? prev + (v - prev) * 0.6 : prev + (v - prev) * 0.2;
    });
    opts.onFrame?.({ level, bars: bars.slice(), voiced });

    if (!autoStopped && now - lastVoiceAt >= silenceMs) autoStop('silence');
  };

  // setInterval rather than requestAnimationFrame so silence detection keeps
  // running if the tab is backgrounded mid-recording.
  const interval = window.setInterval(tick, 1000 / 30);
  const maxTimer = window.setTimeout(() => autoStop('max'), maxMs);

  const release = () => {
    window.clearInterval(interval);
    window.clearTimeout(maxTimer);
    stream.getTracks().forEach((t) => t.stop());
    ctx.close().catch(() => {});
  };

  const stop = (reason: StopReason = 'manual'): Promise<Recording> => {
    if (finished) return finished;
    stopReason = reason;
    finished = new Promise<Recording>((resolve) => {
      const done = () => {
        release();
        const type = recorder.mimeType || mimeType || 'audio/webm';
        resolve({
          blob: new Blob(chunks, { type }),
          mimeType: type,
          durationMs: performance.now() - startedAt,
          heardSpeech,
          stopReason,
        });
      };
      if (recorder.state === 'inactive') done();
      else {
        recorder.addEventListener('stop', done, { once: true });
        recorder.stop();
      }
    });
    return finished;
  };

  function autoStop(reason: Exclude<StopReason, 'manual'>) {
    if (autoStopped || finished) return;
    autoStopped = true;
    stopReason = reason;
    opts.onAutoStop?.(reason);
  }

  recorder.start(250);

  return {
    stop,
    cancel: () => {
      if (!finished) {
        finished = Promise.resolve({ blob: new Blob(), mimeType, durationMs: 0, heardSpeech: false, stopReason: 'manual' });
        if (recorder.state !== 'inactive') recorder.stop();
      }
      release();
    },
    mimeType,
  };
}
