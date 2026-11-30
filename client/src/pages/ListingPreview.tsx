import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BackHeader } from '../components/AppHeader';
import { Icon } from '../components/Icon';
import { MicButton } from '../components/MicButton';
import { OfflineBanner } from '../components/OfflineBanner';
import { COLOURS, swatch } from '../data/colours';
import { draftListing as d, formatINR, seller } from '../data/mock';
import { useSpeech } from '../hooks/useSpeech';
import { getDraftListing, getDraftPhoto } from '../photo/draft';
import type { ExtractResponse } from '../photo/extract';
import { ApiError, getStoredSeller } from '../shop/api';
import { publishDraft, publishErrorText, queueDraftForPublish } from '../shop/publish';

/** How long the mock "speech recognition" listens before applying the edit. */
const MOCK_RECOGNITION_MS = 2500;

const confirmText = `${seller.honorific}, नया दाम ₹${d.voiceEdit.newPrice} सेट हो गया है`;

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The listing from Camera → Speak (/api/extract), or the static sample when there is none. */
function useDraftView() {
  return useMemo(() => {
    const real: ExtractResponse | null = getDraftListing();
    const L = real?.listing;
    return {
      real,
      image: getDraftPhoto()?.url ?? d.image,
      titleLocal: L?.title_local ?? d.titleHi,
      titleEn: L?.title_en ?? d.titleEn,
      description: L?.description_local ?? d.description,
    };
  }, []);
}

