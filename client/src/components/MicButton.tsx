import { Icon } from './Icon';
import { useMicLevel, type MicLevels } from '../hooks/useMicLevel';

/* ------------------------------------------------------------------ */
/* LiveWaveform: row of bars driven by mic levels                      */
/* ------------------------------------------------------------------ */

interface LiveWaveformProps {
  bars: number[];
  /** Heights (0..1) to show when there is no live signal */
  rest?: number[];
  className?: string;
  barClassName?: (index: number) => string;
  /** Minimum visible bar height as a fraction of the container */
  floor?: number;
}

const alternating = (i: number) => (i % 2 === 0 ? 'bg-secondary' : 'bg-primary-container');

export function LiveWaveform({ bars, rest, className = '', barClassName = alternating, floor = 0.18 }: LiveWaveformProps) {
  const live = bars.some((b) => b > 0);
  const values = live || !rest ? bars : rest;
  return (
    <div className={`flex items-center justify-between gap-1 ${className}`} aria-hidden="true">
      {values.map((v, i) => (
        <div
          key={i}
          className={`flex-1 rounded-full transition-[height] duration-75 ${barClassName(i)}`}
          style={{ height: `${Math.max(floor, Math.min(1, v)) * 100}%` }}
        />
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* MicLevelMeter: signal-strength style input meter                    */
/* ------------------------------------------------------------------ */

interface MicLevelMeterProps {
  level: number;
  segments?: number;
  className?: string;
}

export function MicLevelMeter({ level, segments = 4, className = '' }: MicLevelMeterProps) {
  const lit = Math.round(Math.min(1, level * 1.4) * segments);
  return (
    <div
      className={`flex items-end gap-0.5 h-3 ${className}`}
      role="meter"
      aria-label="Mic level"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(level * 100)}
    >
      {Array.from({ length: segments }, (_, i) => (
        <div
          key={i}
          className={`w-1 rounded-full transition-colors duration-100 ${i < lit ? 'bg-tertiary' : 'bg-tertiary-fixed-dim'}`}
          style={{ height: `${((i + 1) / segments) * 100}%` }}
        />
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* MicButton: the 96px signature voice control                         */
/* ------------------------------------------------------------------ */

export interface MicButtonProps {
  listening: boolean;
  onPress?: () => void;
  ariaLabel: string;
  /**
   * solid    – marigold fill, white icon (Camera, Speak, Preview, Voice edit)
   * soft     – marigold fill, brown icon (Welcome)
   * gradient – saffron gradient with breathing pulse-ring (My Shop, Published)
   */
  variant?: 'solid' | 'soft' | 'gradient';
  /** Decorative halo: three concentric rings (Welcome/Speak) or a single ping ring */
  halo?: 'rings' | 'ping' | 'none';
  /** Small label under the icon while idle, e.g. "SPEAK" */
  caption?: string;
  iconClassName?: string;
  /** Pass levels from a parent that already owns the mic; otherwise the button opens it itself. */
  levels?: MicLevels;
  showWaveform?: boolean;
  showMeter?: boolean;
  /** Size/colour of the outer ping ring when halo="ping" */
  pingClassName?: string;
  className?: string;
}

const pick = (bars: number[], n: number) =>
  bars.length <= n ? bars : Array.from({ length: n }, (_, i) => bars[Math.floor(((i + 0.5) * bars.length) / n)]);

const variantClasses: Record<NonNullable<MicButtonProps['variant']>, string> = {
  solid: 'bg-primary-container text-on-primary shadow-[0_10px_24px_rgba(242,153,74,0.45)]',
  soft: 'bg-primary-container text-on-primary-container shadow-xl',
  gradient:
    'bg-gradient-to-tr from-primary via-primary-container to-primary-fixed-dim text-on-primary shadow-[0_10px_28px_rgba(242,153,74,0.45)] hover:shadow-[0_12px_32px_rgba(242,153,74,0.6)] animate-pulse-ring',
};

export function MicButton({
  listening,
  onPress,
  ariaLabel,
  variant = 'solid',
  halo = 'ping',
  caption,
  iconClassName = 'text-[42px]',
  levels,
  showWaveform = true,
  showMeter = true,
  pingClassName = 'w-28 h-28 bg-primary-container/20',
  className = '',
}: MicButtonProps) {
  const own = useMicLevel(listening && !levels, 5);
  const { level, bars } = levels ?? own;
  const waveBars = pick(bars, 5);
  const waveColor = variant === 'soft' ? 'bg-on-primary-container' : 'bg-on-primary';

  return (
    <div className={`relative flex items-center justify-center w-24 h-24 ${className}`}>
      {halo === 'rings' && (
        <>
          <div
            className="absolute w-36 h-36 rounded-full bg-primary-container/20 animate-ping pointer-events-none"
            style={{ animationDuration: '2.5s' }}
          />
          <div className="absolute w-32 h-32 rounded-full bg-primary-container/30 pointer-events-none" />
          <div className="absolute w-28 h-28 rounded-full bg-primary-container/40 pointer-events-none" />
        </>
      )}
      {halo === 'ping' && (
        <>
          <div className={`absolute rounded-full animate-ping pointer-events-none ${pingClassName}`} />
          <div className="absolute w-24 h-24 rounded-full bg-primary-container/30 pointer-events-none" />
        </>
      )}

      {/* Voice-reactive ring: grows with the live input level */}
      {listening && (
        <div
          className="absolute w-24 h-24 rounded-full bg-primary-container/25 ring-2 ring-primary-container/40 pointer-events-none transition-transform duration-75 ease-out"
          style={{ transform: `scale(${1 + Math.min(1, level) * 0.6})` }}
        />
      )}

      <button
        type="button"
        aria-label={caption ? `${caption} — ${ariaLabel}` : ariaLabel}
        aria-pressed={listening}
        onClick={onPress}
        className={`relative z-10 w-24 h-24 rounded-full flex flex-col items-center justify-center active:scale-95 transition-transform duration-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-secondary/50 ${variantClasses[variant]}`}
      >
        <Icon name="mic" fill className={`${iconClassName} leading-none`} />
        {listening && showWaveform ? (
          <span className="flex items-center gap-[3px] h-4 mt-0.5" aria-hidden="true">
            {waveBars.map((v, i) => (
              <span
                key={i}
                className={`w-1 rounded-full transition-[height] duration-75 ${waveColor}`}
                style={{ height: `${Math.max(0.25, v) * 100}%` }}
              />
            ))}
          </span>
        ) : (
          caption && (
            <span className="font-label-english-secondary text-[11px] font-bold text-on-primary-container -mt-1">{caption}</span>
          )
        )}
      </button>

      {listening && showMeter && (
        <div className="absolute left-full ml-9 top-1/2 -translate-y-1/2 z-20 flex flex-col items-center gap-1 px-2 py-1.5 rounded-full bg-surface-container-lowest/90 shadow-sm pointer-events-none">
          <MicLevelMeter level={level} />
        </div>
      )}
    </div>
  );
}
