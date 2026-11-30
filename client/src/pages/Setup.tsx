import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BackHeader } from '../components/AppHeader';
import { Icon } from '../components/Icon';
import { MicButton } from '../components/MicButton';
import { getSelectedLanguage } from '../data/mock';
import { useVoiceCapture } from '../hooks/useVoiceCapture';
import { speakText } from '../hooks/useSpeech';
import { ApiError, parseAnswer, registerSeller } from '../shop/api';

type Field = 'name' | 'phone' | 'village';
const STEPS: Field[] = ['name', 'phone', 'village'];

const LABELS: Record<Field, { hi: string; en: string; icon: string; example: string }> = {
  name: { hi: 'आपका नाम', en: 'Your name', icon: 'person', example: '“मेरा नाम सुनीता देवी है”' },
  phone: { hi: 'मोबाइल नंबर', en: 'Mobile number', icon: 'call', example: '“नौ आठ सात छह पाँच…”' },
  village: { hi: 'आपका गाँव', en: 'Your village', icon: 'location_on', example: '“मैं चिरईगांव से हूँ”' },
};

const formatPhone = (p: string) => (p.length === 10 ? `${p.slice(0, 5)} ${p.slice(5)}` : p);

/**
 * First-use seller identity, captured by voice: name → mobile number → village.
 * Every answer is shown in an editable box so a misheard word can be fixed by typing.
 * Saved on the server (sellers table) and on this phone (localStorage); no password.
 */
