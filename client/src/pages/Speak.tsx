import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BackHeader } from '../components/AppHeader';
import { ConflictSheet } from '../components/ConflictSheet';
import { Icon } from '../components/Icon';
import { LiveWaveform, MicButton, MicLevelMeter } from '../components/MicButton';
import { draftListing, getSelectedLanguage, languages } from '../data/mock';
import { useVoiceCapture, type VoicePhase } from '../hooks/useVoiceCapture';
import { clearDraft, getDraftPhoto, getVisionPromise, setDraftListing, visionWithin } from '../photo/draft';
import { OfflineBanner } from '../components/OfflineBanner';
import { addToOutbox } from '../offline/outbox';
import { requestExtract, type Confirmed, type PhotoConflict } from '../photo/extract';
import type { VisionResult } from '../photo/vision';
import type { QualityIssue } from '../speech/quality';

/** How much longer to wait for photo analysis once the seller has finished speaking. */
const VISION_GRACE_MS = 4000;

// Bar heights from the static design (h-4 … h-16 in a 64px track), used when idle.
const REST = [4, 8, 12, 7, 14, 16, 10, 14, 8, 12, 5, 11, 6].map((h) => h / 16);

const hintChips = [
  { icon: 'sell', tone: 'text-primary', label: 'क्या है (सामान)' },
  { icon: 'texture', tone: 'text-primary', label: 'किस चीज़ का (कपड़ा/धातु)' },
  { icon: 'currency_rupee', tone: 'text-tertiary', label: 'दाम कितना (कीमत)' },
];

const statusCopy: Record<VoicePhase, [string, string]> = {
  idle: ['माइक दबाकर बोलिए', '(Tap to speak)'],
  starting: ['माइक चालू हो रहा है...', '(Starting)'],
  listening: ['बोलिए, हम सुन रहे हैं...', '(Listening)'],
  transcribing: ['समझ रहे हैं...', '(Processing)'],
  reprompting: ['फिर से सुनेंगे...', '(Re-listening)'],
  done: ['हो गया ✓', '(Done)'],
  error: ['माइक दबाकर फिर बोलें', '(Tap to retry)'],
};

const issueEnglish: Record<Exclude<QualityIssue, null>, string> = {
  empty: "Didn't hear anything, speak again",
  too_short: 'Too short, please say a little more',
  low_confidence: 'Noise detected, bring the phone closer',
};

const languageLabel = (code: string | null) => {
  if (!code) return null;
  const l = languages.find((x) => x.bcp47 === code || x.speechRecognitionLang === code);
  return l ? `${l.native} (${l.english})` : code;
};

