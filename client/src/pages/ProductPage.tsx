import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { BackHeader } from '../components/AppHeader';
import { Icon } from '../components/Icon';
import { PublicListing, WhatsAppGlyph } from '../components/PublicListing';
import { formatINR, getProduct, images, seller, type Product } from '../data/mock';
import { useSpeech } from '../hooks/useSpeech';
import { fetchListing, type ListingView } from '../shop/api';

const STORY = `नमस्ते, मैं ${seller.name} हूँ। मैं वाराणसी के चिरईगांव में बुनकरी करती हूँ और सखी शक्ति स्वयं सहायता समूह से जुड़ी हूँ।`;

/** /p/:id — a published listing from the server, or one of the design's sample products. */
export default function ProductPage() {
  const { id } = useParams();
  const sample = getProduct(id);
  const [listing, setListing] = useState<ListingView | null>(null);
  const [state, setState] = useState<'loading' | 'done' | 'missing'>(sample ? 'done' : 'loading');

  useEffect(() => {
    if (!id || sample) return;
    let live = true;
    setState('loading');
    fetchListing(id)
      .then((l) => live && (setListing(l), setState('done')))
      .catch(() => live && setState('missing'));
    return () => {
      live = false;
    };
  }, [id, sample]);

  if (listing) return <PublicListing listing={listing} />;
  if (sample) return <SampleProduct product={sample} />;
  if (state === 'loading') {
    return (
      <>
        <BackHeader title="Bolo Becho" fallback="/" />
        <main className="flex-1 flex flex-col items-center justify-center px-margin pt-20 gap-space-sm" role="status">
          <Icon name="progress_activity" className="text-[40px] text-primary animate-spin" />
          <span className="font-caption text-caption text-on-surface-variant">लोड हो रहा है… Loading</span>
        </main>
      </>
    );
  }
  return (
      <>
        <BackHeader title="Item Preview" fallback="/shop" />
        <main className="flex-1 flex flex-col items-center justify-center px-margin pt-20 text-center gap-space-sm">
          <Icon name="search_off" className="text-[48px] text-outline" />
          <h2 className="font-headline-sm text-headline-sm">यह सामान नहीं मिला</h2>
          <p className="font-caption text-caption text-on-surface-variant">This item could not be found.</p>
          <Link to="/shop" className="mt-2 h-14 px-space-md rounded-xl bg-secondary text-on-secondary flex items-center gap-2 font-label-vernacular-primary">
            <Icon name="storefront" className="text-[24px]" /> मेरी दुकान
          </Link>
        </main>
      </>
  );
}

