import Anthropic from '@anthropic-ai/sdk';
import express, { type ErrorRequestHandler } from 'express';
import { extractListing } from './extract/index.ts';
import { ExtractRequestSchema } from './extract/schema.ts';
import { SttError, transcribeWithSarvam } from './sarvam.ts';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { registerShopRoutes } from './shop/routes.ts';
import type { Store } from './shop/store.ts';
import { analysePhoto, sniffImageType, VisionError } from './vision/index.ts';

export interface AppConfig {
  sarvamApiKey?: string;
  sarvamApiUrl?: string;
  sarvamModel?: string;
  /** Injected in tests */
  fetchImpl?: typeof fetch;
  /** Enables Claude for /api/extract; without it the rule-based extractor is used. */
  anthropicApiKey?: string;
  /** Injected in tests instead of a real client */
  llmClient?: Anthropic;
  extractModel?: string;
  extractEffort?: 'low' | 'medium' | 'high';
  visionModel?: string;
  /** SQLite + photo store for sellers and listings; shop routes are off without it. */
  store?: Store;
  /** e.g. https://bolobecho.in — used for absolute links in ONDC JSON; defaults to the request's host. */
  publicBaseUrl?: string;
  /** Built client (client/dist) to serve, with SPA fallback; for single-container deploys. */
  staticDir?: string;
}

/** 60 s of 16 kHz mono 16-bit WAV is ~1.9 MB; leave room for other encodings. */
const MAX_BODY = '8mb';
/** The client compresses photos to ≤ 1 MB; allow some headroom. */
const MAX_PHOTO = '1536kb';

export function createApp(config: AppConfig) {
  const app = express();
  app.disable('x-powered-by');
  const hasKey = Boolean(config.sarvamApiKey);

  const llm = config.llmClient ?? (config.anthropicApiKey ? new Anthropic({ apiKey: config.anthropicApiKey, timeout: 60_000 }) : undefined);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  /** Lets the client decide up front whether to record for the server or use browser SpeechRecognition. */
  app.get('/api/stt/status', (_req, res) => {
    res.json({ provider: hasKey ? 'sarvam' : 'browser' });
  });

  /**
   * POST /api/stt
   * Body: raw audio bytes (Content-Type audio/wav preferred; audio/webm, audio/ogg, audio/mp4 also accepted).
   * 200 → { text, language, confidence, provider, durationSec }
   */
  app.post(
    '/api/stt',
    express.raw({ type: ['audio/*', 'application/octet-stream'], limit: MAX_BODY }),
    async (req, res, next) => {
      if (!hasKey) {
        res.status(503).json({ error: 'stt_unconfigured', message: 'SARVAM_API_KEY is not set; use the browser fallback' });
        return;
      }
      const body = req.body as unknown;
      if (!Buffer.isBuffer(body) || body.length === 0) {
        res.status(400).json({ error: 'no_audio', message: 'Send the recording as the request body with an audio/* Content-Type' });
        return;
      }
      try {
        const result = await transcribeWithSarvam(body, req.get('content-type') ?? '', {
          apiKey: config.sarvamApiKey!,
          apiUrl: config.sarvamApiUrl,
          model: config.sarvamModel,
          fetchImpl: config.fetchImpl,
        });
        res.json(result);
      } catch (err) {
        next(err);
      }
    },
  );

  /** The client skips the upload entirely when vision is not configured. */
  app.get('/api/vision/status', (_req, res) => {
    res.json({ available: Boolean(llm) });
  });

  /**
   * POST /api/vision
   * Body: raw JPEG/PNG/WebP bytes (≤ 1.5 MB).
   * 200 → { item_type, colour, material_guess }. Any non-200 means "no attributes": the client carries on without them.
   */
  app.post(
    '/api/vision',
    (_req, res, next) => {
      // Refuse before reading the body when there is no model to send it to.
      if (!llm) res.status(503).json({ error: 'vision_unconfigured', message: 'ANTHROPIC_API_KEY is not set' });
      else next();
    },
    express.raw({ type: ['image/*', 'application/octet-stream'], limit: MAX_PHOTO }),
    async (req, res) => {
      const body = req.body as unknown;
      const mediaType = Buffer.isBuffer(body) ? sniffImageType(body) : null;
      if (!mediaType) {
        res.status(400).json({ error: 'invalid_image', message: 'Send a JPEG, PNG or WebP image as the request body' });
        return;
      }
      try {
        const { result } = await analysePhoto(llm!, body as Buffer, mediaType, { model: config.visionModel });
        res.json(result);
      } catch (err) {
        if (err instanceof Anthropic.APIError || err instanceof VisionError) {
          console.warn(`[vision] ${err instanceof Anthropic.APIError ? `API error ${err.status ?? ''}` : err.message}`);
          res.status(502).json({ error: 'vision_unavailable', message: 'Photo analysis is unavailable right now' });
          return;
        }
        console.error('[vision] unexpected error', err);
        res.status(500).json({ error: 'internal', message: 'Unexpected server error' });
      }
    },
  );

  /**
   * POST /api/extract
   * Body: { transcript, language?: "hi-IN", photo?: { item_type?, colour?, material?, … }, confirmed?: { colour?, item_type? } }
   * 200 → { listing, warnings, source: "llm" | "rules", model?, normalised, conflicts }
   */
  app.post('/api/extract', express.json({ limit: '64kb' }), async (req, res, next) => {
    const parsed = ExtractRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'invalid_request',
        message: parsed.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; '),
      });
      return;
    }
    try {
      res.json(
        await extractListing(parsed.data, {
          llm,
          model: config.extractModel,
          effort: config.extractEffort,
          log: (m) => console.warn(m),
        }),
      );
    } catch (err) {
      next(err);
    }
  });

  if (config.store) registerShopRoutes(app, config.store, { publicBaseUrl: config.publicBaseUrl });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'not_found', message: 'No such endpoint' });
  });

  if (config.staticDir && existsSync(join(config.staticDir, 'index.html'))) {
    const dir = resolve(config.staticDir);
    app.use(express.static(dir, { index: false, maxAge: '1h' }));
    // Client-side routes (/p/:id, /shop, …) all load the app.
    app.get('*', (_req, res) => res.sendFile(join(dir, 'index.html')));
  }

  const onError: ErrorRequestHandler = (err, req, res, _next) => {
    if (err instanceof SttError) {
      res.status(err.status).json({ error: err.code, message: err.message });
      return;
    }
    const e = err as { type?: string; status?: number };
    if (e.type === 'entity.too.large') {
      if (req.path === '/api/vision' || req.path.endsWith('/photo')) res.status(413).json({ error: 'image_too_large', message: `Photo exceeds ${MAX_PHOTO}` });
      else res.status(413).json({ error: 'audio_too_large', message: `Audio exceeds ${MAX_BODY}` });
      return;
    }
    console.error('[stt] unexpected error', err);
    res.status(500).json({ error: 'internal', message: 'Unexpected server error' });
  };
  app.use(onError);

  return app;
}