export default function Speak() {
  const navigate = useNavigate();
  const language = useMemo(getSelectedLanguage, []);
  const continueAfterResult = useRef(false);
  const photo = useMemo(getDraftPhoto, []);
  const [vision, setVision] = useState<VisionResult | null>(null);
  const [building, setBuilding] = useState(false);
  const [ask, setAsk] = useState<{ conflict: PhotoConflict; step?: string; resolve: (c: 'spoken' | 'photo') => void } | null>(null);
  const finishing = useRef(false);

  useEffect(() => {
    let live = true;
    getVisionPromise()?.then((v) => live && setVision(v));
    return () => {
      live = false;
    };
  }, []);

  /** Shows the conflict sheet (which speaks the question) and resolves with the seller's tap. */
  const askSeller = (conflict: PhotoConflict, step?: string) =>
    new Promise<'spoken' | 'photo'>((resolve) => setAsk({ conflict, step, resolve }));

  /**
   * transcript (+ photo attributes) → /api/extract → ask about any colour/item mismatch with the
   * photo → re-extract with the seller's answer → preview. If the server can't be reached the
   * preview still opens (it falls back to the sample listing).
   */
  const finish = async ({ text, confidence }: { text: string; confidence: number | null }) => {
    if (finishing.current) return;
    finishing.current = true;
    setBuilding(true);
    try {
      const seen = await visionWithin(VISION_GRACE_MS);
      let res = await requestExtract(text, language.bcp47, seen);
      if (res.conflicts.length) {
        setBuilding(false);
        const confirmed: Confirmed = {};
        for (const [i, c] of res.conflicts.entries()) {
          const choice = await askSeller(c, res.conflicts.length > 1 ? `${i + 1}/${res.conflicts.length}` : undefined);
          if (choice === 'photo') confirmed[c.field === 'colour' ? 'colour' : 'item_type'] = c.photo.value;
        }
        setAsk(null);
        setBuilding(true);
        // The seller's own words already win, so only a "photo is right" answer needs a second pass.
        if (Object.keys(confirmed).length) res = await requestExtract(text, language.bcp47, seen, confirmed);
      }
      setDraftListing(res, { transcript: text, confidence });
    } catch {
      /* offline or server down: carry on to the preview */
    } finally {
      finishing.current = false;
      setBuilding(false);
      setAsk(null);
    }
    navigate('/preview');
  };

  const [queued, setQueued] = useState<'saving' | 'saved' | 'error' | null>(null);

  /** Offline: photo + recording go to the outbox; on reconnect they become a draft listing. */
  const queueRecording = async (wav: Blob) => {
    setQueued('saving');
    try {
      await addToOutbox({ kind: 'capture', language: language.bcp47, photo: getDraftPhoto()?.blob, audio: wav });
      setQueued('saved');
      clearDraft();
    } catch {
      setQueued('error');
    }
  };

  const voice = useVoiceCapture(language, {
    barCount: REST.length,
    onOfflineRecording: (wav) => void queueRecording(wav),
    onResult: (r) => {
      if (continueAfterResult.current) finish(r);
    },
  });
  const { phase, levels, result, interim, error, reprompt, issue } = voice;
  const listening = phase === 'listening';

  const transcript = result?.text || interim;
  const onDone = () => {
    if (queued === 'saved') {
      navigate('/shop');
    } else if (phase === 'listening' || phase === 'transcribing') {
      continueAfterResult.current = true;
      voice.stop();
    } else if (result?.text) {
      finish(result);
    } else {
      voice.cancel();
      navigate('/preview');
    }
  };

  return (
    <>
      <BackHeader title="Active Listening" speakText="अपने सामान के बारे में बोलिए: क्या है, किस चीज़ का है, और दाम कितना है।" />
      <main className="flex-1 flex flex-col relative w-full px-margin pt-20 pb-safe bg-surface">
        <div className="flex flex-col w-full pb-8 select-none">
          <OfflineBanner className="mb-space-sm" />
          {queued && (
            <div
              role={queued === 'error' ? 'alert' : 'status'}
              data-testid="queued"
              className={`w-full rounded-xl p-space-md mb-space-sm shadow-md flex items-center gap-space-sm ${queued === 'error' ? 'bg-error-container text-on-error-container' : 'bg-tertiary-fixed text-on-tertiary-fixed'}`}
            >
              <Icon name={queued === 'error' ? 'error' : queued === 'saving' ? 'progress_activity' : 'cloud_done'} className={`text-[32px] shrink-0 ${queued === 'saving' ? 'animate-spin' : ''}`} />
              <div className="flex flex-col min-w-0">
                <span className="font-headline-sm text-headline-sm leading-tight">
                  {queued === 'error' ? 'फ़ोन में सेव नहीं हो पाया' : 'Net aate hi bhej denge'}
                </span>
                <span className="font-caption text-caption">
                  {queued === 'error'
                    ? 'Could not save on this phone. Try again.'
                    : 'फ़ोटो और आवाज़ फ़ोन में सुरक्षित हैं • Photo + voice saved; they upload by themselves when online'}
                </span>
              </div>
            </div>
          )}

          {/* Snapped Product Status */}
          <div className="w-full flex items-center justify-between bg-surface-container-low p-space-sm rounded-xl shadow-sm mb-space-sm">
            <div className="flex items-center gap-space-sm min-w-0">
              <div className="relative w-[72px] h-[72px] rounded-lg overflow-hidden shrink-0 shadow-sm bg-surface-container-highest">
                <img alt={photo ? 'आपकी फ़ोटो' : 'Banarasi Silk Dupatta'} className="w-full h-full object-cover" src={photo?.url ?? draftListing.image} />
                <span className="absolute bottom-1 right-1 bg-tertiary text-on-tertiary rounded-full w-5 h-5 flex items-center justify-center text-[12px] shadow-sm">
                  <Icon name="check" className="text-[14px]" />
                </span>
              </div>
              <div className="flex flex-col min-w-0">
                <div className="flex items-center gap-1.5 text-tertiary">
                  <Icon name="verified" className="text-[18px]" />
                  <span className="font-caption text-caption font-bold">फ़ोटो तैयार है ✓</span>
                </div>
                <p className="font-headline-sm text-headline-sm text-on-surface truncate" data-testid="photo-title">
                  {photo ? 'आपकी फ़ोटो' : 'लाल बनारसी दुपट्टा'}
                </p>
                {vision?.item_type && (
                  <span className="font-label-english-secondary text-label-english-secondary text-secondary truncate" data-testid="vision-summary">
                    Looks like: {[vision.colour !== 'multicolour' && vision.colour, vision.material_guess, vision.item_type].filter(Boolean).join(' ')}
                  </span>
                )}
                <span className="font-label-english-secondary text-label-english-secondary text-on-surface-variant">
                  Step 2 of 3: Voice Details
                </span>
              </div>
            </div>
            <button
              aria-label="Change photo"
              className="w-12 h-12 shrink-0 flex items-center justify-center rounded-xl bg-surface-container-high text-on-surface-variant active:scale-95 transition-transform"
              type="button"
              onClick={() => navigate('/camera')}
            >
              <Icon name="replay" className="text-[24px]" />
            </button>
          </div>

          {/* Re-prompt (too noisy / too short) — spoken aloud and shown here */}
          {reprompt && (
            <div
              role="alert"
              className="w-full flex items-center gap-2 bg-error-container text-on-error-container px-space-sm py-2 rounded-xl mb-space-sm shadow-sm animate-pulse"
            >
              <Icon name="graphic_eq" className="text-[22px] shrink-0" />
              <div className="flex flex-col min-w-0">
                <p className="font-caption text-caption font-bold leading-tight">{reprompt}</p>
                <span className="font-label-english-secondary text-label-english-secondary leading-tight opacity-90">
                  {issue ? issueEnglish[issue] : issueEnglish.low_confidence}
                </span>
              </div>
            </div>
          )}

          {/* Other errors (permission, network, …) */}
          {error && error.code !== 'low_quality' && (
            <div role="alert" className="w-full flex items-center gap-2 bg-error-container text-on-error-container px-space-sm py-2 rounded-xl mb-space-sm shadow-sm">
              <Icon name={error.code === 'mic_denied' ? 'mic_off' : 'error'} className="text-[22px] shrink-0" />
              <p className="font-caption text-caption font-bold leading-tight">{error.message}</p>
            </div>
          )}

          {/* Live Transcript Card */}
          <div className="w-full bg-surface-container-lowest rounded-xl p-space-md shadow-md mb-space-sm flex flex-col relative overflow-hidden">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <span className={`inline-flex h-3 w-3 rounded-full ${listening ? 'bg-primary-container animate-ping' : 'bg-outline-variant'}`} />
                <span className="font-label-vernacular-primary text-caption text-primary font-bold tracking-wide uppercase">
                  {listening ? 'लाइव आवाज़ • Recording' : phase === 'done' ? 'आपने कहा • You said' : 'आवाज़ • Voice'}
                </span>
              </div>
              <div className="flex items-center gap-1.5 bg-surface-container px-2 py-1 rounded-full" title="Clarity Level">
                <Icon name="signal_cellular_alt" className="text-tertiary text-[16px]" />
                <MicLevelMeter level={levels.level} />
                <span className="font-label-english-secondary text-[11px] text-tertiary font-bold ml-0.5">
                  {listening && levels.level < 0.12 ? 'धीमा' : 'साफ़'}
                </span>
              </div>
            </div>

            <div className="min-h-[86px] flex flex-col justify-center">
              <p
                className={`font-headline-md text-headline-md leading-snug ${transcript ? 'text-on-surface' : 'text-outline'}`}
                aria-live="polite"
                data-testid="transcript"
              >
                {transcript
                  ? `“${transcript}${listening ? '...' : ''}”`
                  : listening
                    ? 'बोलना शुरू कीजिए...'
                    : phase === 'transcribing'
                      ? 'समझ रहे हैं...'
                      : 'जैसे: “यह लाल बनारसी सिल्क दुपट्टा है, कीमत बारह सौ रुपये”'}
              </p>
              {listening && (
                <div className="flex items-center gap-1 mt-1 text-primary">
                  <span className="inline-block w-2 h-5 bg-primary-container rounded-sm animate-pulse" />
                  <span className="font-caption text-caption text-on-surface-variant italic">सुन रहे हैं... (Dictating)</span>
                </div>
              )}
              {phase === 'done' && result && (
                <div className="flex flex-wrap items-center gap-1.5 mt-2" data-testid="result-meta">
                  {languageLabel(result.language) && (
                    <span className="px-2 py-0.5 rounded-full bg-secondary-fixed text-on-secondary-fixed font-label-english-secondary text-label-english-secondary font-semibold">
                      {languageLabel(result.language)}
                    </span>
                  )}
                  {result.confidence !== null && (
                    <span className="px-2 py-0.5 rounded-full bg-tertiary-fixed text-on-tertiary-fixed font-label-english-secondary text-label-english-secondary font-semibold">
                      {Math.round(result.confidence * 100)}% भरोसा
                    </span>
                  )}
                  <span className="font-label-english-secondary text-[11px] text-outline">
                    {result.provider === 'sarvam' ? 'Sarvam' : 'Browser'}
                    {voice.stopReason === 'silence' ? ' • auto-stopped on silence' : voice.stopReason === 'max' ? ' • 60 s limit' : ''}
                  </span>
                </div>
              )}
            </div>

            <LiveWaveform bars={levels.bars} rest={REST} className="w-full pt-3 pb-1 overflow-hidden h-16" />
          </div>

          {/* Prompt Chips */}
          <div className="w-full flex flex-col gap-1.5 mb-space-md">
            <div className="flex items-center gap-1.5 px-1">
              <Icon name="lightbulb" className="text-secondary text-[18px]" />
              <span className="font-caption text-caption font-semibold text-secondary">आप यह भी बता सकते हैं:</span>
            </div>
            <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none" tabIndex={0} role="region" aria-label="बोलने के सुझाव (Speaking hints)">
              {hintChips.map((c) => (
                <div key={c.label} className="flex items-center gap-1.5 px-3 py-2 bg-surface-container rounded-full shrink-0 shadow-sm">
                  <Icon name={c.icon} className={`text-[18px] ${c.tone}`} />
                  <span className="font-body-md text-caption font-bold text-on-surface">{c.label}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Mic Zone */}
          <div className="w-full flex flex-col items-center justify-center my-auto py-2">
            <div className="relative flex items-center justify-center w-36 h-36">
              <div className={`absolute inset-0 rounded-full bg-primary-container/20 ${listening ? 'animate-ping' : ''}`} />
              <div className="absolute -inset-3 rounded-full bg-primary-container/15 animate-pulse" />
              <div className="absolute -inset-6 rounded-full bg-primary-container/10" />
              <MicButton
                listening={listening}
                levels={levels}
                halo="none"
                showMeter={false}
                onPress={voice.toggle}
                ariaLabel={listening ? 'Listening, tap to stop' : 'Tap to start speaking'}
                className={`z-10 ${phase === 'transcribing' ? 'opacity-70' : ''}`}
              />
            </div>
            <div
              className="mt-4 px-4 py-1.5 rounded-full bg-primary-fixed text-on-primary-fixed shadow-sm flex items-center gap-2"
              role="status"
              data-testid="voice-status"
              data-phase={phase}
            >
              <span className={`inline-block w-2.5 h-2.5 rounded-full bg-primary ${listening || phase === 'transcribing' ? 'animate-pulse' : ''}`} />
              <span className="font-label-vernacular-primary text-caption font-bold">{statusCopy[phase][0]}</span>
              <span className="font-label-english-secondary text-label-english-secondary font-medium opacity-80">{statusCopy[phase][1]}</span>
            </div>
          </div>

          {/* Bottom Actions */}
          <div className="w-full mt-4 flex flex-col gap-2">
            <button
              className="w-full h-14 bg-secondary text-on-secondary rounded-xl font-headline-sm text-headline-sm flex items-center justify-center gap-2 shadow-md active:scale-[0.98] transition-all"
              type="button"
              onClick={onDone}
            >
              <Icon name="check_circle" className="text-[26px]" />
              <div className="flex items-baseline gap-2">
                <span className="font-label-vernacular-primary text-headline-sm">रुकें और आगे बढ़ें</span>
                <span className="font-label-english-secondary text-label-english-secondary opacity-80">| Done Speaking</span>
              </div>
            </button>
            <button
              className="w-full h-12 bg-surface-container-high text-on-surface rounded-xl font-body-md text-caption font-bold flex items-center justify-center gap-2 active:scale-95 transition-transform"
              type="button"
              onClick={voice.restart}
            >
              <Icon name="refresh" className="text-[20px]" />
              <span>फिर से बोलें (Record Again)</span>
            </button>
          </div>
        </div>
      </main>

      {building && (
        <div role="status" data-testid="building" className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-inverse-surface/55 backdrop-blur-[2px] text-surface">
          <Icon name="progress_activity" className="text-[44px] animate-spin" />
          <p className="font-label-vernacular-primary text-body-lg font-bold">आपकी लिस्टिंग बन रही है...</p>
          <p className="font-label-english-secondary text-caption opacity-80">Creating your listing</p>
        </div>
      )}
      {ask && (
        <ConflictSheet
          key={ask.conflict.field}
          conflict={ask.conflict}
          step={ask.step}
          photoUrl={photo?.url}
          ttsLang={language.ttsLang}
          onChoose={ask.resolve}
        />
      )}
    </>
  );
}
