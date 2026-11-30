import { useEffect, useRef, useState } from 'react';

export interface MicLevels {
  /** Overall loudness, 0..1 (smoothed) */
  level: number;
  /** Per-band amplitudes for a waveform, each 0..1 */
  bars: number[];
  /** Where the numbers come from */
  source: 'idle' | 'mic' | 'simulated';
  /** Set when mic access failed (permission denied, no device, insecure origin) */
  error: string | null;
}

const idle = (count: number): MicLevels => ({
  level: 0,
  bars: Array.from({ length: count }, () => 0),
  source: 'idle',
  error: null,
});

/**
 * Live microphone levels via the Web Audio API.
 *
 * While `active` is true it opens the mic, runs an AnalyserNode and reports a
 * smoothed loudness plus `barCount` frequency bands every animation frame.
 * If the mic is unavailable it falls back to simulated levels so the UI still
 * animates (useful for the static prototype and for desktop browsers).
 */
export function useMicLevel(active: boolean, barCount = 13): MicLevels {
  const [state, setState] = useState<MicLevels>(() => idle(barCount));
  const smoothed = useRef<number[]>([]);

  useEffect(() => {
    if (!active) {
      setState(idle(barCount));
      return;
    }

    let cancelled = false;
    let raf = 0;
    let stream: MediaStream | null = null;
    let ctx: AudioContext | null = null;
    smoothed.current = Array.from({ length: barCount }, () => 0);
    let level = 0;

    const publish = (raw: number[], loud: number, source: MicLevels['source'], error: string | null) => {
      // Ease each bar so the waveform breathes rather than flickers.
      smoothed.current = raw.map((v, i) => {
        const prev = smoothed.current[i] ?? 0;
        return v > prev ? prev + (v - prev) * 0.6 : prev + (v - prev) * 0.18;
      });
      level = loud > level ? level + (loud - level) * 0.5 : level + (loud - level) * 0.12;
      setState({ level, bars: smoothed.current.slice(), source, error });
    };

    const simulate = (error: string | null) => {
      const start = performance.now();
      const tick = (now: number) => {
        if (cancelled) return;
        const t = (now - start) / 1000;
        // Syllable-like envelope: a few overlapping sines with a little noise.
        const env = Math.max(0, 0.45 + 0.35 * Math.sin(t * 5.3) * Math.sin(t * 1.7) + (Math.random() - 0.5) * 0.15);
        const raw = Array.from({ length: barCount }, (_, i) => {
          const shape = 0.55 + 0.45 * Math.sin(i * 1.3 + t * 7);
          return Math.min(1, env * shape + Math.random() * 0.1);
        });
        publish(raw, Math.min(1, env), 'simulated', error);
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    };

    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        simulate('Microphone not supported in this browser');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        ctx = new Ctor();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.6;
        ctx.createMediaStreamSource(stream).connect(analyser);

        const freq = new Uint8Array(analyser.frequencyBinCount);
        const time = new Uint8Array(analyser.fftSize);
        // Speech energy sits roughly in the lower third of the spectrum.
        const usable = Math.floor(analyser.frequencyBinCount * 0.35);
        const perBar = Math.max(1, Math.floor(usable / barCount));

        const tick = () => {
          if (cancelled) return;
          analyser.getByteFrequencyData(freq);
          analyser.getByteTimeDomainData(time);

          let sum = 0;
          for (let i = 0; i < time.length; i++) {
            const v = (time[i] - 128) / 128;
            sum += v * v;
          }
          const rms = Math.sqrt(sum / time.length);
          const loud = Math.min(1, rms * 4); // normal speech ≈ 0.05–0.2 RMS

          const raw = Array.from({ length: barCount }, (_, b) => {
            let acc = 0;
            for (let k = 0; k < perBar; k++) acc += freq[1 + b * perBar + k] ?? 0;
            return Math.min(1, acc / perBar / 200);
          });
          publish(raw, loud, 'mic', null);
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      } catch (err) {
        if (cancelled) return;
        simulate(err instanceof Error ? err.message : 'Microphone unavailable');
      }
    };

    start();

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
      ctx?.close().catch(() => {});
    };
  }, [active, barCount]);

  return state;
}
