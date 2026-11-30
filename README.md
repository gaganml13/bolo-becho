# Bolo Becho

Voice-first selling for Indian micro-entrepreneurs.

- `client/` — React + Tailwind + React Router (Vite)
- `server/` — Express API: speech-to-text via Sarvam (`POST /api/stt`), listing extraction (`POST /api/extract`),
  photo analysis (`POST /api/vision`), sellers, listings and shop commands (SQLite)
- `design/` — original Google Stitch export

## Run

```sh
# terminal 1 — API on :8787
cd server
npm install
cp .env.example .env        # add SARVAM_API_KEY (optional, see below)
npm run dev

# terminal 2 — app on :5173 (proxies /api to :8787)
cd client
npm install
npm run dev
```

### Docker

```sh
docker compose up --build      # app + API on http://localhost:8787
```

One container serves the API and the built client. The SQLite database and photos live in the `bolobecho-data` volume
mounted at `/data` (`/data/bolobecho.db`, `/data/uploads/<listing id>.jpg`). Keys come from `server/.env` if present.

## PWA and offline

The production build (`npm run build`, also what Docker serves) is an installable PWA:
`public/manifest.webmanifest`, icons in `public/icons/`, and a service worker (`client/sw-template.js`). The worker is
generated into `dist/sw.js` at build time with the list of every built file, and is not used by `npm run dev`.

- **App shell:** every chunk, icon and sample image is precached, so the app opens and moves between screens with no
  network. Navigations are network-first, falling back to the cached page.
- **Fonts:** Google Fonts (Noto Sans and Material Symbols, which draws every icon) are cached at install. Listing
  photos are kept with stale-while-revalidate, up to 80. All other `/api` calls go straight to the network.
- **Preloading:** every screen's code is loaded in the background once the app is idle. A page that went offline
  can't import a module it never loaded, even if the file is in the cache.

**Offline outbox** (`client/src/offline/`, IndexedDB `bolo-becho` → `outbox`):

| when offline | stored | on reconnect |
|---|---|---|
| the seller speaks on the Speak screen | photo + recording (16 kHz WAV) | transcribed by Sarvam, photo analysed, extracted, saved as a **draft** with its photo (the seller reviews it, then taps "पब्लिश करें") |
| the seller taps publish on the preview | reviewed listing + photo | saved, photo uploaded, **published** |

While anything is waiting, or the phone is offline, the app shows **"Net aate hi bhej denge"**. My Shop lists the
waiting items. Sending is automatic: on start, on the `online` event, when the app comes back to the foreground, and
every 15 s, with per-item backoff from 15 s up to 10 min. Network errors, 5xx and 429 are retried. A refusal (4xx) is
shown with "फिर भेजें" (retry) and delete. A recording can only be transcribed by the server, so without
`SARVAM_API_KEY` the photo is kept and the seller is asked to describe it again ("बोलिए").

Each screen is behind an error boundary that shows a bilingual recovery card. Screens load lazily with a spinner.

**Accessibility:** `npm run build && npm run a11y` (in `client/`) runs axe-core (WCAG 2.1 A + AA) on all 11 screens
in headless Chrome at phone size, against a fresh API with demo data. All screens currently pass. Fixes made:
- **Contrast:**
  - `outline` darkened from #867366 to #76635a;
  - WhatsApp buttons use #0F7B5F, because the brand #25D366 is only 2:1 with white text;
  - dark captions on marigold buttons.
- **Names:** accessible names include each button's visible text.
- **Roles:** a real progressbar on the setup steps.
- **Keyboard:** a scrollable hint strip can be reached with the keyboard.
- **Zoom:** the page can be pinch-zoomed again.

## Demo data

On first start the server seeds **6 sample listings** from 3 demo sellers (turn this off with `SEED_DEMO=0`):

- Lakshmamma, Channapatna: wooden toy set ₹650, spinning top ₹120
- Shantamma, Ilkal: green silk-cotton Ilkal saree ₹2,400, blue cotton Ilkal saree ₹1,350
- Kamla Devi, Bikaner: mango pickle 500 g ₹180, moong papad 250 g ₹90

Before a seller signs up, My Shop shows these (`GET /api/demo`). A new seller with an empty shop can tap
"6 नमूना सामान जोड़ें" (`POST /api/shop/demo`) to copy them in and try the voice commands right away.

