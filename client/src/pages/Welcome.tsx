import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { MicButton } from '../components/MicButton';
import { images, languages, LANG_STORAGE_KEY as LANG_KEY, type LanguageCode } from '../data/mock';
import { useSpeech } from '../hooks/useSpeech';
import { getStoredSeller } from '../shop/api';

export default function Welcome() {
  const navigate = useNavigate();
  const [selected, setSelected] = useState<LanguageCode>(
    () => (localStorage.getItem(LANG_KEY) as LanguageCode | null) ?? 'hi',
  );
  const [listening, setListening] = useState(false);
  const { speak, speaking } = useSpeech();
  const selectedLang = languages.find((l) => l.code === selected)!;

  const choose = (code: LanguageCode) => {
    setSelected(code);
    localStorage.setItem(LANG_KEY, code);
  };

  return (
    <main className="flex-1 flex flex-col relative w-full bg-surface pt-safe pb-safe">
      <div className="flex flex-col w-full px-margin pb-space-xl">
        {/* Brand & Mascot Header */}
        <div className="flex flex-col items-center justify-center pt-space-md pb-space-sm text-center">
          <div className="relative w-20 h-20 mb-space-xs rounded-xl bg-surface-container-lowest p-2 shadow-md flex items-center justify-center">
            <img alt="Bolo Becho Logo" className="w-full h-full object-contain" src={images.logo} />
            <div className="absolute -bottom-1 -right-1 bg-tertiary text-on-tertiary rounded-full p-1 flex items-center justify-center shadow-sm">
              <Icon name="mic" fill className="text-sm" />
            </div>
          </div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary-fixed text-on-primary-fixed mb-1 shadow-sm">
            <Icon name="record_voice_over" className="text-base" />
            <span className="font-label-english-secondary text-label-english-secondary tracking-wider uppercase">
              Voice-First Commerce
            </span>
          </div>
          <h1 className="font-display-hero text-display-hero text-on-surface tracking-tight m-0">बोलो बेचो</h1>
          <p className="font-headline-sm text-headline-sm text-primary font-bold mt-0.5 mb-0">"बोलो, और बेचो"</p>
          <p className="font-label-english-secondary text-label-english-secondary text-on-surface-variant -mt-0.5">
            Speak it, Sell it • आवाज से व्यापार
          </p>
        </div>

        {/* Audio Prompt Greeting Card */}
        <div className="relative overflow-hidden w-full bg-surface-container-lowest rounded-xl p-space-md shadow-sm mb-space-md">
          <div className="absolute top-0 left-0 w-2 h-full bg-primary-container" />
          <div className="flex items-start gap-space-sm">
            <button
              aria-label="आवाज़ सुनें / Listen to Audio"
              className={`flex-shrink-0 w-14 h-14 rounded-full bg-primary text-on-primary flex items-center justify-center shadow-md active:scale-95 transition-transform ${speaking ? 'scale-90' : ''}`}
              type="button"
              onClick={() => speak('नमस्ते! किस भाषा में बात करेंगे?')}
            >
              <Icon name="volume_up" fill className="text-3xl" />
            </button>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-1 mb-1">
                <span className="inline-flex items-center gap-1 text-primary font-bold text-caption">
                  <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
                  सुनिए (Listen)
                </span>
                <span className="text-on-surface-variant font-label-english-secondary text-label-english-secondary">0:04</span>
              </div>
              <p className="font-label-vernacular-primary text-label-vernacular-primary text-on-surface leading-tight mb-1">
                "नमस्ते! किस भाषा में बात करेंगे?"
              </p>
              <p className="font-caption text-caption text-on-surface-variant mb-2">
                Namaste! In which language would you like to speak?
              </p>
              <div className="flex items-center gap-1.5 h-6 px-2.5 py-1 rounded-lg bg-surface-container w-fit">
                {[
                  ['bg-primary h-3', '0.1s'],
                  ['bg-primary-container h-5', '0.25s'],
                  ['bg-primary h-4', '0.15s'],
                  ['bg-primary-container h-2', '0.3s'],
                  ['bg-primary h-5', '0.05s'],
                  ['bg-primary-container h-3', '0.2s'],
                ].map(([cls, delay], i) => (
                  <div key={i} className={`w-1 rounded-full animate-bounce ${cls}`} style={{ animationDelay: delay }} />
                ))}
                <span className="font-label-english-secondary text-label-english-secondary text-on-surface-variant ml-1.5">
                  आवाज़ चालू है
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Instruction Banner */}
        <div className="flex items-center justify-between mb-space-sm px-1">
          <div className="flex items-center gap-2">
            <Icon name="translate" className="text-primary text-2xl" />
            <h2 className="font-headline-sm text-headline-sm text-on-surface">अपनी भाषा चुनें</h2>
          </div>
          <span className="font-label-english-secondary text-label-english-secondary text-on-surface-variant">Tap to Select</span>
        </div>

        {/* Language Cards */}
        <div aria-label="Language options" className="grid grid-cols-2 gap-space-sm mb-space-lg" role="radiogroup">
          {languages.map((lang) => {
            const active = lang.code === selected;
            return (
              <div
                key={lang.code}
                role="radio"
                aria-checked={active}
                tabIndex={0}
                onClick={() => choose(lang.code)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    choose(lang.code);
                  }
                }}
                className={`relative flex flex-col justify-between p-space-md rounded-xl bg-surface-container-lowest cursor-pointer transition-all duration-150 transform active:scale-95 min-h-[98px] ${
                  active ? 'shadow-md' : 'shadow-sm'
                }`}
              >
                <div className="flex items-center justify-between">
                  {active ? (
                    <span className="w-8 h-8 rounded-full bg-primary-fixed flex items-center justify-center text-on-primary-fixed">
                      <Icon name="check_circle" fill className="text-xl" />
                    </span>
                  ) : (
                    <span className="w-8 h-8 rounded-full bg-surface-container flex items-center justify-center text-on-surface-variant">
                      <Icon name="radio_button_unchecked" className="text-lg" />
                    </span>
                  )}
                  {lang.code === 'hi' ? (
                    <span className="px-2 py-0.5 rounded-full bg-tertiary-container text-on-tertiary-container font-label-english-secondary text-label-english-secondary font-bold">
                      पसंदीदा
                    </span>
                  ) : (
                    <span className="font-label-english-secondary text-label-english-secondary text-on-surface-variant">{lang.tag}</span>
                  )}
                </div>
                <div className="mt-2">
                  <span className="block font-headline-md text-headline-md text-on-surface font-bold">{lang.native}</span>
                  <span className="block font-label-english-secondary text-label-english-secondary text-on-surface-variant font-medium">
                    {lang.hint}
                  </span>
                </div>
                {active && <div className="absolute inset-0 rounded-xl bg-primary-container/10 pointer-events-none" />}
              </div>
            );
          })}
        </div>

        {/* Direct Speak Zone */}
        <div className="relative w-full rounded-xl bg-surface-container-low p-space-md shadow-sm mb-space-md flex flex-col items-center text-center">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container-highest text-on-surface-variant mb-space-sm">
            <Icon name="hearing" className="text-lg text-primary" />
            <span className="font-label-english-secondary text-label-english-secondary font-semibold">
              या सिर्फ बोलकर शुरू करें / Or just speak
            </span>
          </div>
          <p className="font-body-md text-body-md text-on-surface font-medium max-w-xs mb-space-md">
            "बटन दबाकर अपनी भाषा में कुछ भी बोलें"
            <span className="block font-label-english-secondary text-label-english-secondary text-on-surface-variant mt-0.5">
              Press the big mic and say anything
            </span>
          </p>

          <div className="relative flex items-center justify-center my-4">
            <MicButton
              listening={listening}
              onPress={() => setListening((v) => !v)}
              variant="soft"
              halo="rings"
              iconClassName="text-5xl"
              ariaLabel="माइक दबाइए और बोलिए (Speak directly)"
              className={listening ? 'scale-105' : ''}
            />
            <div className="absolute -top-7 z-20 px-3.5 py-1 rounded-full bg-secondary text-on-secondary shadow-md flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-tertiary-fixed animate-ping" />
              <span className="font-label-english-secondary text-label-english-secondary font-bold tracking-wide">
                माइक दबाइए और बोलिए
              </span>
            </div>
          </div>

          <div
            role="status"
            className={`mt-4 px-4 py-1.5 rounded-full flex items-center gap-2 ${
              listening ? 'bg-error-container' : 'bg-surface-container-highest text-on-surface-variant'
            }`}
          >
            {listening ? (
              <>
                <Icon name="mic" className="text-lg text-error animate-pulse" />
                <span className="font-caption text-caption text-error font-bold">आवाज़ पहचानी जा रही है... (Listening...)</span>
              </>
            ) : (
              <>
                <Icon name="spatial_audio_off" className="text-lg text-primary" />
                <span className="font-caption text-caption">सुनने के लिए तैयार (Ready to listen)</span>
              </>
            )}
          </div>
        </div>

        {/* Primary Confirmation Action Dock */}
        <div className="w-full flex flex-col gap-space-xs mt-space-xs">
          <button
            className="w-full h-14 rounded-xl bg-secondary text-on-secondary shadow-md flex items-center justify-center gap-2 font-headline-sm text-headline-sm font-bold active:scale-[0.98] transition-transform"
            type="button"
            onClick={() => navigate(getStoredSeller() ? '/camera' : '/setup')}
          >
            <span>आगे बढ़ें (Continue with {selectedLang.english})</span>
            <Icon name="arrow_forward" className="text-2xl" />
          </button>
          <div className="flex items-center justify-center gap-2 py-1 text-on-surface-variant">
            <Icon name="support_agent" className="text-base" />
            <span className="font-label-english-secondary text-label-english-secondary">
              मदद चाहिए? बस फोन हिलाएं (Shake phone for help)
            </span>
          </div>
        </div>
      </div>
    </main>
  );
}
