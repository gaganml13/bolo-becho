import { useNavigate } from 'react-router-dom';
import { Icon } from './Icon';
import { images, seller } from '../data/mock';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useSpeech } from '../hooks/useSpeech';

const shell =
  'fixed top-0 inset-x-0 mx-auto max-w-app z-50 bg-surface/90 backdrop-blur-xl shadow-[0_2px_12px_rgba(45,58,140,0.06)] pt-safe';

/** Height of BackHeader; pages pad their <main> with pt-20. */
export function BackHeader({ title, speakText, fallback = '/' }: { title: string; speakText?: string; fallback?: string }) {
  const navigate = useNavigate();
  const { speak, speaking } = useSpeech();

  const goBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) navigate(-1);
    else navigate(fallback);
  };

  return (
    <header className={shell}>
      <div className="h-20 px-margin flex items-center justify-between gap-space-sm">
        <div className="flex items-center gap-space-sm min-w-0">
          <button
            aria-label="Go Back"
            className="w-12 h-12 shrink-0 flex items-center justify-center rounded-xl bg-surface-container-high active:scale-95 text-on-surface"
            onClick={goBack}
            type="button"
          >
            <Icon name="arrow_back" className="text-[28px]" />
          </button>
          <img alt="Bolo Becho Logo" className="h-8 w-auto object-contain" src={images.logo} />
          <h1 className="font-headline-sm text-headline-sm text-on-surface truncate">{title}</h1>
        </div>
        <div className="flex items-center gap-space-sm shrink-0">
          <button
            title="Audio Guide"
            className={`w-12 h-12 rounded-xl flex items-center justify-center active:scale-95 transition-colors ${
              speaking ? 'bg-primary-container text-on-primary' : 'bg-surface-container-high text-secondary'
            }`}
            type="button"
            onClick={() => speakText && speak(speakText)}
          >
            <Icon name="volume_up" className="text-[26px]" />
          </button>
          <img alt="Profile" className="w-8 h-8 rounded-full object-cover ring-2 ring-primary-container" src={seller.avatar} />
        </div>
      </div>
    </header>
  );
}

/** Brand header with connection strip; total height 124px (h-24 + h-7). */
export function BrandHeader({ speakText }: { speakText?: string }) {
  const online = useOnlineStatus();
  const { speak, speaking } = useSpeech();

  return (
    <header className={shell}>
      <div className="h-24 px-margin flex items-center justify-between gap-space-sm">
        <div className="flex items-center gap-space-sm">
          <img alt="Bolo Becho Logo" className="h-8 w-auto object-contain" src={images.logo} />
          <div className="flex flex-col">
            <span className="font-headline-sm text-headline-sm text-primary leading-tight">बोलो बेचो</span>
            <span className="font-label-english-secondary text-label-english-secondary text-on-surface-variant font-semibold tracking-wider">
              BOLO BECHO
            </span>
          </div>
        </div>
        <div className="flex items-center gap-space-sm">
          <button
            title="Audio Guide"
            className={`min-h-[56px] px-space-sm rounded-xl flex items-center gap-1 transition-all active:scale-95 ${
              speaking
                ? 'bg-primary-container text-on-primary'
                : 'bg-surface-container-high hover:bg-surface-container-highest text-secondary'
            }`}
            type="button"
            onClick={() => speakText && speak(speakText)}
          >
            <Icon name="volume_up" className="text-[28px]" />
            <div className="flex flex-col text-left">
              <span className="font-caption text-caption font-bold leading-tight">सुनिए</span>
              <span className="font-label-english-secondary text-[11px] leading-tight text-on-surface-variant">Audio Guide</span>
            </div>
          </button>
          <div className="relative flex items-center">
            <img alt="Profile" className="w-8 h-8 rounded-full object-cover ring-2 ring-primary-container" src={seller.avatar} />
            <span
              className={`absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full ring-2 ring-surface ${online ? 'bg-tertiary' : 'bg-outline'}`}
            />
          </div>
        </div>
      </div>
      {online ? (
        <div className="h-7 px-margin bg-tertiary-fixed/30 flex items-center justify-between text-on-tertiary-container">
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-tertiary animate-pulse" />
            <span className="font-caption text-caption font-semibold">Connected • सब सुरक्षित है</span>
          </div>
          <span className="font-label-english-secondary text-label-english-secondary text-on-tertiary-fixed-variant">Safe Sync</span>
        </div>
      ) : (
        <div className="h-7 px-margin bg-primary-fixed/60 flex items-center justify-between text-on-primary-fixed-variant">
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
            <span className="font-caption text-caption font-semibold">Offline • सामान सुरक्षित है</span>
          </div>
          <span className="font-label-english-secondary text-label-english-secondary">Saved on phone</span>
        </div>
      )}
    </header>
  );
}