Demo listings carry a "नमूना • Demo" badge and have **no WhatsApp order button**, so no real number is ever messaged.
The photos (`server/seed/*.jpg`) are generated illustrations, not product photos.

## Speech pipeline

Tap the mic on the Speak screen. The client records with MediaRecorder (noise suppression + echo
cancellation), shows a live level from an AnalyserNode, and stops on tap, after 5 s of silence, or at 60 s.

- **With `SARVAM_API_KEY`**: the recording is converted to 16 kHz mono WAV and posted to `/api/stt`, which
  calls Sarvam `saaras:v4` with `language_code=unknown` (auto-detect) and `mode=codemix`. Recordings over 30 s
  (Sarvam's per-request limit) are split at quiet points and merged. Returns `{ text, language, confidence }`.
- **Without a key**: the browser's SpeechRecognition runs live in the language picked on the Welcome screen
  (Bhojpuri uses `hi-IN`; Chrome has no Bhojpuri model).
- If the transcript is empty, shorter than 4 characters, or `confidence < 0.6`, the app speaks the re-prompt
  from `client/src/data/languages.json` and listens again (up to 2 retries). Silence is never uploaded.

`confidence` from Sarvam is its `language_probability` — the only score it returns. Tunables live in
`client/src/speech/config.ts`.

## Listing extraction

`POST /api/extract` turns a transcript into a listing:

```jsonc
// request
{ "transcript": "keemat barah sau rupaye, teen piece hain…", "language": "hi-IN", "photo": { "colour": "red" } }
// response
{ "listing": { "product_name", "category", "material", "colour", "size", "price_inr", "quantity", "unit",
               "features", "handmade", "title_en", "title_local", "description_en", "description_local",
               "field_confidence": { … } },
  "warnings": [{ "code": "missing_required", "field": "quantity", "severity": "error", "message": "…" }],
  "source": "llm" | "rules", "normalised": { "text": "keemat ₹1200, 3 piece hain", "mentions": [ … ] } }
```

1. **Normaliser** (`src/extract/normalise.ts`): spoken Indian numbers and units in Hindi, Kannada and English —
   barah sau → 1200, dhai sau → 250, sawa/saade/paune, dedh, hazaar/lakh, ek darjan → 12, paav kilo → 250 g,
   ondu saavirada ainooru → 1500, Devanagari/Kannada digits, "1.5k". Words like "kar **do**" or "ke **saath**" are not numbers.
2. **Claude** (`claude-opus-5-5`, structured outputs + zod, one retry on bad output) when `ANTHROPIC_API_KEY` is set;
   otherwise the **rule-based extractor** (`src/extract/rules.ts`). If Claude is unavailable or fails twice, rules are used and
   the response says so.
3. **Sanity checks** on either result: missing name/price/quantity (`severity: "error"`), price implausible for the
   category (a saree at ₹12), price that disagrees with the spoken amount.

## Photo

The Camera screen shows a live viewfinder (rear camera; the shutter falls back to the phone's camera app or the
gallery if the browser can't open the camera). The photo is cropped to the square you see, re-encoded as JPEG at
≤ 1600 px, then stepped down in quality and size until it is **≤ 1 MB** (`client/src/photo/compress.ts`).
Re-encoding also bakes in EXIF rotation and drops location metadata.

`POST /api/vision` (raw image body) → `{ item_type, colour, material_guess }` using Claude vision with structured
outputs. It starts as soon as the photo is taken, so it usually finishes while the seller is talking. If there is no
`ANTHROPIC_API_KEY`, the phone is offline, or the call fails or takes too long, the app **skips it silently** and the
listing is built from speech alone.

The attributes go to `/api/extract` as `photo`. The seller's words win, and the photo only fills gaps. When the seller
named a colour or item and the photo clearly shows a different one, the response carries `conflicts[]` with the
question in the seller's language. The app speaks it and shows two big answers:

> आपने लाल बोला, फ़ोटो में नीला दिख रहा है। कौन सा सही है?

Close shades (red/maroon, yellow/golden…), "multicolour", and items a classifier easily mixes up (saree/dupatta,
diya/lamp) never trigger a question. If the seller picks the photo, the listing is extracted again with
`confirmed: { colour | item_type }`, which overrides both speech and photo in the name, titles and descriptions.

## Sellers, listings and the shop

**Storage** (`server/src/shop/store.ts`, Node's built-in `node:sqlite`, no native modules):

| table | columns |
|---|---|
| `sellers` | `id, name, phone, language, village`, plus `token_hash, created_at` |
| `listings` | `id, seller_id, photo_path, fields` (the extracted listing as JSON), `transcript, confidence` (speech-to-text), `status` (`draft`/`published`/`archived`), `created_at` |

Photos are files in `$DATA_DIR/uploads`, written atomically. Listing ids are random (10 characters), so links can't be guessed.

**Seller identity (prototype, no passwords).** On first use the app asks by voice for name, mobile number and village
(`/setup`). Each answer is parsed on the server (`POST /api/onboarding/parse`: "Mera naam Sunita Devi hai" → "Sunita
Devi", "nau aath saat…" → `9876543210`) and shown in an editable box. `POST /api/sellers` returns a random device token,
kept in `localStorage` with the profile and sent as `Authorization: Bearer …` on every write. Only a hash is stored.
There is no recovery: a new phone means a new seller, and anyone holding the token can edit that shop.

**Publish.** "हाँ, सब सही है" on the preview creates the listing, uploads the photo and publishes it. Publishing needs
a photo plus name, price and quantity. The public page `/p/:id` shows a big photo, title and description in the
seller's language and English (toggle), price, stock, seller name and village, **Order on WhatsApp**
(`wa.me/91<phone>` with the order prefilled) and **Share on WhatsApp**. The seller's phone is public on published
listings because it is the order number; the setup screen says so.

| endpoint | |
|---|---|
| `POST /api/sellers` · `GET /api/sellers/me` | register (phone may be spoken words) · who am I |
| `POST /api/listings` · `PUT /api/listings/:id/photo` · `POST /api/listings/:id/publish` | create draft · photo (raw JPEG/PNG/WebP ≤ 1.5 MB) · publish (422 with the problems) |
| `GET /api/listings/:id` · `GET /api/listings/:id/photo` | public once published; drafts only for the owner |
| `GET /api/listings/:id/ondc` | ONDC-style catalog item (on_search shape, retail v1.2 field names) |
| `GET /api/shop` · `POST /api/shop/command` | the seller's listings · a voice command |

The ONDC JSON is not a signed network payload. `category_id` is our own category, and `time_to_ship` (P2D),
returnable (no) and COD (no) are fixed defaults. Food would also need FSSAI and packaged-commodity fields.

**My Shop voice commands** (`server/src/shop/voice.ts`, `commands.ts`), with replies spoken in the seller's language:

| say | does |
|---|---|
| "mera dukaan dikhao" / "ನನ್ನ ಅಂಗಡಿ ತೋರಿಸು" | reads out how many items, scrolls to the grid |
| "saree ka daam 1400 karo" / "…chaudah sau kar do" / "ಸೀರೆ ಬೆಲೆ ಸಾವಿರದ ನಾನೂರು ಮಾಡಿ" | sets the price, and updates the price inside the descriptions |
| "do bik gaye" / "ಎರಡು ಮಾರಾಟವಾಯಿತು" | stock − 2 |

The item comes from the noun (and colour: "laal saree") in the command, or from the only listing. If several match,
the app asks "कौन सा सामान?" and shows them to tap. A price implausible for the category (saree ₹12), selling more
than is in stock, and "sold" on goods sold by weight (their quantity is the pack size) are refused with a spoken reason.

## Tests

```sh
cd server
npm test               # Vitest: STT, normaliser, 24 seller sentences, Claude path (mocked), sanity, vision, photo conflicts,
                       # sellers/listings/publish/ONDC/shop commands over HTTP, SQLite persistence, HTTP
npm run try-samples    # sends the Hindi and Kannada samples to the real Sarvam API (needs SARVAM_API_KEY)
npm run try-extract    # runs 4 sentences through Claude vs rules (needs ANTHROPIC_API_KEY)
npm run try-vision -- photo.jpg   # runs your photos through /api/vision's Claude call (needs ANTHROPIC_API_KEY)

cd ../client
npm run build && npm run a11y     # axe-core WCAG 2.1 AA audit of every screen (needs Chrome; CHROME_PATH to override)
```