export default function ListingPreview() {
  const [params, setParams] = useSearchParams();
  const edited = params.get('step') === 'edited';
  const view = useDraftView();
  const { speak } = useSpeech();
  const [listening, setListening] = useState(edited);
  const timer = useRef<number>();

  // Mock voice edit: after listening for a moment, apply "दाम पंद्रह सौ कर दो".
  useEffect(() => {
    window.clearTimeout(timer.current);
    if (listening && !edited) {
      timer.current = window.setTimeout(() => {
        setParams({ step: 'edited' }, { replace: true });
        speak(confirmText);
      }, MOCK_RECOGNITION_MS);
    }
    return () => window.clearTimeout(timer.current);
  }, [listening, edited, setParams, speak]);

  return (
    <>
      <BackHeader
        title="Item Preview"
        fallback="/speak"
        speakText={
          edited
            ? confirmText
            : view.real
              ? `${view.titleLocal}। ${view.description}`
              : `${d.titleHi}। ${d.description} दाम साफ़ नहीं सुनाई दिया, कृपया सही दाम बोलें।`
        }
      />
      <main className="flex-1 flex flex-col relative w-full px-margin pt-20 pb-safe bg-surface">
        {edited ? (
          <EditedView listening={listening} setListening={setListening} onReplay={() => speak(confirmText)} />
        ) : (
          <ReviewView listening={listening} setListening={setListening} speak={speak} />
        )}
      </main>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Screen 4: AI-extracted preview with price clarification             */
/* ------------------------------------------------------------------ */

function ReviewView({
  listening,
  setListening,
  speak,
}: {
  listening: boolean;
  setListening: (v: boolean | ((p: boolean) => boolean)) => void;
  speak: (t: string) => void;
}) {
  const navigate = useNavigate();
  const view = useDraftView();
  const L = view.real?.listing;
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<{ hi: string; en: string } | null>(null);

  /** Real draft → save + photo + publish → /published?id=…; the sample flow just moves on. */
  const publish = async () => {
    if (!view.real) return navigate('/published');
    if (!getStoredSeller()) return navigate('/setup?next=/preview');
    setPublishing(true);
    setPublishError(null);
    try {
      if (!navigator.onLine) {
        // No network: keep it on the phone and publish automatically when the net is back.
        await queueDraftForPublish();
        navigate('/shop?queued=1');
        return;
      }
      const id = await publishDraft();
      navigate(`/published?id=${encodeURIComponent(id)}`);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'offline') {
        try {
          await queueDraftForPublish();
          navigate('/shop?queued=1');
          return;
        } catch {
          /* fall through to the error message */
        }
      }
      setPublishError(publishErrorText(e));
      if (!getStoredSeller()) navigate('/setup?next=/preview'); // the server no longer knew this phone
    } finally {
      setPublishing(false);
    }
  };
  const chips = L
    ? [
        L.colour && {
          icon: 'palette',
          tone: 'text-error',
          label: `रंग: ${L.colour.split(',').map((c) => COLOURS[c.trim()]?.hi ?? c.trim()).join(', ')}`,
          en: `(${cap(L.colour)})`,
          dot: swatch(L.colour),
        },
        L.material && { icon: 'texture', tone: 'text-secondary', label: `सामग्री: ${cap(L.material)}`, en: '(Material)' },
        L.quantity !== null && {
          icon: 'inventory_2',
          tone: 'text-tertiary',
          label: `संख्या: ${L.quantity} ${L.unit ?? ''}`.trim(),
          en: L.unit === 'g' || L.unit === 'ml' ? '(Pack size)' : '(In stock)',
        },
      ].filter((c): c is { icon: string; tone: string; label: string; en: string; dot?: string | null } => Boolean(c))
    : [
        { icon: 'palette', tone: 'text-error', label: `रंग: ${d.color.hi}`, en: `(${d.color.en})` },
        { icon: 'texture', tone: 'text-secondary', label: `कपड़ा: ${d.material.hi}`, en: `(${d.material.enLong})` },
        { icon: 'inventory_2', tone: 'text-tertiary', label: `संख्या: ${d.stock} उपलब्ध`, en: `(${d.stock} in stock)` },
      ];
  const [a, b] = d.priceCandidates;
  const problems = view.real?.warnings.filter((w) => w.severity !== 'info') ?? [];

  return (
    <div className="flex flex-col w-full pb-[260px]">
      <OfflineBanner variant="draft" className="mb-space-md" />

      <div className="bg-surface-container-low rounded-xl p-space-md shadow-md flex flex-col gap-space-md">
        {/* Image */}
        <div className="relative w-full aspect-square rounded-xl overflow-hidden bg-surface-container-highest shadow-inner">
          <img
            alt="Handcrafted Indian Banarasi red silk dupatta with rich gold zari border"
            className="w-full h-full object-cover"
            src={view.image}
          />
          <div className="absolute top-3 left-3 bg-surface-container-lowest/90 backdrop-blur-md px-3 py-1 rounded-full flex items-center gap-1 shadow-sm">
            <span className="w-2.5 h-2.5 rounded-full bg-tertiary animate-pulse" />
            <span className="font-caption text-caption text-on-surface font-semibold">AI जादुई पहचान</span>
          </div>
          <button
            title="फोटो दोबारा लें"
            className="absolute bottom-3 right-3 bg-inverse-surface/80 text-inverse-on-surface px-3 py-1.5 rounded-full flex items-center gap-1.5 active:scale-95 text-caption font-caption backdrop-blur-sm"
            type="button"
            onClick={() => navigate('/camera')}
          >
            <Icon name="photo_camera" className="text-[18px]" />
            <span>फोटो बदलें</span>
          </button>
        </div>

        {/* Titles + Listen */}
        <div className="flex flex-col gap-space-xs">
          <div className="flex items-start justify-between gap-space-sm">
            <div className="flex-1 min-w-0">
              <h2 className="font-headline-md text-headline-md text-on-surface leading-tight" data-testid="listing-title">{view.titleLocal}</h2>
              <p className="font-label-english-secondary text-label-english-secondary text-on-surface-variant font-medium mt-0.5">
                {view.titleEn}
              </p>
            </div>
            <button
              title="पूरी जानकारी सुनिए"
              className="flex-shrink-0 h-14 px-3.5 bg-secondary text-on-secondary rounded-xl flex items-center gap-2 shadow-sm active:scale-95"
              type="button"
              onClick={() => speak(`${view.titleLocal}। ${view.description}`)}
            >
              <Icon name="volume_up" fill className="text-[24px]" />
              <div className="flex flex-col text-left">
                <span className="font-caption text-caption font-bold leading-tight">सुनिए</span>
                <span className="font-label-english-secondary text-[11px] leading-none opacity-80">Listen</span>
              </div>
            </button>
          </div>
          <div className="bg-surface-container p-space-sm rounded-xl mt-space-xs flex items-start gap-space-xs">
            <Icon name="auto_awesome" className="text-primary text-[20px] mt-0.5 flex-shrink-0" />
            <p className="font-body-md text-body-md text-on-surface leading-relaxed">{view.description}</p>
          </div>
        </div>

        {/* Extracted details */}
        <div className="flex flex-col gap-space-sm pt-space-xs">
          <div className="flex items-center justify-between">
            <span className="font-label-vernacular-primary text-label-vernacular-primary text-on-surface">सामान का विवरण</span>
            <span className="font-label-english-secondary text-label-english-secondary text-on-surface-variant">Extracted Details</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {chips.map((c) => (
              <div key={c.label} className="h-12 px-4 rounded-full bg-surface-container-highest text-on-surface flex items-center gap-2 shadow-sm">
                {'dot' in c && c.dot ? (
                  <span className="w-4 h-4 rounded-full border border-outline-variant" style={{ background: c.dot }} />
                ) : (
                  <Icon name={c.icon} fill className={`text-[20px] ${c.tone}`} />
                )}
                <span className="font-body-md text-body-md font-semibold">{c.label}</span>
                <span className="font-label-english-secondary text-label-english-secondary text-on-surface-variant">{c.en}</span>
              </div>
            ))}
          </div>

          {/* Price from the real listing, with anything the sanity checks flagged */}
          {L && (
            <div className="bg-surface-container-lowest p-space-md rounded-xl shadow-sm mt-space-xs flex flex-col gap-space-xs" data-testid="listing-price">
              <div className="flex items-baseline justify-between">
                <span className="font-label-vernacular-primary text-label-vernacular-primary text-on-surface">दाम • Price</span>
                <span className="font-headline-md text-headline-md text-primary font-bold">
                  {L.price_inr !== null ? formatINR(L.price_inr) : '—'}
                </span>
              </div>
              {problems.map((w) => (
                <div key={`${w.code}-${w.field ?? ''}`} className="flex items-start gap-2 text-on-error-container bg-error-container rounded-lg px-3 py-2">
                  <Icon name={w.severity === 'error' ? 'error' : 'warning'} className="text-[20px] shrink-0" />
                  <span className="font-caption text-caption">{w.message}</span>
                </div>
              ))}
            </div>
          )}

          {/* Clarification (sample flow) */}
          {!L && (
          <div className="bg-primary-fixed text-on-primary-fixed p-space-md rounded-xl shadow-md mt-space-xs flex flex-col gap-space-sm">
            <div className="flex items-center gap-2">
              <Icon name="warning" fill className="text-[26px] text-primary" />
              <div className="flex flex-col min-w-0">
                <span className="font-caption text-caption text-primary font-bold uppercase tracking-wider">
                  आवाज़ स्पष्टीकरण • Clarification
                </span>
                <h3 className="font-headline-sm text-headline-sm text-on-primary-fixed font-bold leading-tight">
                  दाम: ₹{a} या ₹{b}?
                </h3>
              </div>
            </div>
            <p className="font-body-md text-body-md text-on-primary-fixed leading-normal">
              ऑडियो में दाम साफ़ नहीं सुनाई दिया। कृपया नीचे बटन दबाकर सही दाम बोलें।
            </p>
            <div className="flex items-center justify-between gap-space-sm pt-space-xs">
              <button
                className="h-14 px-4 bg-surface-container-lowest text-on-surface rounded-xl flex items-center gap-2 shadow-sm active:scale-95 flex-1"
                type="button"
                onClick={() => speak(d.transcript)}
              >
                <Icon name="hearing" fill className="text-primary text-[22px]" />
                <div className="flex flex-col text-left">
                  <span className="font-caption text-caption font-bold">दाम सुनिए 🔊</span>
                  <span className="font-label-english-secondary text-label-english-secondary text-on-surface-variant">
                    Hear your recording
                  </span>
                </div>
              </button>
              <div className="h-14 px-3 bg-surface-container-lowest/80 rounded-xl flex items-center gap-1.5" aria-hidden="true">
                <span className="w-1.5 h-4 bg-primary-container rounded-full" />
                <span className="w-1.5 h-8 bg-primary rounded-full animate-pulse" />
                <span className="w-1.5 h-5 bg-primary-container rounded-full" />
                <span className="w-1.5 h-9 bg-primary rounded-full animate-pulse" />
                <span className="w-1.5 h-3 bg-primary-container rounded-full" />
              </div>
            </div>
          </div>
          )}
        </div>
      </div>

      {/* Bottom Voice Bar */}
      <div className="fixed bottom-0 inset-x-0 mx-auto max-w-app z-40 bg-surface/95 backdrop-blur-xl px-margin pt-space-sm pb-safe shadow-[0_-8px_24px_rgba(45,58,140,0.08)] flex flex-col items-center">
        <div className="bg-primary-container text-on-primary-container px-4 py-1.5 rounded-full shadow-sm flex items-center gap-1.5 mb-2 -mt-4">
          <Icon name="record_voice_over" className="text-[18px]" />
          <span className="font-caption text-caption font-bold">
            {listening ? 'सुन रहे हैं... बोलिए' : 'बोलिए: "दाम बारह सौ है"'}
          </span>
        </div>
        <div className="relative flex items-center justify-center -mt-2 mb-2">
          <MicButton
            listening={listening}
            onPress={() => setListening((l) => !l)}
            caption="SPEAK"
            ariaLabel="बोलकर दाम साफ़ करें"
            className="active:scale-90"
          />
        </div>
        {publishError && (
          <div role="alert" data-testid="publish-error" className="w-full mb-1 px-3 py-2 rounded-lg bg-error-container text-on-error-container flex flex-col">
            <span className="font-caption text-caption font-bold">{publishError.hi}</span>
            <span className="font-label-english-secondary text-[11px]">{publishError.en}</span>
          </div>
        )}
        <div className="w-full grid grid-cols-2 gap-space-sm mt-1 mb-2">
          <button
            className="h-14 bg-surface-container-high text-secondary rounded-xl flex items-center justify-center gap-2 active:scale-95 shadow-sm"
            type="button"
            onClick={() => setListening(true)}
          >
            <Icon name="edit_note" className="text-[24px]" />
            <div className="flex flex-col text-left">
              <span className="font-label-vernacular-primary text-body-md font-bold leading-none">बदलो 🎤</span>
              <span className="font-label-english-secondary text-[11px] text-on-surface-variant font-medium leading-tight">
                Edit with voice
              </span>
            </div>
          </button>
          <button
            data-testid="publish"
            disabled={publishing}
            className="h-14 bg-tertiary text-on-tertiary rounded-xl flex items-center justify-center gap-2 active:scale-95 shadow-md disabled:opacity-70"
            type="button"
            onClick={publish}
          >
            <Icon name={publishing ? 'progress_activity' : 'check_circle'} fill={!publishing} className={`text-[24px] ${publishing ? 'animate-spin' : ''}`} />
            <div className="flex flex-col text-left">
              <span className="font-label-vernacular-primary text-body-md font-bold leading-none">हाँ, सब सही है ✓</span>
              <span className="font-label-english-secondary text-[11px] text-on-tertiary/90 font-medium leading-tight">
                Confirm &amp; Publish
              </span>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Screen 5: after the voice edit "दाम पंद्रह सौ कर दो"                 */
/* ------------------------------------------------------------------ */

function EditedView({
  listening,
  setListening,
  onReplay,
}: {
  listening: boolean;
  setListening: (v: boolean | ((p: boolean) => boolean)) => void;
  onReplay: () => void;
}) {
  const navigate = useNavigate();
  const { newPrice, utteranceHi, utteranceEn } = d.voiceEdit;
  const details = [
    {
      label: 'रंग / Color',
      value: (
        <>
          <span className="w-3 h-3 rounded-full inline-block" style={{ backgroundColor: d.color.swatch }} />
          {d.color.hi} ({d.color.en})
        </>
      ),
    },
    { label: 'कपड़ा / Material', value: `${d.material.hi} (${d.material.en})` },
    { label: 'स्टॉक / Stock', value: `${d.stock} पीस (Units)` },
  ];

  return (
    <div className="flex flex-col w-full pb-32">
      {/* Success toast */}
      <div className="w-full bg-tertiary text-on-tertiary rounded-xl p-space-sm shadow-md flex items-center justify-between mb-space-sm animate-bounce" role="status">
        <div className="flex items-center gap-space-xs min-w-0">
          <div className="w-10 h-10 rounded-full bg-tertiary-fixed text-on-tertiary-fixed flex items-center justify-center shrink-0">
            <Icon name="check" className="text-[24px]" />
          </div>
          <div className="flex flex-col min-w-0 pl-1">
            <span className="font-label-vernacular-primary text-body-lg text-on-tertiary leading-tight truncate">
              दाम बदलकर ₹{newPrice} कर दिया गया!
            </span>
            <span className="font-label-english-secondary text-label-english-secondary text-on-tertiary/90">
              Price updated to ₹{newPrice}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0 bg-on-tertiary/20 px-2 py-1.5 rounded-lg">
          <Icon name="graphic_eq" className="text-[20px] text-tertiary-fixed animate-pulse" />
        </div>
      </div>

      {/* What the seller said */}
      <div className="w-full flex items-center justify-end mb-space-sm">
        <div className="bg-secondary text-on-secondary rounded-2xl rounded-tr-none px-space-md py-space-sm shadow-sm flex items-center gap-space-xs max-w-[85%]">
          <Icon name="mic" className="text-[20px] text-secondary-fixed shrink-0" />
          <div className="flex flex-col">
            <span className="font-label-vernacular-primary text-caption text-on-secondary">"{utteranceHi}"</span>
            <span className="font-label-english-secondary text-[12px] leading-tight text-on-secondary/80">{utteranceEn}</span>
          </div>
        </div>
      </div>

      {/* Spoken confirmation */}
      <div className="w-full bg-surface-container-lowest rounded-xl p-space-sm shadow-sm flex items-center gap-space-sm mb-space-sm">
        <div className="w-12 h-12 rounded-full bg-primary-fixed text-on-primary-fixed flex items-center justify-center shrink-0 animate-pulse">
          <Icon name="volume_up" className="text-[24px]" />
        </div>
        <div className="flex flex-col flex-1 min-w-0">
          <div className="flex items-center gap-1">
            <span className="font-label-vernacular-primary text-caption text-primary">{confirmText}</span>
            <Icon name="verified" className="text-[16px] text-primary" />
          </div>
          <span className="font-label-english-secondary text-[12px] text-on-surface-variant">
            {seller.honorificEn}, new price ₹{newPrice} is set
          </span>
        </div>
        <button
          aria-label="Replay audio guide"
          className="w-10 h-10 rounded-lg bg-surface-container flex items-center justify-center text-on-surface-variant active:scale-95"
          type="button"
          onClick={onReplay}
        >
          <Icon name="replay" className="text-[20px]" />
        </button>
      </div>

      {/* Listing card */}
      <div className="w-full bg-surface-container-lowest rounded-xl p-space-md shadow-md flex flex-col gap-space-md relative overflow-hidden">
        <div className="flex gap-space-sm items-start">
          <div className="w-20 h-20 rounded-xl overflow-hidden shrink-0 shadow-inner bg-surface-container relative">
            <img alt="बनारसी लाल सिल्क दुपट्टा" className="w-full h-full object-cover" src={d.image} />
            <div className="absolute bottom-1 right-1 bg-inverse-surface/80 rounded-full p-0.5 text-inverse-on-surface flex items-center justify-center">
              <Icon name="photo_camera" className="text-[14px]" />
            </div>
          </div>
          <div className="flex flex-col flex-1 min-w-0">
            <div className="flex items-center justify-between">
              <span className="bg-primary-fixed text-on-primary-fixed text-label-english-secondary font-label-english-secondary px-2 py-0.5 rounded-full inline-block">
                बदलाव जारी • Editing
              </span>
              <span className="font-caption text-caption text-on-surface-variant">ID: {d.displayId}</span>
            </div>
            <h2 className="font-headline-sm text-headline-sm text-on-surface truncate mt-1">{d.shortTitleHi}</h2>
            <span className="font-label-english-secondary text-label-english-secondary text-on-surface-variant">{d.shortTitleEn}</span>
          </div>
        </div>

        <div className="w-full bg-tertiary-fixed/30 rounded-xl p-space-sm flex items-center justify-between shadow-sm relative">
          <div className="flex items-center gap-space-sm">
            <div className="w-12 h-12 rounded-xl bg-tertiary text-on-tertiary flex items-center justify-center shrink-0">
              <Icon name="currency_rupee" className="text-[26px]" />
            </div>
            <div className="flex flex-col">
              <div className="flex items-center gap-1.5">
                <span className="font-headline-md text-headline-md text-tertiary">₹{newPrice}</span>
                <span className="bg-tertiary text-on-tertiary text-[11px] font-bold px-2 py-0.5 rounded-full flex items-center gap-0.5">
                  <Icon name="check_circle" className="text-[12px]" />
                  नया दाम
                </span>
              </div>
              <span className="font-caption text-caption text-on-surface-variant line-through">पुराना दाम: ₹{d.heardPrice}</span>
            </div>
          </div>
          <button
            aria-label="Edit price again"
            className="px-3 py-2 rounded-lg bg-surface-container-lowest text-primary font-bold text-caption flex items-center gap-1 shadow-sm active:scale-95"
            type="button"
            onClick={() => setListening(true)}
          >
            <Icon name="edit" className="text-[18px]" />
            <span>बदलें</span>
          </button>
        </div>

        <div className="w-full flex flex-col gap-space-xs">
          <span className="font-caption text-caption text-on-surface-variant font-semibold">अन्य विवरण (Other details):</span>
          <div className="grid grid-cols-3 gap-space-xs">
            {details.map((x) => (
              <div key={x.label} className="bg-surface-container rounded-lg p-space-xs flex flex-col items-center justify-center text-center">
                <span className="font-label-english-secondary text-[11px] text-on-surface-variant">{x.label}</span>
                <span className="font-label-vernacular-primary text-caption text-on-surface flex items-center gap-1 mt-0.5">{x.value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="w-full mt-space-md flex flex-col gap-space-sm">
        <button
          className="w-full h-14 bg-tertiary text-on-tertiary rounded-xl font-label-vernacular-primary text-headline-sm flex items-center justify-center gap-space-xs shadow-md active:scale-95"
          type="button"
          onClick={() => navigate('/published')}
        >
          <Icon name="storefront" className="text-[26px]" />
          <div className="flex flex-col text-left">
            <span className="leading-none text-[18px]">दुकान में जोड़ें (Confirm &amp; Publish)</span>
            <span className="font-label-english-secondary text-[12px] opacity-90 leading-tight">Ready to sell online</span>
          </div>
          <Icon name="arrow_forward" className="text-[24px] ml-auto pr-1" />
        </button>
        <button
          className="w-full h-14 bg-surface-container-high text-on-surface rounded-xl font-label-vernacular-primary text-body-lg flex items-center justify-center gap-space-xs active:scale-95"
          type="button"
          onClick={() => setListening(true)}
        >
          <Icon name="mic" className="text-[24px] text-primary" />
          <div className="flex flex-col text-left">
            <span className="leading-none text-[16px] text-on-surface">कुछ और बदलना है?</span>
            <span className="font-label-english-secondary text-[12px] text-on-surface-variant leading-tight">
              Change something else (e.g. stock, color)
            </span>
          </div>
        </button>
      </div>

      {/* Floating listening mic */}
      <div className="fixed bottom-4 inset-x-0 mx-auto max-w-app flex flex-col items-center justify-center pointer-events-none z-30">
        <div className="pointer-events-auto flex flex-col items-center">
          <div className="mb-2 bg-inverse-surface text-inverse-on-surface px-4 py-1 rounded-full shadow-lg flex items-center gap-1.5 animate-pulse">
            <span className="w-2.5 h-2.5 rounded-full bg-primary-container animate-ping" />
            <span className="font-label-vernacular-primary text-caption text-inverse-on-surface">
              {listening ? 'सुन रहे हैं... बोलिए (Listening)' : 'माइक दबाकर बोलिए (Tap to speak)'}
            </span>
          </div>
          <MicButton
            listening={listening}
            onPress={() => setListening((l) => !l)}
            iconClassName="text-[44px]"
            ariaLabel={listening ? 'Microphone active' : 'Start microphone'}
          />
        </div>
      </div>
    </div>
  );
}
