import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BrandHeader } from '../components/AppHeader';
import { BottomNav } from '../components/BottomNav';
import { Icon } from '../components/Icon';
import { draftListing as d, seller, shareLink } from '../data/mock';
import { useSpeech } from '../hooks/useSpeech';
import { fetchListing, getStoredSeller, listingUrl, whatsappShareLink, type ListingView } from '../shop/api';

const SAMPLE = {
  id: d.productId,
  title: d.titleHi,
  image: d.image,
  price: d.voiceEdit.newPrice as number | null,
  stockText: `स्टॉक: ${d.stock} पीस उपलब्ध (Ready to ship)`,
  link: `https://${shareLink}`,
  linkLabel: shareLink,
  whatsapp: `https://api.whatsapp.com/send?text=${encodeURIComponent(
    `Namaste! Mera naya samaan dekhiye Bolo Becho aur ONDC par: ${d.titleHi} ₹${d.voiceEdit.newPrice} — https://${shareLink}`,
  )}`,
  ondc: null as string | null,
  sellerName: seller.honorific,
  real: false,
};
type View = typeof SAMPLE;

function fromListing(l: ListingView): View {
  const f = l.fields;
  const link = listingUrl(l.id);
  const loose = f.unit === 'g' || f.unit === 'ml';
  return {
    id: l.id,
    title: f.title_local,
    image: l.photo_url ?? d.image,
    price: f.price_inr,
    stockText: f.quantity === null ? '' : loose ? `पैक: ${f.quantity} ${f.unit}` : `स्टॉक: ${f.quantity} उपलब्ध (In stock)`,
    link,
    linkLabel: link.replace(/^https?:\/\//, ''),
    whatsapp: whatsappShareLink(l),
    ondc: `/api/listings/${encodeURIComponent(l.id)}/ondc`,
    sellerName: `${l.seller.name} जी`,
    real: true,
  };
}

/** Swap a label for `ms`, then restore it. */
function useFlash(ms: number) {
  const [on, setOn] = useState(false);
  const t = useRef<number>();
  useEffect(() => () => window.clearTimeout(t.current), []);
  const fire = () => {
    setOn(true);
    window.clearTimeout(t.current);
    t.current = window.setTimeout(() => setOn(false), ms);
  };
  return [on, fire] as const;
}

export default function Published() {
  const { speak } = useSpeech();
  const [params] = useSearchParams();
  const id = params.get('id');
  const [v, setV] = useState<View>(() =>
    id ? { ...SAMPLE, id, real: true, title: '…', price: null, stockText: '', whatsapp: '#', link: listingUrl(id), linkLabel: '', sellerName: getStoredSeller()?.name ?? '' } : SAMPLE,
  );
  const [loadFailed, setLoadFailed] = useState(false);
  useEffect(() => {
    if (!id) return;
    fetchListing(id)
      .then((l) => setV(fromListing(l)))
      .catch(() => setLoadFailed(true));
  }, [id]);
  const headline = `बधाई हो ${v.sellerName}! आपका सामान ऑनलाइन है`;
  const [copied, flashCopied] = useFlash(2400);
  const [chiming, flashChime] = useFlash(1600);
  const [qrSoon, flashQr] = useFlash(2000);

  const copyLink = () => {
    navigator.clipboard?.writeText(v.link).catch(() => {});
    flashCopied();
  };

  return (
    <>
      <BrandHeader speakText={`${headline}। ग्राहक अब खरीद सकते हैं।`} />
      {/* 124px = h-24 header + h-7 connection strip */}
      <main className="flex-1 flex flex-col relative w-full px-margin pt-[124px] pb-36 bg-surface">
        <div className="flex flex-col w-full relative pt-space-sm">
          {/* Festive celebration header */}
          <div className="relative w-full rounded-2xl overflow-hidden bg-gradient-to-b from-primary-fixed/60 via-surface-container to-surface-container-low p-space-md shadow-sm mb-space-md">
            <div className="absolute -top-1 left-0 right-0 flex justify-between px-2 pointer-events-none opacity-80">
              <svg className="w-full h-7 text-primary-container" fill="none" preserveAspectRatio="none" viewBox="0 0 320 28" aria-hidden="true">
                <path
                  d="M0,0 Q20,24 40,0 Q60,24 80,0 Q100,24 120,0 Q140,24 160,0 Q180,24 200,0 Q220,24 240,0 Q260,24 280,0 Q300,24 320,0"
                  fill="currentColor"
                />
                {[20, 60, 100, 140, 180, 220, 260, 300].map((cx) => (
                  <circle key={cx} className="fill-tertiary" cx={cx} cy="18" r="4" />
                ))}
              </svg>
            </div>
            <div className="flex flex-col items-center text-center pt-space-sm relative">
              <div className="relative mb-space-sm">
                <div className="w-24 h-24 rounded-full bg-tertiary-fixed/40 flex items-center justify-center animate-pulse">
                  <div className="w-[72px] h-[72px] rounded-full bg-tertiary text-on-tertiary flex items-center justify-center shadow-md">
                    <Icon name="check_circle" fill className="text-[48px]" />
                  </div>
                </div>
                <span className="absolute -top-1 -right-2 text-2xl animate-bounce" aria-hidden="true">✨</span>
                <span className="absolute -bottom-1 -left-2 text-xl" aria-hidden="true">🌸</span>
              </div>
              <h1 className="font-headline-md text-headline-md text-primary leading-tight mb-1">{headline} 🎉</h1>
              <p className="font-body-md text-body-md text-on-surface-variant font-medium">
                Bolo Becho link ban gaya hai • ग्राहक अब खरीद सकते हैं
              </p>
              <div className="mt-space-sm inline-flex items-center gap-1.5 px-space-sm py-1 rounded-full bg-tertiary text-on-tertiary shadow-sm">
                <Icon name="verified" fill className="text-[18px]" />
                <span className="font-caption text-caption font-bold tracking-wide">
                  {v.real ? '✓ लिंक तैयार है (Your listing link is live)' : '✓ ONDC नेटवर्क पर लाइव (Live on ONDC Government Network)'}
                </span>
              </div>
            </div>
          </div>

          {/* Order chime */}
          <button
            className="w-full min-h-[56px] rounded-xl bg-surface-container-high px-space-md py-space-sm mb-space-md flex items-center justify-between text-left active:scale-[0.99] transition-all shadow-sm"
            type="button"
            onClick={() => {
              flashChime();
              speak('नया ऑर्डर आया है!');
            }}
          >
            <div className="flex items-center gap-space-sm">
              <div className="w-10 h-10 rounded-full bg-primary-fixed flex items-center justify-center text-on-primary-fixed shrink-0">
                <Icon name="notifications_active" className="text-[24px]" />
              </div>
              <div className="flex flex-col">
                <span className="font-label-vernacular-primary text-label-vernacular-primary text-on-surface leading-tight">
                  ऑर्डर आने पर आवाज़ से घंटी बजेगी 🔊
                </span>
                <span className="font-label-english-secondary text-label-english-secondary text-on-surface-variant">
                  Loud voice alert activated for new orders
                </span>
              </div>
            </div>
            <Icon name={chiming ? 'graphic_eq' : 'volume_up'} className="text-primary text-[24px]" />
          </button>

          {/* Published product */}
          <Link
            to={`/p/${v.id}`}
            data-testid="published-card"
            className="block w-full bg-surface-container-lowest rounded-2xl p-space-md shadow-sm mb-space-md active:scale-[0.99] transition-transform"
          >
            <div className="flex items-center justify-between mb-space-xs">
              <span className="font-label-english-secondary text-label-english-secondary uppercase tracking-wider text-on-surface-variant font-bold">
                लाइव लिस्टिंग • Active Product
              </span>
              <span className="font-caption text-caption px-2 py-0.5 rounded-full bg-tertiary-fixed text-on-tertiary-fixed font-bold">
                दुकान में उपलब्ध
              </span>
            </div>
            <div className="flex gap-space-md items-center">
              <div className="relative w-24 h-24 rounded-xl overflow-hidden shadow-sm shrink-0 bg-surface-container">
                <img alt={v.title} className="w-full h-full object-cover" src={v.image} />
                <div className="absolute bottom-1 right-1 bg-inverse-surface/80 text-inverse-on-surface px-1.5 py-0.5 rounded-md font-label-english-secondary text-[11px] font-semibold">
                  HD
                </div>
              </div>
              <div className="flex flex-col min-w-0 flex-1">
                <h2 className="font-headline-sm text-headline-sm text-on-surface truncate">{v.title}</h2>
                <span className="font-body-md text-body-md text-tertiary font-bold leading-tight">
                  {v.price !== null ? `₹${v.price.toLocaleString('en-IN')}` : '—'}
                  {!v.real && <span className="font-caption text-caption text-on-surface-variant font-normal"> • {seller.shopEn}</span>}
                </span>
                {v.stockText && (
                  <div className="mt-2 flex items-center gap-1.5 text-on-surface-variant font-label-english-secondary text-label-english-secondary">
                    <Icon name="inventory_2" className="text-[16px] text-tertiary" />
                    <span>{v.stockText}</span>
                  </div>
                )}
                {loadFailed && <span className="mt-1 font-caption text-caption text-error">जानकारी लोड नहीं हुई (offline?)</span>}
              </div>
            </div>
          </Link>

          {/* Share */}
          <div className="w-full flex flex-col gap-space-sm mb-space-md">
            <span className="font-label-vernacular-primary text-label-vernacular-primary text-on-surface px-1">
              ग्राहक तक पहुंचाएं • Share with Customers
            </span>
            <a
              className="w-full min-h-[60px] rounded-xl bg-tertiary text-on-tertiary px-space-md py-space-sm flex items-center justify-between shadow-md active:scale-[0.98] transition-all"
              href={v.whatsapp}
              data-testid="share-whatsapp"
              rel="noopener noreferrer"
              target="_blank"
            >
              <div className="flex items-center gap-space-sm">
                <div className="w-11 h-11 rounded-full bg-surface-container-lowest/20 flex items-center justify-center">
                  <Icon name="chat" className="text-[28px]" />
                </div>
                <div className="flex flex-col text-left">
                  <span className="font-label-vernacular-primary text-label-vernacular-primary leading-tight font-bold">व्हाट्सएप पर भेजें</span>
                  <span className="font-label-english-secondary text-label-english-secondary opacity-90">
                    Share to WhatsApp Contacts &amp; Groups
                  </span>
                </div>
              </div>
              <Icon name="arrow_forward" className="text-[26px]" />
            </a>
            <button
              className="w-full min-h-[56px] rounded-xl bg-surface-container-high text-secondary px-space-md py-space-sm flex items-center justify-between shadow-sm active:scale-[0.98] transition-all"
              type="button"
              onClick={copyLink}
            >
              <div className="flex items-center gap-space-sm">
                <div className="w-10 h-10 rounded-full bg-secondary-fixed text-on-secondary-fixed flex items-center justify-center">
                  <Icon name="content_copy" className="text-[22px]" />
                </div>
                <div className="flex flex-col text-left">
                  <span className="font-label-vernacular-primary text-label-vernacular-primary text-on-surface leading-tight" aria-live="polite">
                    {copied ? 'लिंक कॉपी हो गया! ✓' : 'दुकान का लिंक कॉपी करें'}
                  </span>
                  <span className="font-label-english-secondary text-label-english-secondary text-on-surface-variant break-all" data-testid="share-link">
                    {v.linkLabel}
                  </span>
                </div>
              </div>
              <Icon name={copied ? 'check' : 'link'} className="text-[22px] text-secondary" />
            </button>
            {v.ondc ? (
              <a
                className="w-full min-h-[56px] rounded-xl bg-surface-container-low text-on-surface px-space-md py-space-sm flex items-center justify-between shadow-sm active:scale-[0.98] transition-all"
                href={v.ondc}
                target="_blank"
                rel="noopener"
                data-testid="ondc-link"
              >
                <div className="flex items-center gap-space-sm">
                  <div className="w-10 h-10 rounded-full bg-primary-fixed text-on-primary-fixed flex items-center justify-center">
                    <Icon name="data_object" className="text-[22px]" />
                  </div>
                  <div className="flex flex-col text-left">
                    <span className="font-label-vernacular-primary text-label-vernacular-primary leading-tight">ONDC कैटलॉग देखें</span>
                    <span className="font-label-english-secondary text-label-english-secondary text-on-surface-variant">ONDC-style catalog item (JSON)</span>
                  </div>
                </div>
                <Icon name="open_in_new" className="text-[22px] text-primary" />
              </a>
            ) : (
            <button
              className="w-full min-h-[56px] rounded-xl bg-surface-container-low text-on-surface px-space-md py-space-sm flex items-center justify-between shadow-sm active:scale-[0.98] transition-all"
              type="button"
              onClick={flashQr}
            >
              <div className="flex items-center gap-space-sm">
                <div className="w-10 h-10 rounded-full bg-primary-fixed text-on-primary-fixed flex items-center justify-center">
                  <Icon name="qr_code_scanner" className="text-[22px]" />
                </div>
                <div className="flex flex-col text-left">
                  <span className="font-label-vernacular-primary text-label-vernacular-primary leading-tight">ONDC कैटलॉग डाउनलोड करें</span>
                  <span className="font-label-english-secondary text-label-english-secondary text-on-surface-variant" aria-live="polite">
                    {qrSoon ? 'जल्द आ रहा है (Coming soon)' : 'Printable QR Code & Poster (PDF)'}
                  </span>
                </div>
              </div>
              <Icon name="download" className="text-[22px] text-primary" />
            </button>
            )}
          </div>

          {/* Foot actions */}
          <div className="w-full flex flex-col gap-space-sm mb-4">
            <Link
              className="w-full min-h-[56px] rounded-xl bg-secondary text-on-secondary flex items-center justify-center gap-2 font-label-vernacular-primary text-label-vernacular-primary shadow-sm active:scale-[0.98] transition-all"
              to="/shop"
            >
              <Icon name="storefront" className="text-[24px]" />
              <span>मेरी दुकान देखें • View My Shop</span>
            </Link>
            <div className="w-full rounded-xl bg-primary-fixed/40 p-space-sm flex items-center justify-between text-on-primary-fixed-variant">
              <div className="flex items-center gap-2">
                <Icon name="add_circle" className="text-primary text-[24px]" />
                <div className="flex flex-col">
                  <span className="font-caption text-caption font-bold leading-tight">दूसरा सामान जोड़ना है?</span>
                  <span className="font-label-english-secondary text-label-english-secondary text-on-surface-variant">
                    नीचे माइक बटन दबाकर बोलें
                  </span>
                </div>
              </div>
              <Icon name="south" className="text-primary text-[28px] animate-pulse" />
            </div>
          </div>
        </div>
      </main>
      <BottomNav active="shop" />
    </>
  );
}
