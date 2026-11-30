import { useState } from 'react';
import { COLOURS, swatch } from '../data/colours';
import { formatINR, getLanguage, images } from '../data/mock';
import { useSpeech } from '../hooks/useSpeech';
import { ApiError, publishListing, whatsappOrderLink, whatsappShareLink, type ListingView } from '../shop/api';
import { BackHeader } from './AppHeader';
import { Icon } from './Icon';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const UNIT_HI: Record<string, string> = { piece: 'पीस', set: 'सेट', pair: 'जोड़ी', box: 'डिब्बा', dozen: 'दर्जन', g: 'ग्राम', kg: 'किलो', ml: 'ml', litre: 'लीटर', metre: 'मीटर' };

/**
 * Public page for a published listing (/p/:id): big photo, both languages, price, seller's village,
 * "Order on WhatsApp" (wa.me to the seller, message prefilled) and "Share on WhatsApp".
 * Shows only what the seller actually said: no ratings, discounts or delivery promises.
 */
export function PublicListing({ listing: initial }: { listing: ListingView }) {
  const [l, setL] = useState(initial);
  const f = l.fields;
  const [publishing, setPublishing] = useState(false);
  const [publishProblem, setPublishProblem] = useState<string | null>(null);
  const isOwnerDraft = l.status === 'draft' && l.transcript !== undefined;
  const canOrder = !l.demo && /^\d{10}$/.test(l.seller.phone);
  const publish = async () => {
    setPublishing(true);
    setPublishProblem(null);
    try {
      setL(await publishListing(l.id));
    } catch (e) {
      setPublishProblem(e instanceof ApiError && e.problems.length ? e.problems.map((p) => p.message).join(' • ') : 'पब्लिश नहीं हुआ (Could not publish)');
    } finally {
      setPublishing(false);
    }
  };
  const { speak, speaking, stop } = useSpeech();
  const sellerLang = getLanguage(l.seller.language.split('-')[0]);
  const hasLocal = sellerLang.code !== 'en' && f.title_local !== f.title_en;
  const [lang, setLang] = useState<'local' | 'en'>(hasLocal ? 'local' : 'en');
  const local = lang === 'local';

  const loose = f.unit === 'g' || f.unit === 'ml' || f.unit === 'kg' || f.unit === 'litre';
  const inStock = f.quantity === null || f.quantity > 0;
  const title = local ? f.title_local : f.title_en;
  const otherTitle = local ? f.title_en : f.title_local;
  const desc = local ? f.description_local : f.description_en;
  const otherDesc = local ? f.description_en : f.description_local;

  const details = [
    f.colour && {
      icon: 'palette',
      label: local && sellerLang.code !== 'kn' ? f.colour.split(',').map((c) => COLOURS[c.trim()]?.hi ?? c.trim()).join(', ') : cap(f.colour),
      dot: swatch(f.colour),
    },
    f.material && { icon: 'texture', label: cap(f.material) },
    f.size && { icon: 'straighten', label: f.size },
    f.handmade && { icon: 'pan_tool', label: local && sellerLang.code !== 'kn' ? 'हाथ से बना' : 'Handmade' },
    ...f.features.filter((x) => x !== 'handmade').map((x) => ({ icon: 'auto_awesome', label: cap(x) })),
  ].filter(Boolean) as Array<{ icon: string; label: string; dot?: string | null }>;

  const listen = () => (speaking ? stop() : speak(`${f.title_local}। ${f.description_local}`, sellerLang.ttsLang));

  return (
    <>
      <BackHeader title="Bolo Becho" fallback="/" speakText={`${f.title_local}। ${f.price_inr !== null ? `दाम ${f.price_inr} रुपये।` : ''}`} />
      <main className="flex-1 flex flex-col relative w-full px-margin pt-20 pb-safe bg-surface">
        <div className="flex flex-col w-full pb-48 gap-space-md" data-testid="public-listing">
          {isOwnerDraft && (
            <div className="w-full rounded-xl bg-primary-fixed text-on-primary-fixed p-space-sm flex flex-col gap-2 shadow-sm" data-testid="draft-banner">
              <div className="flex items-center gap-2">
                <Icon name="edit_note" className="text-[24px]" />
                <div className="flex flex-col">
                  <span className="font-caption text-caption font-bold">यह ड्राफ़्ट है — ग्राहकों को अभी नहीं दिखता</span>
                  <span className="font-label-english-secondary text-label-english-secondary">Draft: only you can see it. Check the details, then publish.</span>
                </div>
              </div>
              <button
                type="button"
                onClick={publish}
                disabled={publishing}
                className="min-h-[48px] rounded-lg bg-tertiary text-on-tertiary font-caption text-caption font-bold flex items-center justify-center gap-2 active:scale-95 disabled:opacity-60"
              >
                <Icon name={publishing ? 'progress_activity' : 'publish'} className={`text-[20px] ${publishing ? 'animate-spin' : ''}`} />
                पब्लिश करें • Publish
              </button>
              {publishProblem && (
                <span role="alert" className="font-caption text-caption text-error font-bold">
                  {publishProblem}
                </span>
              )}
            </div>
          )}
          {l.demo && (
            <div className="w-full rounded-xl bg-surface-container-high text-on-surface px-space-sm py-2 flex items-center gap-2" data-testid="demo-banner">
              <Icon name="info" className="text-[22px] text-secondary" />
              <span className="font-caption text-caption font-semibold">नमूना लिस्टिंग — ऑर्डर बंद है • Demo listing: ordering is turned off</span>
            </div>
          )}
          {/* Brand + language */}
          <div className="flex items-center justify-between py-space-sm px-gutter bg-surface-container-low rounded-xl shadow-sm">
            <div className="flex items-center gap-space-xs">
              <img alt="Bolo Becho" className="w-7 h-7 object-contain rounded-lg" src={images.logo} />
              <span className="font-caption text-caption font-semibold text-on-surface-variant">बोलो बेचो • Bolo Becho</span>
            </div>
            {hasLocal && (
              <button
                className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-container-highest text-on-surface-variant font-label-english-secondary text-label-english-secondary shadow-sm active:scale-95"
                type="button"
                title="Switch language"
                data-testid="lang-toggle"
                onClick={() => setLang((x) => (x === 'local' ? 'en' : 'local'))}
              >
                <Icon name="translate" className="text-[16px]" />
                <span>{local ? `${sellerLang.native} / EN` : `EN / ${sellerLang.native}`}</span>
              </button>
            )}
          </div>

          {/* Big photo */}
          <div className="relative w-full aspect-square rounded-2xl overflow-hidden bg-surface-container shadow-md">
            {l.photo_url ? (
              <img alt={f.title_en} className={`w-full h-full object-cover ${inStock ? '' : 'grayscale-[40%]'}`} src={l.photo_url} />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-outline">
                <Icon name="image" className="text-[64px]" />
              </div>
            )}
            {f.handmade && (
              <div className="absolute top-3 left-3 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface-container-lowest/90 backdrop-blur-md text-primary font-caption text-caption font-bold shadow-sm">
                <Icon name="pan_tool" fill className="text-[18px]" />
                <span>हाथ से बना • Handmade</span>
              </div>
            )}
          </div>

          {/* Title, description, price — both languages */}
          <div className="bg-surface-container-low rounded-2xl p-space-md shadow-sm flex flex-col gap-space-xs">
            <div className="flex items-start justify-between gap-space-sm">
              <div className="min-w-0">
                <h1 className="font-headline-md text-headline-md text-on-surface" data-testid="public-title">{title}</h1>
                {hasLocal && <p className="font-caption text-caption text-on-surface-variant font-medium" data-testid="public-subtitle">{otherTitle}</p>}
              </div>
              <button
                aria-label="सुनिए / Listen"
                className={`shrink-0 w-12 h-12 rounded-full text-on-secondary flex items-center justify-center shadow-md active:scale-95 ${speaking ? 'bg-tertiary' : 'bg-secondary'}`}
                type="button"
                onClick={listen}
              >
                <Icon name={speaking ? 'pause' : 'volume_up'} fill className="text-[24px]" />
              </button>
            </div>
            <div className="flex items-baseline gap-2 pt-1">
              <span className="font-display-hero text-display-hero text-primary font-bold" data-testid="public-price">
                {f.price_inr !== null ? formatINR(f.price_inr) : '—'}
              </span>
              {f.quantity !== null && f.unit && (
                <span className="font-body-md text-body-md text-on-surface-variant">
                  / {loose ? `${f.quantity} ${f.unit}` : local && sellerLang.code !== 'kn' ? (UNIT_HI[f.unit] ?? f.unit) : f.unit}
                </span>
              )}
            </div>
            {!loose && f.quantity !== null && (
              <span
                className={`self-start px-2.5 py-1 rounded-full font-caption text-[12px] font-bold flex items-center gap-1 ${
                  inStock ? 'bg-tertiary-fixed text-on-tertiary-container' : 'bg-error-container text-on-error-container'
                }`}
                data-testid="public-stock"
              >
                <Icon name={inStock ? 'inventory_2' : 'warning'} className="text-[14px]" />
                {inStock ? `${f.quantity} उपलब्ध • ${f.quantity} in stock` : 'स्टॉक ख़त्म • Out of stock'}
              </span>
            )}
            <p className="font-body-md text-body-md text-on-surface leading-relaxed pt-2">{desc}</p>
            {hasLocal && otherDesc !== desc && <p className="font-caption text-caption text-on-surface-variant leading-relaxed">{otherDesc}</p>}
            {details.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-2">
                {details.map((d) => (
                  <span key={d.label} className="h-10 px-3 rounded-full bg-surface-container-highest text-on-surface flex items-center gap-1.5 font-caption text-caption font-semibold">
                    {d.dot ? (
                      <span className="w-4 h-4 rounded-full border border-outline-variant" style={{ background: d.dot }} />
                    ) : (
                      <Icon name={d.icon} className="text-[18px] text-secondary" />
                    )}
                    {d.label}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Seller */}
          <div className="bg-surface-container-low rounded-2xl p-space-md shadow-sm flex items-center gap-space-sm" data-testid="public-seller">
            <div className="w-14 h-14 rounded-full bg-primary-fixed text-on-primary-fixed flex items-center justify-center shrink-0 font-headline-sm text-headline-sm">
              {l.seller.name.trim().charAt(0).toUpperCase()}
            </div>
            <div className="flex flex-col min-w-0 flex-1">
              <span className="font-label-english-secondary text-label-english-secondary text-on-surface-variant font-bold uppercase tracking-wider">
                विक्रेता • Seller
              </span>
              <span className="font-headline-sm text-headline-sm text-on-surface truncate">{l.seller.name}</span>
              {l.seller.village && (
                <span className="font-caption text-caption text-on-surface-variant flex items-center gap-1">
                  <Icon name="location_on" className="text-[16px] text-primary shrink-0" />
                  <span className="truncate">{l.seller.village}</span>
                </span>
              )}
            </div>
          </div>

          <a
            className="self-center font-label-english-secondary text-label-english-secondary text-outline underline"
            href={`/api/listings/${encodeURIComponent(l.id)}/ondc`}
            target="_blank"
            rel="noopener"
          >
            ONDC catalog item (JSON)
          </a>
        </div>

        {/* Order + share */}
        <div className="fixed bottom-0 inset-x-0 mx-auto max-w-app z-40 bg-surface/95 backdrop-blur-xl shadow-[0_-8px_24px_rgba(45,58,140,0.12)] px-margin py-3 pb-safe">
          <div className="flex flex-col gap-2">
            {inStock && canOrder ? (
              <a
                className="w-full h-[60px] rounded-2xl bg-whatsapp text-white flex items-center justify-center gap-3 shadow-lg active:scale-[0.98] transition-all hover:brightness-105"
                href={whatsappOrderLink(l)}
                rel="noopener noreferrer"
                target="_blank"
                data-testid="order-whatsapp"
              >
                <WhatsAppGlyph />
                <div className="flex flex-col text-left leading-tight">
                  <span className="font-label-vernacular-primary text-label-vernacular-primary tracking-wide text-white">व्हाट्सएप पर ऑर्डर करें</span>
                  <span className="font-label-english-secondary text-label-english-secondary text-white font-medium">Order on WhatsApp</span>
                </div>
              </a>
            ) : (
              <div aria-disabled="true" className="w-full h-[60px] rounded-2xl bg-surface-container-highest text-on-surface-variant flex items-center justify-center gap-3">
                <Icon name="block" className="text-[26px]" />
                <div className="flex flex-col text-left leading-tight">
                  <span className="font-label-vernacular-primary text-label-vernacular-primary">{!inStock ? 'स्टॉक ख़त्म' : 'ऑर्डर बंद (नमूना)'}</span>
                  <span className="font-label-english-secondary text-label-english-secondary">{!inStock ? 'Out of stock' : 'Demo listing: no orders'}</span>
                </div>
              </div>
            )}
            <a
              className="w-full h-12 rounded-xl bg-surface-container-high text-on-surface flex items-center justify-center gap-2 active:scale-[0.98]"
              href={whatsappShareLink(l)}
              rel="noopener noreferrer"
              target="_blank"
              data-testid="share-whatsapp"
            >
              <Icon name="share" className="text-[20px] text-whatsapp" />
              <span className="font-label-vernacular-primary text-body-md font-bold">व्हाट्सएप पर शेयर करें</span>
              <span className="font-label-english-secondary text-label-english-secondary text-on-surface-variant">| Share on WhatsApp</span>
            </a>
          </div>
        </div>
      </main>
    </>
  );
}

export function WhatsAppGlyph() {
  return (
    <svg className="w-7 h-7 fill-current shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12.031 2C6.496 2 2 6.496 2 12.031c0 1.954.561 3.774 1.528 5.318L2 22l4.821-1.503a9.986 9.986 0 0 0 5.21 1.453c5.535 0 10.031-4.496 10.031-10.031C22.062 6.496 17.566 2 12.031 2zm5.82 14.286c-.244.685-1.42 1.258-1.956 1.34-.518.077-1.196.11-1.932-.127-.471-.152-1.077-.35-1.854-.687-3.268-1.422-5.412-4.71-5.578-4.931-.165-.22-1.332-1.776-1.332-3.388 0-1.612.845-2.404 1.146-2.735.3-.33.659-.413.88-.413.22 0 .44.002.632.012.205.01.48-.077.747.569.274.662.935 2.278 1.016 2.443.082.165.137.357.027.577-.11.22-.165.357-.33.551-.165.193-.347.432-.496.58-.165.165-.337.345-.145.674.193.33.858 1.417 1.838 2.291 1.263 1.127 2.327 1.476 2.657 1.64.33.165.523.137.716-.083.193-.22.825-.963 1.045-1.294.22-.33.44-.275.743-.165.303.11 1.926.908 2.257 1.073.33.165.55.248.633.385.083.137.083.797-.161 1.482z" />
    </svg>
  );
}