export default function Setup() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get('next') ?? '/camera';
  const language = useMemo(getSelectedLanguage, []);

  const [step, setStep] = useState(0);
  const [values, setValues] = useState<Record<Field, string>>({ name: '', phone: '', village: '' });
  const [heard, setHeard] = useState<string | null>(null);
  const [parsing, setParsing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const reviewing = step === STEPS.length;
  const field = STEPS[Math.min(step, STEPS.length - 1)];
  const fieldRef = useRef(field);
  fieldRef.current = field;

  const voice = useVoiceCapture(language, {
    minChars: 2,
    onResult: async (r) => {
      const f = fieldRef.current;
      setHeard(r.text);
      setParsing(true);
      setProblem(null);
      try {
        const value = await parseAnswer(f, r.text);
        if (value) setValues((v) => ({ ...v, [f]: value }));
        else setProblem(f === 'phone' ? 'नंबर पूरा नहीं सुनाई दिया, 10 अंक बोलिए' : 'साफ़ सुनाई नहीं दिया, फिर से बोलिए');
      } catch {
        // Offline: keep the raw words for name/village; the phone still needs digits.
        if (f !== 'phone') setValues((v) => ({ ...v, [f]: r.text.trim().slice(0, 60) }));
      } finally {
        setParsing(false);
      }
    },
  });
  const listening = voice.phase === 'listening';

  // Ask each question aloud when its step opens.
  useEffect(() => {
    if (!reviewing) speakText(language.ask[field], language.ttsLang);
    setHeard(null);
    setProblem(null);
  }, [step, field, reviewing, language]);

  const phoneOk = /^[6-9]\d{9}$/.test(values.phone.replace(/\D/g, ''));
  const canNext = field === 'phone' ? phoneOk : field === 'name' ? values.name.trim().length > 0 : true; // village optional

  const goNext = () => {
    voice.cancel();
    setStep((s) => s + 1);
  };

  const save = async () => {
    setSaving(true);
    setProblem(null);
    try {
      await registerSeller({
        name: values.name.trim(),
        phone: values.phone.replace(/\D/g, ''),
        language: language.bcp47,
        village: values.village.trim() || null,
      });
      await speakText(language.ask.saved, language.ttsLang);
      navigate(next, { replace: true });
    } catch (e) {
      setProblem(e instanceof ApiError && e.code === 'offline' ? 'इंटरनेट नहीं है, थोड़ी देर बाद कोशिश करें' : 'सेव नहीं हुआ, फिर कोशिश करें');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <BackHeader title="Your Shop" fallback="/" speakText={reviewing ? language.ask.saved : language.ask[field]} />
      <main className="flex-1 flex flex-col relative w-full px-margin pt-20 pb-safe bg-surface">
        <div className="flex flex-col w-full pb-8 gap-space-md">
          {/* Progress */}
          <div
            className="flex items-center gap-2 pt-space-sm"
            role="progressbar"
            aria-label="Setup progress"
            aria-valuemin={1}
            aria-valuemax={3}
            aria-valuenow={Math.min(step + 1, 3)}
            aria-valuetext={`Step ${Math.min(step + 1, 3)} of 3`}
          >
            {STEPS.map((s, i) => (
              <div key={s} className={`h-2 flex-1 rounded-full ${i < step ? 'bg-tertiary' : i === step ? 'bg-primary-container' : 'bg-surface-container-high'}`} />
            ))}
          </div>

          {!reviewing ? (
            <>
              <section className="w-full bg-secondary text-on-secondary rounded-xl p-space-md shadow-md flex items-center gap-space-sm">
                <div className="w-12 h-12 rounded-full bg-secondary-container/30 flex items-center justify-center shrink-0 text-secondary-fixed">
                  <Icon name={LABELS[field].icon} className="text-[28px]" />
                </div>
                <div className="flex flex-col min-w-0 flex-1">
                  <p className="font-headline-sm text-headline-sm text-on-secondary leading-tight" data-testid="setup-question">
                    {language.ask[field]}
                  </p>
                  <span className="font-label-english-secondary text-label-english-secondary text-secondary-fixed">
                    {LABELS[field].en} • जैसे {LABELS[field].example}
                  </span>
                </div>
                <button
                  aria-label="सवाल फिर सुनिए"
                  className="w-12 h-12 rounded-lg bg-surface-container-lowest text-secondary flex items-center justify-center shrink-0 active:scale-95"
                  type="button"
                  onClick={() => speakText(language.ask[field], language.ttsLang)}
                >
                  <Icon name="volume_up" fill className="text-[24px]" />
                </button>
              </section>

              <div className="flex flex-col items-center py-space-sm">
                <MicButton
                  listening={listening}
                  levels={voice.levels}
                  onPress={voice.toggle}
                  ariaLabel={listening ? 'Listening, tap to stop' : 'Tap to start speaking'}
                  className={voice.phase === 'transcribing' || parsing ? 'opacity-70' : ''}
                />
                <p className="mt-3 font-label-vernacular-primary text-body-lg text-primary font-bold" role="status">
                  {listening ? 'बोलिए, हम सुन रहे हैं...' : voice.phase === 'transcribing' || parsing ? 'समझ रहे हैं...' : 'माइक दबाकर बोलिए'}
                </p>
                {heard && <p className="mt-1 font-caption text-caption text-on-surface-variant">आपने कहा: “{heard}”</p>}
                {(voice.reprompt || problem) && (
                  <p role="alert" className="mt-2 px-3 py-1.5 rounded-lg bg-error-container text-on-error-container font-caption text-caption font-bold">
                    {problem ?? voice.reprompt}
                  </p>
                )}
              </div>

              <label className="flex flex-col gap-1">
                <span className="font-label-vernacular-primary text-label-vernacular-primary text-on-surface">
                  {LABELS[field].hi} <span className="font-label-english-secondary text-label-english-secondary text-on-surface-variant">• {LABELS[field].en}</span>
                </span>
                <input
                  data-testid={`setup-${field}`}
                  className="h-14 px-space-sm rounded-xl bg-surface-container-lowest border-2 border-outline-variant focus:border-primary outline-none font-headline-sm text-headline-sm text-on-surface"
                  inputMode={field === 'phone' ? 'tel' : 'text'}
                  autoComplete={field === 'phone' ? 'tel-national' : field === 'name' ? 'name' : 'address-level2'}
                  maxLength={field === 'phone' ? 14 : 60}
                  value={field === 'phone' ? formatPhone(values.phone) : values[field]}
                  onChange={(e) => setValues((v) => ({ ...v, [field]: field === 'phone' ? e.target.value.replace(/\D/g, '').slice(0, 10) : e.target.value }))}
                />
              </label>

              <button
                data-testid="setup-next"
                disabled={!canNext}
                className="w-full h-14 bg-secondary text-on-secondary rounded-xl font-headline-sm text-headline-sm flex items-center justify-center gap-2 shadow-md active:scale-[0.98] transition-all disabled:opacity-40"
                type="button"
                onClick={goNext}
              >
                <span className="font-label-vernacular-primary">{field === 'village' && !values.village ? 'छोड़ें' : 'आगे'}</span>
                <span className="font-label-english-secondary text-label-english-secondary opacity-80">| {field === 'village' && !values.village ? 'Skip' : 'Next'}</span>
                <Icon name="arrow_forward" className="text-[24px]" />
              </button>
            </>
          ) : (
            <>
              <div className="bg-surface-container-lowest rounded-xl p-space-md shadow-sm flex flex-col gap-space-sm" data-testid="setup-review">
                <span className="font-label-english-secondary text-label-english-secondary uppercase tracking-wider text-on-surface-variant font-bold">
                  आपकी जानकारी • Your details
                </span>
                {STEPS.map((f, i) => (
                  <button
                    key={f}
                    type="button"
                    className="flex items-center gap-space-sm text-left p-2 -mx-2 rounded-lg active:bg-surface-container"
                    onClick={() => setStep(i)}
                  >
                    <Icon name={LABELS[f].icon} className="text-[24px] text-primary" />
                    <div className="flex flex-col flex-1 min-w-0">
                      <span className="font-caption text-caption text-on-surface-variant">{LABELS[f].hi}</span>
                      <span className="font-headline-sm text-headline-sm text-on-surface truncate">
                        {(f === 'phone' ? formatPhone(values.phone) : values[f]) || '—'}
                      </span>
                    </div>
                    <Icon name="edit" className="text-[20px] text-on-surface-variant" />
                  </button>
                ))}
                <p className="font-label-english-secondary text-[11px] text-on-surface-variant">
                  आपका नंबर ग्राहकों को WhatsApp ऑर्डर के लिए दिखेगा • Buyers see this number to order on WhatsApp
                </p>
              </div>
              {problem && (
                <p role="alert" className="px-3 py-2 rounded-lg bg-error-container text-on-error-container font-caption text-caption font-bold">
                  {problem}
                </p>
              )}
              <button
                data-testid="setup-save"
                disabled={saving}
                className="w-full h-14 bg-tertiary text-on-tertiary rounded-xl font-headline-sm text-headline-sm flex items-center justify-center gap-2 shadow-md active:scale-[0.98] transition-all disabled:opacity-60"
                type="button"
                onClick={save}
              >
                <Icon name={saving ? 'progress_activity' : 'check_circle'} className={`text-[24px] ${saving ? 'animate-spin' : ''}`} />
                <span className="font-label-vernacular-primary">हाँ, सही है</span>
                <span className="font-label-english-secondary text-label-english-secondary opacity-80">| Save</span>
              </button>
            </>
          )}
        </div>
      </main>
    </>
  );
}