function SampleProduct({ product: p }: { product: Product }) {
  const { speak, stop, speaking } = useSpeech();
  const [lang, setLang] = useState<'hi' | 'en'>('hi');
  const [liked, setLiked] = useState(true);
  const [askOpen, setAskOpen] = useState(false);
  const [shared, setShared] = useState(false);

  const inStock = p.stock > 0;
  const discount = Math.round((1 - p.price / p.mrp) * 100);
  const url = `${window.location.origin}/p/${p.id}`;
  const orderText = encodeURIComponent(`Namaste, I want to order the ${p.publicSubtitle.split(' •')[0]} (₹${p.price}) — ${url}`);
  const askText = encodeURIComponent(`Namaste ${seller.honorificEn}, I have a question about ${p.titleEn}: `);

  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: p.titleHi, text: p.publicSubtitle, url });
      else {
        await navigator.clipboard?.writeText(url);
        setShared(true);
        window.setTimeout(() => setShared(false), 2000);
      }
    } catch {
      /* user cancelled */
    }
  };

  return (
    <>
      <BackHeader title="Item Preview" fallback="/shop" speakText={`${p.titleHi}। दाम ${p.price} रुपये।`} />
      <main className="flex-1 flex flex-col relative w-full px-margin pt-20 pb-safe bg-surface">
        <div className="flex flex-col w-full pb-32">
          {/* Trust strip */}
          <div className="flex items-center justify-between py-space-sm px-gutter bg-surface-container-low rounded-xl mb-space-md shadow-sm">
            <div className="flex items-center gap-space-xs">
              <img alt="Bolo Becho Logo" className="w-7 h-7 object-contain rounded-lg" src={images.logo} />
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-tertiary-fixed text-on-tertiary-fixed font-caption text-caption font-semibold">
                <Icon name="verified" fill className="text-[16px]" />
                प्रमाणित कारीगर
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-container-highest text-on-surface-variant font-label-english-secondary text-label-english-secondary shadow-sm active:scale-95 transition-transform"
                type="button"
                title="Switch language"
                onClick={() => setLang((l) => (l === 'hi' ? 'en' : 'hi'))}
              >
                <Icon name="translate" className="text-[16px]" />
                <span>{lang === 'hi' ? 'हिन्दी / EN' : 'EN / हिन्दी'}</span>
              </button>
              <button
                aria-label="Share item"
                className="w-8 h-8 rounded-full bg-surface-container flex items-center justify-center text-on-surface-variant active:scale-90 transition-transform"
                type="button"
                onClick={share}
              >
                <Icon name={shared ? 'check' : 'share'} className="text-[18px]" />
              </button>
            </div>
          </div>

          {/* Hero image */}
          <div className="relative w-full rounded-2xl overflow-hidden bg-surface-container shadow-md mb-space-md">
            <div className="relative aspect-square w-full">
              <img alt={p.publicSubtitle} className={`w-full h-full object-cover ${inStock ? '' : 'grayscale-[30%]'}`} src={p.image} />
              <div className="absolute top-3 left-3 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface-container-lowest/90 backdrop-blur-md text-primary font-caption text-caption font-bold shadow-sm">
                <Icon name="workspace_premium" fill className="text-[18px]" />
                <span>{p.heroBadge}</span>
              </div>
              <button
                aria-label="Save to favorites"
                aria-pressed={liked}
                className="absolute top-3 right-3 w-10 h-10 rounded-full bg-surface-container-lowest/90 backdrop-blur-md flex items-center justify-center text-error shadow-sm active:scale-90 transition-transform"
                type="button"
                onClick={() => setLiked((v) => !v)}
              >
                <Icon name="favorite" fill={liked} className="text-[22px]" />
              </button>
            </div>
            <div className="absolute bottom-3 left-0 right-0 flex items-center justify-center gap-1.5" aria-hidden="true">
              <span className="w-6 h-2 rounded-full bg-primary-container shadow-sm" />
              <span className="w-2 h-2 rounded-full bg-surface-container-lowest/70 backdrop-blur-sm" />
              <span className="w-2 h-2 rounded-full bg-surface-container-lowest/70 backdrop-blur-sm" />
            </div>
          </div>

          {/* Title & price */}
          <div className="bg-surface-container-low rounded-2xl p-space-md shadow-sm mb-space-md flex flex-col gap-space-xs">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-primary-fixed text-on-primary-fixed font-label-english-secondary text-label-english-secondary font-bold">
                {p.certification}
              </span>
              <span className="flex items-center text-primary font-caption text-caption font-semibold">
                <Icon name="star" fill className="text-[16px]" />
                {p.rating} ({p.ratingCount})
              </span>
            </div>
            <h2 className="font-headline-md text-headline-md text-on-surface mt-1">{lang === 'hi' ? (p.fullTitleHi ?? p.titleHi) : p.titleEn}</h2>
            <p className="font-caption text-caption text-on-surface-variant font-medium">{lang === 'hi' ? p.publicSubtitle : (p.fullTitleHi ?? p.titleHi)}</p>
            <div className="flex items-baseline gap-3 pt-2">
              <span className="font-display-hero text-display-hero text-primary font-bold">{formatINR(p.price)}</span>
              <span className="font-body-md text-body-md text-outline line-through">{formatINR(p.mrp)}</span>
              <span className="px-2 py-0.5 rounded-md bg-tertiary-container/30 text-on-tertiary-container font-caption text-caption font-bold">
                {discount}% छूट
              </span>
            </div>
            {!inStock && (
              <span className="self-start mt-1 px-2.5 py-1 rounded-full bg-error-container text-on-error-container font-caption text-[12px] font-bold flex items-center gap-1">
                <Icon name="warning" className="text-[14px]" />
                स्टॉक ख़त्म (Out of stock)
              </span>
            )}
            <div className="grid grid-cols-2 gap-space-xs pt-3 mt-1">
              <div className="flex items-center gap-2 p-2.5 rounded-xl bg-surface-container">
                <div className="w-8 h-8 rounded-lg bg-tertiary-container/20 text-tertiary flex items-center justify-center shrink-0">
                  <Icon name="local_shipping" className="text-[20px]" />
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="font-caption text-caption font-bold text-on-surface leading-tight">मुफ़्त डिलीवरी</span>
                  <span className="font-label-english-secondary text-label-english-secondary text-on-surface-variant truncate">Free Delivery</span>
                </div>
              </div>
              <div className="flex items-center gap-2 p-2.5 rounded-xl bg-surface-container">
                <div className="w-8 h-8 rounded-lg bg-primary-container/20 text-primary flex items-center justify-center shrink-0">
                  <Icon name="pan_tool" className="text-[20px]" />
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="font-caption text-caption font-bold text-on-surface leading-tight">हस्तनिर्मित गारंटी</span>
                  <span className="font-label-english-secondary text-label-english-secondary text-on-surface-variant truncate">Handmade Guarantee</span>
                </div>
              </div>
            </div>
          </div>

          {/* Artisan */}
          <div className="bg-surface-container-low rounded-2xl p-space-md shadow-sm mb-space-md flex flex-col gap-space-sm">
            <div className="flex items-center justify-between">
              <span className="font-label-english-secondary text-label-english-secondary text-on-surface-variant font-bold uppercase tracking-wider">
                कारीगर का परिचय / Artisan Profile
              </span>
              <span className="flex items-center gap-1 font-caption text-caption text-tertiary font-bold">
                <Icon name="check_circle" fill className="text-[16px]" />
                स्व-सहायता समूह
              </span>
            </div>
            <div className="flex items-start gap-space-sm">
              <div className="relative shrink-0">
                <img alt={`${seller.name} - बुनकर कारीगर`} className="w-16 h-16 rounded-2xl object-cover shadow-sm" src={seller.avatar} />
                <span className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-tertiary text-on-tertiary flex items-center justify-center shadow">
                  <Icon name="handshake" className="text-[14px]" />
                </span>
              </div>
              <div className="flex flex-col min-w-0 flex-1">
                <h3 className="font-headline-sm text-headline-sm text-on-surface truncate">
                  {seller.name} ({seller.nameEn})
                </h3>
                <p className="font-caption text-caption text-on-surface-variant flex items-center gap-1 mt-0.5">
                  <Icon name="location_on" className="text-[16px] text-primary shrink-0" />
                  <span className="truncate">{seller.location}</span>
                </p>
                <p className="font-label-english-secondary text-label-english-secondary text-secondary font-semibold mt-0.5 truncate">{seller.shg}</p>
              </div>
            </div>
            <div className="flex items-center justify-between p-3 rounded-xl bg-surface-container shadow-inner">
              <div className="flex items-center gap-3">
                <button
                  aria-label={`Listen to ${seller.nameEn}'s story`}
                  className={`w-11 h-11 rounded-full text-on-secondary flex items-center justify-center shadow-md active:scale-95 transition-transform ${
                    speaking ? 'bg-tertiary' : 'bg-secondary'
                  }`}
                  type="button"
                  onClick={() => (speaking ? stop() : speak(STORY))}
                >
                  <Icon name={speaking ? 'pause' : 'play_arrow'} fill className="text-[24px]" />
                </button>
                <div className="flex flex-col">
                  <span className="font-caption text-caption font-bold text-on-surface">{seller.honorific} की कहानी सुनें 🔊</span>
                  <span className="font-label-english-secondary text-label-english-secondary text-on-surface-variant">
                    Hear artisan's own voice ({seller.storyDuration})
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1 pr-2" aria-hidden="true">
                <span className="w-1 h-3 rounded-full bg-secondary-container animate-pulse" />
                <span className="w-1 h-6 rounded-full bg-secondary" />
                <span className="w-1 h-4 rounded-full bg-secondary-container" />
                <span className="w-1 h-7 rounded-full bg-secondary" />
                <span className="w-1 h-2 rounded-full bg-secondary-container" />
              </div>
            </div>
          </div>

          {/* ONDC trust */}
          <div className="bg-surface-container-low rounded-2xl p-space-md shadow-sm mb-space-md flex flex-col gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-tertiary-fixed text-on-tertiary-fixed flex items-center justify-center shrink-0">
                <Icon name="verified_user" className="text-[22px]" />
              </div>
              <div className="flex flex-col min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-caption text-caption font-bold text-on-surface">ONDC नेटवर्क प्रमाणित भरोसा</span>
                  <span className="px-1.5 rounded bg-tertiary-container/30 text-on-tertiary-container font-label-english-secondary text-label-english-secondary font-bold">
                    100% सुरक्षित
                  </span>
                </div>
                <span className="font-label-english-secondary text-label-english-secondary text-on-surface-variant truncate">
                  अनुमानित डिलीवरी: 3-5 दिन • सुरक्षित डिजिटल भुगतान
                </span>
              </div>
            </div>
            <div className="flex items-center justify-between pt-2 px-1 text-on-surface-variant">
              <span className="flex items-center gap-1.5 font-label-english-secondary text-label-english-secondary">
                <Icon name="replay" className="text-[16px] text-tertiary" />7 दिन की आसान वापसी
              </span>
              <span className="flex items-center gap-1.5 font-label-english-secondary text-label-english-secondary">
                <Icon name="credit_card" className="text-[16px] text-primary" />
                कैश ऑन डिलीवरी उपलब्ध
              </span>
            </div>
          </div>

          {/* Ask seller */}
          <div className="bg-surface-container-low rounded-2xl p-space-md shadow-sm mb-space-md flex flex-col gap-space-sm">
            <div className="flex items-center gap-2">
              <Icon name="forum" className="text-secondary text-[22px]" />
              <h3 className="font-headline-sm text-headline-sm text-on-surface">दुकानदार से बात करें (Ask Seller)</h3>
            </div>
            <p className="font-caption text-caption text-on-surface-variant -mt-1">
              साइज, रंग या कपड़े के बारे में कोई भी सवाल बेझिझक सीधे पूछें:
            </p>
            <div className="grid grid-cols-2 gap-space-xs pt-1">
              <button
                className="flex flex-col items-center justify-center p-space-sm rounded-xl bg-surface-container-high text-on-surface active:bg-primary-fixed active:text-on-primary-fixed transition-colors shadow-sm gap-1 text-center"
                type="button"
                aria-expanded={askOpen}
                onClick={() => setAskOpen((o) => !o)}
              >
                <div className="w-10 h-10 rounded-full bg-primary-container text-on-primary flex items-center justify-center shadow">
                  <Icon name="mic" className="text-[22px]" />
                </div>
                <span className="font-caption text-caption font-bold text-on-surface mt-1 leading-snug">माइक से पूछें 🎤</span>
                <span className="font-label-english-secondary text-label-english-secondary text-on-surface-variant">Voice message</span>
              </button>
              <a
                className="flex flex-col items-center justify-center p-space-sm rounded-xl bg-surface-container-high text-on-surface active:bg-secondary-fixed active:text-on-secondary-fixed transition-colors shadow-sm gap-1 text-center"
                href={`https://wa.me/?text=${askText}`}
                rel="noopener noreferrer"
                target="_blank"
              >
                <div className="w-10 h-10 rounded-full bg-secondary text-on-secondary flex items-center justify-center shadow">
                  <Icon name="chat" className="text-[22px]" />
                </div>
                <span className="font-caption text-caption font-bold text-on-surface mt-1 leading-snug">मैसेज लिखें 💬</span>
                <span className="font-label-english-secondary text-label-english-secondary text-on-surface-variant">Text message</span>
              </a>
            </div>
            {askOpen && (
              <div className="flex flex-col items-center p-space-sm rounded-xl bg-surface-container text-center gap-2">
                <div className="flex items-center gap-2 text-primary font-caption text-caption font-bold">
                  <span className="w-2.5 h-2.5 rounded-full bg-primary animate-ping" />
                  बोलिए, आपका सवाल रिकॉर्ड हो रहा है...
                </div>
                <p className="font-label-english-secondary text-label-english-secondary text-on-surface-variant">
                  "नमस्ते {seller.honorific}, क्या इसमें पीला रंग मिल सकता है?"
                </p>
                <button
                  className="px-4 py-1.5 rounded-full bg-primary text-on-primary font-caption text-caption font-bold shadow active:scale-95"
                  onClick={() => setAskOpen(false)}
                  type="button"
                >
                  भेजें (Send Voice Note)
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Bottom conversion bar */}
        <div className="fixed bottom-0 inset-x-0 mx-auto max-w-app z-40 bg-surface/95 backdrop-blur-xl shadow-[0_-8px_24px_rgba(45,58,140,0.12)] px-margin py-3 pb-safe">
          <div className="max-w-md mx-auto flex flex-col gap-2">
            {inStock ? (
              <a
                className="w-full h-[60px] rounded-2xl bg-whatsapp text-white font-headline-sm text-headline-sm flex items-center justify-center gap-3 shadow-lg active:scale-[0.98] transition-all hover:brightness-105"
                href={`https://wa.me/?text=${orderText}`}
                rel="noopener noreferrer"
                target="_blank"
              >
                <WhatsAppGlyph />
                <div className="flex flex-col text-left leading-tight">
                  <span className="font-label-vernacular-primary text-label-vernacular-primary tracking-wide text-white">व्हाट्सएप पर ऑर्डर करें</span>
                  <span className="font-label-english-secondary text-label-english-secondary text-white font-medium">Order directly on WhatsApp</span>
                </div>
              </a>
            ) : (
              <div
                aria-disabled="true"
                className="w-full h-[60px] rounded-2xl bg-surface-container-highest text-on-surface-variant flex items-center justify-center gap-3"
              >
                <Icon name="block" className="text-[26px]" />
                <div className="flex flex-col text-left leading-tight">
                  <span className="font-label-vernacular-primary text-label-vernacular-primary">स्टॉक ख़त्म</span>
                  <span className="font-label-english-secondary text-label-english-secondary">Out of stock</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    </>
  );
}
