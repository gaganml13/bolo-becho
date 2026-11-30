import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { BrandHeader } from '../components/AppHeader';
import { BottomNav } from '../components/BottomNav';
import { Icon } from '../components/Icon';
import { MicButton } from '../components/MicButton';
import { OfflineBanner } from '../components/OfflineBanner';
import { formatINR, getLanguage, getSelectedLanguage, products } from '../data/mock';
import { useVoiceCapture } from '../hooks/useVoiceCapture';
import { speakText, useSpeech } from '../hooks/useSpeech';
import { removeFromOutbox, type OutboxItem } from '../offline/outbox';
import { onSyncEvent, retryOutbox, useOutbox } from '../offline/sync';
import { setDraftPhoto } from '../photo/draft';
import {
  addDemoToShop,
  ApiError,
  fetchDemo,
  fetchShop,
  getStoredSeller,
  publishListing,
  runShopCommand,
  type CommandResult,
  type ListingView,
} from '../shop/api';

const UNIT_HI: Record<string, string> = { piece: 'पीस', set: 'सेट', pair: 'जोड़ी', box: 'डिब्बा', dozen: 'दर्जन', g: 'ग्राम', kg: 'किलो', ml: 'ml', litre: 'लीटर', metre: 'मीटर' };

interface Item {
  id: string;
  title: string;
  titleEn: string;
  image: string | null;
  price: number | null;
  /** null when stock isn't counted (loose goods: quantity is the pack size) */
  stock: number | null;
  unit: string;
  draft: boolean;
  demo: boolean;
}

function toItem(l: ListingView): Item {
  const f = l.fields;
  const loose = f.unit === 'g' || f.unit === 'ml' || f.unit === 'kg' || f.unit === 'litre';
  return {
    id: l.id,
    title: f.title_local,
    titleEn: f.title_en,
    image: l.photo_url,
    price: f.price_inr,
    stock: loose ? null : f.quantity,
    unit: loose ? `${f.quantity} ${f.unit}` : (UNIT_HI[f.unit ?? 'piece'] ?? f.unit ?? ''),
    draft: l.status !== 'published',
    demo: Boolean(l.demo),
  };
}

const SAMPLE_ITEMS: Item[] = products.map((p) => ({
  id: p.id, title: p.titleHi, titleEn: p.titleEn, image: p.image, price: p.price, stock: p.stock, unit: p.unitHi, draft: false, demo: true,
}));

const EXAMPLES = ['मेरी दुकान दिखाओ', 'साड़ी का दाम 1400 करो', 'दो बिक गए'];

export default function MyShop() {
  const { speak } = useSpeech();
  const stored = useMemo(getStoredSeller, []);
  const language = useMemo(() => (stored ? getLanguage(stored.language.split('-')[0]) : getSelectedLanguage()), [stored]);
  const [items, setItems] = useState<Item[] | null>(stored ? null : SAMPLE_ITEMS);
  const [loadError, setLoadError] = useState(false);
  const [result, setResult] = useState<(CommandResult & { said: string }) | null>(null);
  const [busy, setBusy] = useState(false);
  const [highlight, setHighlight] = useState<string | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const outbox = useOutbox();
  const [toast, setToast] = useState<string | null>(params.get('queued') ? 'Net aate hi bhej denge • फ़ोन में सुरक्षित है, नेट आते ही अपने आप पब्लिश होगा' : null);
  const [addingDemo, setAddingDemo] = useState(false);

  /** Own shop when registered; otherwise the seeded sample listings (static samples if offline). */
  const load = useCallback(() => {
    const req = stored ? fetchShop() : fetchDemo();
    req
      .then((r) => {
        setItems(r.listings.map(toItem));
        setLoadError(false);
      })
      .catch(() => (stored ? setLoadError(true) : setItems(SAMPLE_ITEMS)));
  }, [stored]);
  useEffect(load, [load]);

  // Queued items that finish uploading show up in the grid, with a spoken confirmation.
  useEffect(
    () =>
      onSyncEvent((e) => {
        load();
        const msg = e.type === 'published' ? `${e.title} — ऑनलाइन हो गया` : `${e.title} — ड्राफ़्ट तैयार है, देखकर पब्लिश करें`;
        setToast(msg);
        setHighlight(e.listingId);
        speakText(msg, language.ttsLang);
      }),
    [load, language],
  );

  const addDemo = async () => {
    setAddingDemo(true);
    try {
      setItems((await addDemoToShop()).listings.map(toItem));
    } catch {
      setLoadError(true);
    } finally {
      setAddingDemo(false);
    }
  };

  const publishDraftItem = async (id: string): Promise<string | null> => {
    try {
      const l = await publishListing(id);
      setItems((cur) => cur?.map((it) => (it.id === id ? toItem(l) : it)) ?? cur);
      return null;
    } catch (e) {
      if (e instanceof ApiError && e.problems.length) return e.problems.map((p) => p.message).join(' • ');
      return e instanceof ApiError && e.code === 'offline' ? 'इंटरनेट नहीं है' : 'पब्लिश नहीं हुआ';
    }
  };

  /** A photo whose recording couldn't be transcribed: speak the description again. */
  const speakAgain = async (item: OutboxItem) => {
    if (item.kind === 'capture' && item.photo) setDraftPhoto({ blob: item.photo, width: 0, height: 0 });
    await removeFromOutbox(item.id);
    navigate(item.kind === 'capture' && item.photo ? '/speak' : '/camera');
  };

  /** Sends what the seller said; speaks the reply and updates the grid. */
  const command = useCallback(
    async (said: string, listingId?: string) => {
      setBusy(true);
      try {
        const r = await runShopCommand(said, language.bcp47, listingId);
        setResult({ ...r, said });
        const changed = r.listing;
        if (changed) {
          setItems((cur) => cur?.map((it) => (it.id === changed.id ? toItem(changed) : it)) ?? cur);
          setHighlight(changed.id);
        }
        if (r.intent === 'show_shop') gridRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        speakText(r.reply, language.ttsLang);
      } catch (e) {
        const reply = e instanceof ApiError && e.code === 'offline' ? 'इंटरनेट नहीं है, नेट आने पर फिर बोलिए।' : 'अभी नहीं हो पाया, फिर कोशिश करें।';
        setResult({ intent: 'unknown', status: 'invalid', reply, said });
        speakText(reply, language.ttsLang);
      } finally {
        setBusy(false);
      }
    },
    [language],
  );

  const voice = useVoiceCapture(language, { minChars: 3, onResult: (r) => stored && command(r.text) });
  const listening = voice.phase === 'listening';
  const working = voice.phase === 'transcribing' || busy;

  const list = items ?? [];
  const inStock = list.filter((i) => i.stock === null || i.stock > 0).length;
  const readList = () =>
    speak(
      list
        .map((p) => (p.stock === 0 ? `${p.title}, स्टॉक ख़त्म` : `${p.title}, ${p.price ?? ''} रुपये${p.stock !== null ? `, स्टॉक ${p.stock}` : ''}`))
        .join('। ') || 'आपकी दुकान में अभी कोई सामान नहीं है।',
      language.ttsLang,
    );

  const name = stored?.name ?? 'नमूना';
  const village = stored ? stored.village : 'Channapatna • Ilkal • Bikaner';

  return (
    <>
      <BrandHeader speakText={`${name} की दुकान। ${list.length} सामान।`} />
      <main className="flex-1 flex flex-col relative w-full px-margin pt-[124px] pb-36 bg-surface">
        <div className="flex flex-col w-full space-y-space-md pt-space-sm">
          <OfflineBanner variant="shop" />

          {toast && (
            <div role="status" data-testid="sync-toast" className="w-full rounded-xl bg-tertiary-fixed text-on-tertiary-fixed px-space-sm py-2 flex items-center gap-2 shadow-sm">
              <Icon name="cloud_done" className="text-[22px] shrink-0" />
              <span className="font-caption text-caption font-bold flex-1">{toast}</span>
              <button type="button" aria-label="बंद करें (Dismiss)" className="w-11 h-11 -my-1 flex items-center justify-center rounded-full" onClick={() => setToast(null)}>
                <Icon name="close" className="text-[20px]" />
              </button>
            </div>
          )}

          {outbox.length > 0 && <OutboxList items={outbox} onSpeakAgain={speakAgain} />}

          {/* Seller profile */}
          <div className="w-full bg-surface-container-lowest rounded-xl p-space-md shadow-sm flex items-center gap-space-md" data-testid="shop-seller">
            <div className="w-16 h-16 rounded-full bg-primary-fixed text-on-primary-fixed flex items-center justify-center shrink-0 font-headline-md text-headline-md shadow-sm">
              {name.trim().charAt(0).toUpperCase()}
            </div>
            <div className="flex flex-col min-w-0 flex-1">
              <span className="font-headline-sm text-headline-sm text-on-surface font-bold truncate">{stored ? `${name} की दुकान` : 'नमूना दुकानें • Demo shops'}</span>
              {village && (
                <span className="font-caption text-caption text-on-surface-variant truncate flex items-center gap-1">
                  <Icon name="location_on" className="text-[16px] text-primary" />
                  {village}
                </span>
              )}
              {stored && <span className="font-label-english-secondary text-label-english-secondary text-on-surface-variant">📞 {stored.phone}</span>}
            </div>
          </div>

          {!stored && (
            <Link to="/setup?next=/shop" className="w-full rounded-xl bg-primary text-on-primary p-space-md flex items-center gap-space-sm shadow-md active:scale-[0.99]">
              <Icon name="storefront" className="text-[28px]" />
              <div className="flex flex-col flex-1">
                <span className="font-label-vernacular-primary text-body-lg font-bold">अपनी दुकान बनाइए</span>
                <span className="font-label-english-secondary text-label-english-secondary opacity-90">Set up your shop: name + phone, by voice. Below is a sample shop.</span>
              </div>
              <Icon name="arrow_forward" className="text-[24px]" />
            </Link>
          )}

          {/* Voice commands */}
          <div className="w-full bg-surface-container-lowest rounded-xl p-space-sm shadow-sm flex flex-col gap-2" data-testid="voice-commands">
            <div className="flex flex-col min-w-0 text-center" aria-live="polite">
              <span className="font-caption text-caption font-semibold text-on-surface">
                {listening ? 'सुन रहे हैं... बोलिए' : working ? 'समझ रहे हैं...' : 'बोलकर दुकान संभालें'}
              </span>
              <span className="font-label-english-secondary text-label-english-secondary text-on-surface-variant">
                {stored ? 'Manage your shop by voice' : 'Set up your shop to use voice commands'}
              </span>
            </div>
            <div className="flex justify-center py-1">
              <MicButton
                listening={listening}
                levels={voice.levels}
                halo="none"
                className={`${working ? 'opacity-70' : ''} ${stored ? '' : 'opacity-40 pointer-events-none'}`}
                onPress={voice.toggle}
                ariaLabel={listening ? 'Listening, tap to stop' : 'Speak a shop command'}
              />
            </div>
            <div className="flex flex-wrap justify-center gap-1.5">
              {EXAMPLES.map((e) => (
                <span key={e} className="px-2.5 py-1 rounded-full bg-surface-container font-caption text-[12px] text-on-surface-variant">“{e}”</span>
              ))}
            </div>
            {voice.reprompt && <p className="font-caption text-caption text-error font-bold">{voice.reprompt}</p>}
            {result && (
              <div
                role="status"
                data-testid="command-result"
                data-status={result.status}
                className={`rounded-lg px-3 py-2 flex flex-col gap-1.5 ${result.status === 'applied' ? 'bg-tertiary-fixed text-on-tertiary-fixed' : result.status === 'needs_choice' ? 'bg-primary-fixed text-on-primary-fixed' : 'bg-error-container text-on-error-container'}`}
              >
                <span className="font-label-english-secondary text-[11px] opacity-80">आपने कहा: “{result.said}”</span>
                <span className="font-caption text-caption font-bold" data-testid="command-reply">{result.reply}</span>
                {result.candidates && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {result.candidates.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        data-testid="command-candidate"
                        className="px-3 h-10 rounded-full bg-surface-container-lowest text-on-surface font-caption text-caption font-bold shadow-sm active:scale-95"
                        onClick={() => command(result.said, c.id)}
                      >
                        {c.title}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Stats */}
          <div className="grid grid-cols-3 gap-2 w-full">
            {[
              { icon: 'inventory_2', tone: 'text-secondary', n: list.length, hi: 'कुल सामान', en: 'Listings' },
              { icon: 'check_circle', tone: 'text-tertiary', n: inStock, hi: 'स्टॉक में', en: 'In stock' },
              { icon: 'block', tone: 'text-error', n: list.length - inStock, hi: 'स्टॉक ख़त्म', en: 'Sold out' },
            ].map((s) => (
              <div key={s.en} className="bg-surface-container-lowest rounded-xl p-3 flex flex-col justify-between shadow-sm min-h-[88px]">
                <Icon name={s.icon} className={`text-[20px] ${s.tone}`} />
                <div className="flex flex-col">
                  <span className="font-headline-md text-headline-md font-bold text-on-surface leading-none">{items ? s.n : '–'}</span>
                  <span className="font-caption text-[13px] font-semibold text-on-surface mt-1 leading-tight">{s.hi}</span>
                  <span className="font-label-english-secondary text-[10px] text-on-surface-variant">{s.en}</span>
                </div>
              </div>
            ))}
          </div>

          {/* Grid header */}
          <div ref={gridRef} className="flex items-center justify-between pt-1 scroll-mt-[140px]">
            <div className="flex flex-col">
              <span className="font-headline-sm text-headline-sm font-bold text-on-surface">दुकान का सामान</span>
              <span className="font-label-english-secondary text-label-english-secondary text-on-surface-variant">Your products</span>
            </div>
            <button
              title="Audio summary of inventory"
              className="min-h-[44px] px-3 rounded-full bg-surface-container-highest text-secondary flex items-center gap-1.5 active:scale-95 transition-transform"
              type="button"
              onClick={readList}
            >
              <Icon name="volume_up" className="text-[20px]" />
              <span className="font-caption text-[13px] font-bold">सूची सुनें</span>
            </button>
          </div>

          {loadError && (
            <button type="button" onClick={load} className="w-full rounded-lg bg-error-container text-on-error-container px-3 py-2 font-caption text-caption font-bold text-left">
              दुकान लोड नहीं हुई — फिर कोशिश करने के लिए दबाइए (Couldn't load, tap to retry)
            </button>
          )}
          {items === null && !loadError && (
            <div className="flex justify-center py-6" role="status">
              <Icon name="progress_activity" className="text-[36px] text-primary animate-spin" />
            </div>
          )}
          {items?.length === 0 && (
            <div className="w-full rounded-xl bg-surface-container-low p-space-md text-center flex flex-col items-center gap-1">
              <Icon name="add_a_photo" className="text-[36px] text-primary" />
              <span className="font-body-lg text-body-lg font-bold">अभी कोई सामान नहीं है</span>
              <span className="font-caption text-caption text-on-surface-variant">नीचे माइक दबाकर पहला सामान जोड़िए • Tap the mic below to add your first item</span>
              <button
                type="button"
                data-testid="add-demo"
                disabled={addingDemo}
                onClick={addDemo}
                className="mt-2 min-h-[48px] px-4 rounded-xl bg-secondary text-on-secondary font-caption text-caption font-bold flex items-center gap-2 active:scale-95 disabled:opacity-60"
              >
                <Icon name={addingDemo ? 'progress_activity' : 'auto_awesome'} className={`text-[20px] ${addingDemo ? 'animate-spin' : ''}`} />
                6 नमूना सामान जोड़ें • Add 6 demo items to try voice commands
              </button>
            </div>
          )}

          {/* Grid of listings */}
          <div className="grid grid-cols-2 gap-space-sm w-full" data-testid="shop-grid">
            {list.map((it) => (
              <GridCard
                key={it.id}
                item={it}
                highlighted={highlight === it.id}
                onListen={() => speak(`${it.title}, ${it.price ?? ''} रुपये`, language.ttsLang)}
                onPublish={stored && it.draft ? () => publishDraftItem(it.id) : undefined}
              />
            ))}
          </div>
        </div>
      </main>
      <BottomNav />
    </>
  );
}

function GridCard({
  item: it,
  highlighted,
  onListen,
  onPublish,
}: {
  item: Item;
  highlighted: boolean;
  onListen: () => void;
  onPublish?: () => Promise<string | null>;
}) {
  const soldOut = it.stock === 0;
  const [publishing, setPublishing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const publish = async () => {
    if (!onPublish) return;
    setPublishing(true);
    setProblem(await onPublish());
    setPublishing(false);
  };
  return (
    <div
      data-testid="shop-card"
      data-id={it.id}
      className={`relative bg-surface-container-lowest rounded-xl shadow-sm overflow-hidden flex flex-col transition-shadow ${highlighted ? 'ring-4 ring-primary-container' : ''}`}
    >
      <div className="relative aspect-square bg-surface-container">
        {it.image ? (
          <img alt={it.titleEn} className={`w-full h-full object-cover ${soldOut ? 'grayscale-[40%]' : ''}`} src={it.image} />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-outline">
            <Icon name="image" className="text-[40px]" />
          </div>
        )}
        {(it.draft || it.demo) && (
          <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-inverse-surface/90 text-inverse-on-surface font-label-english-secondary text-[11px] font-bold">
            {it.draft ? 'ड्राफ़्ट • Draft' : 'नमूना • Demo'}
          </span>
        )}
        <button
          aria-label="Listen item audio"
          className="absolute top-2 right-2 z-10 w-9 h-9 rounded-full bg-surface-container-lowest/90 flex items-center justify-center text-primary shadow-sm active:scale-90"
          type="button"
          onClick={onListen}
        >
          <Icon name="volume_up" className="text-[20px]" />
        </button>
      </div>
      <div className="p-2.5 flex flex-col gap-1 flex-1">
        {/* Stretched link: the whole card opens the product page */}
        <Link
          to={`/p/${it.id}`}
          className="font-body-md text-body-md font-bold text-on-surface leading-tight line-clamp-2 after:absolute after:inset-0 focus:outline-none focus-visible:after:ring-2 focus-visible:after:ring-secondary"
        >
          {it.title}
        </Link>
        <span className="font-label-english-secondary text-[11px] text-on-surface-variant truncate">{it.titleEn}</span>
        <div className="mt-auto flex flex-col gap-1 pt-1">
          <span className={`font-headline-sm text-headline-sm font-bold ${soldOut ? 'text-on-surface-variant' : 'text-tertiary'}`} data-testid="card-price">
            {it.price !== null ? formatINR(it.price) : '—'}
          </span>
          {it.stock === null ? (
            <span className="font-caption text-[12px] text-on-surface-variant">{it.unit}</span>
          ) : soldOut ? (
            <span className="self-start px-2 py-0.5 rounded-full bg-error-container text-on-error-container font-caption text-[12px] font-bold" data-testid="card-stock">
              स्टॉक ख़त्म
            </span>
          ) : (
            <span className="self-start px-2 py-0.5 rounded-full bg-tertiary-fixed text-on-tertiary-container font-caption text-[12px] font-bold" data-testid="card-stock">
              स्टॉक: {it.stock} {it.unit}
            </span>
          )}
          {onPublish && (
            <button
              type="button"
              data-testid="publish-draft"
              disabled={publishing}
              onClick={publish}
              className="relative z-10 mt-1 min-h-[44px] rounded-lg bg-tertiary text-on-tertiary font-caption text-caption font-bold flex items-center justify-center gap-1 active:scale-95 disabled:opacity-60"
            >
              <Icon name={publishing ? 'progress_activity' : 'publish'} className={`text-[18px] ${publishing ? 'animate-spin' : ''}`} />
              पब्लिश करें
            </button>
          )}
          {problem && (
            <span role="alert" className="font-caption text-[12px] text-error font-bold">
              {problem}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

/** Things saved on this phone that haven't reached the server yet. */
function OutboxList({ items, onSpeakAgain }: { items: OutboxItem[]; onSpeakAgain: (i: OutboxItem) => void }) {
  return (
    <section aria-labelledby="outbox-title" className="w-full bg-surface-container-lowest rounded-xl p-space-sm shadow-sm flex flex-col gap-2" data-testid="outbox">
      <div className="flex items-center justify-between">
        <h2 id="outbox-title" className="font-caption text-caption font-bold text-on-surface">
          फ़ोन में सुरक्षित • Waiting to upload ({items.length})
        </h2>
        <button
          type="button"
          onClick={() => void retryOutbox()}
          className="min-h-[44px] px-3 rounded-full bg-surface-container-high text-secondary font-caption text-[13px] font-bold flex items-center gap-1 active:scale-95"
        >
          <Icon name="sync" className="text-[18px]" /> अभी भेजें
        </button>
      </div>
      {items.map((i) => (
        <OutboxRow key={i.id} item={i} onSpeakAgain={() => onSpeakAgain(i)} />
      ))}
    </section>
  );
}

function OutboxRow({ item: i, onSpeakAgain }: { item: OutboxItem; onSpeakAgain: () => void }) {
  const photo = i.photo;
  const url = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  const title = i.kind === 'publish' ? i.fields.title_local : 'फ़ोटो + आवाज़ (Photo + voice)';
  const [hi, en] =
    i.state === 'sending'
      ? ['भेज रहे हैं…', 'Uploading…']
      : i.state === 'needs_speech'
        ? ['फ़ोटो सुरक्षित है — विवरण फिर से बोलिए', 'Photo saved — please describe it again']
        : i.state === 'failed'
          ? ['नहीं भेज पाए', i.lastError ?? 'Upload refused']
          : i.lastError === 'needs_seller'
            ? ['पहले अपनी दुकान बनाइए', 'Set up your shop first']
            : ['नेट आते ही भेज देंगे', i.kind === 'publish' ? 'Will publish when online' : 'Will become a draft when online'];
  return (
    <div className="flex items-center gap-2 p-2 rounded-lg bg-surface-container" data-testid="outbox-item" data-state={i.state}>
      <div className="w-14 h-14 rounded-lg overflow-hidden bg-surface-container-highest shrink-0 flex items-center justify-center">
        {url ? <img alt="" className="w-full h-full object-cover" src={url} /> : <Icon name="mic" className="text-[24px] text-primary" />}
      </div>
      <div className="flex flex-col min-w-0 flex-1">
        <span className="font-caption text-caption font-bold text-on-surface truncate">{title}</span>
        <span className="font-caption text-[12px] text-on-surface">{hi}</span>
        <span className="font-label-english-secondary text-[11px] text-on-surface-variant truncate">{en}</span>
      </div>
      {i.state === 'needs_speech' && (
        <button type="button" onClick={onSpeakAgain} className="min-h-[44px] px-3 rounded-lg bg-primary-container text-on-primary-container font-caption text-caption font-bold active:scale-95">
          बोलिए
        </button>
      )}
      {i.state === 'failed' && (
        <div className="flex gap-1">
          <button type="button" onClick={() => void retryOutbox(i.id)} className="min-h-[44px] px-3 rounded-lg bg-secondary text-on-secondary font-caption text-caption font-bold">
            फिर भेजें
          </button>
          <button type="button" aria-label="हटाएँ (Delete)" onClick={() => void removeFromOutbox(i.id)} className="w-11 h-11 rounded-lg bg-surface-container-high flex items-center justify-center">
            <Icon name="delete" className="text-[20px] text-error" />
          </button>
        </div>
      )}
      {i.lastError === 'needs_seller' && i.state === 'pending' && (
        <Link to="/setup?next=/shop" className="min-h-[44px] px-3 rounded-lg bg-secondary text-on-secondary font-caption text-caption font-bold flex items-center">
          दुकान बनाएँ
        </Link>
      )}
    </div>
  );
}
