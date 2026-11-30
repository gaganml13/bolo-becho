import Anthropic from '@anthropic-ai/sdk';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { createApp, type AppConfig } from '../src/app.ts';
import { analysePhoto, sniffImageType, VISION_MODEL } from '../src/vision/index.ts';

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(50)]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 '), Buffer.alloc(50)]);

type Params = Record<string, any>;
function fakeClaude(reply: Record<string, unknown> | Error) {
  const calls: Params[] = [];
  const client = {
    beta: {
      messages: {
        parse: async (params: Params) => {
          calls.push(params);
          if (reply instanceof Error) throw reply;
          return reply;
        },
      },
    },
  } as unknown as Anthropic;
  return { client, calls };
}
const ok = (parsed_output: unknown) => ({ stop_reason: 'end_turn', model: VISION_MODEL, parsed_output, content: [] });

describe('sniffImageType', () => {
  it.each([
    [JPEG, 'image/jpeg'],
    [PNG, 'image/png'],
    [WEBP, 'image/webp'],
    [Buffer.from('GIF89a......'), null],
    [Buffer.from('hello'), null],
    [Buffer.alloc(0), null],
  ])('%#', (buf, type) => expect(sniffImageType(buf)).toBe(type));
});

describe('analysePhoto', () => {
  it('sends the image as base64 with a structured-output schema and tidies the answer', async () => {
    const { client, calls } = fakeClaude(ok({ item_type: ' Jhola Bag ', colour: 'blue', material_guess: 'Cotton' }));
    const { result } = await analysePhoto(client, JPEG, 'image/jpeg');
    expect(result).toEqual({ item_type: 'jhola bag', colour: 'blue', material_guess: 'cotton' });

    const req = calls[0];
    expect(req.model).toBe('claude-opus-5-5');
    expect(req.output_config.effort).toBe('low');
    expect(req.output_config.format.type).toBe('json_schema');
    const schema = req.output_config.format.schema;
    expect(schema.required).toEqual(['item_type', 'colour', 'material_guess']);
    const [image] = req.messages[0].content;
    expect(image).toEqual({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: JPEG.toString('base64') } });
  });

  it('turns blank strings into null', async () => {
    const { client } = fakeClaude(ok({ item_type: '  ', colour: null, material_guess: '' }));
    expect((await analysePhoto(client, PNG, 'image/png')).result).toEqual({ item_type: null, colour: null, material_guess: null });
  });

  it('rejects a refusal or an empty reply', async () => {
    await expect(analysePhoto(fakeClaude({ ...ok(null), stop_reason: 'refusal' }).client, JPEG, 'image/jpeg')).rejects.toThrow(/declined/);
    await expect(analysePhoto(fakeClaude(ok(null)).client, JPEG, 'image/jpeg')).rejects.toThrow(/No usable output/);
  });
});

async function withServer(config: AppConfig, fn: (base: string) => Promise<void>) {
  const server = createApp(config).listen(0);
  await new Promise((r) => server.once('listening', r));
  const { port } = server.address() as AddressInfo;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((r) => server.close(r));
  }
}

const postImage = (url: string, body: Buffer, type = 'image/jpeg') =>
  fetch(`${url}/api/vision`, { method: 'POST', headers: { 'content-type': type }, body: new Uint8Array(body) });

describe('POST /api/vision', () => {
  it('returns { item_type, colour, material_guess }', async () => {
    const { client } = fakeClaude(ok({ item_type: 'dupatta', colour: 'red', material_guess: 'silk' }));
    await withServer({ llmClient: client }, async (url) => {
      expect(await (await fetch(`${url}/api/vision/status`)).json()).toEqual({ available: true });
      const res = await postImage(url, JPEG);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ item_type: 'dupatta', colour: 'red', material_guess: 'silk' });
    });
  });

  it('trusts the bytes, not the Content-Type', async () => {
    const { client, calls } = fakeClaude(ok({ item_type: 'diya', colour: 'brown', material_guess: 'terracotta' }));
    await withServer({ llmClient: client }, async (url) => {
      expect((await postImage(url, PNG, 'application/octet-stream')).status).toBe(200);
      expect(calls[0].messages[0].content[0].source.media_type).toBe('image/png');
    });
  });

  it('is 503 without a key, before reading the photo', async () => {
    await withServer({}, async (url) => {
      expect(await (await fetch(`${url}/api/vision/status`)).json()).toEqual({ available: false });
      const res = await postImage(url, JPEG);
      expect(res.status).toBe(503);
      expect(((await res.json()) as { error: string }).error).toBe('vision_unconfigured');
    });
  });

  it('is 400 for something that is not an image', async () => {
    const { client, calls } = fakeClaude(ok({}));
    await withServer({ llmClient: client }, async (url) => {
      const res = await postImage(url, Buffer.from('not a photo'));
      expect(res.status).toBe(400);
      expect(((await res.json()) as { error: string }).error).toBe('invalid_image');
      expect(calls).toHaveLength(0);
    });
  });

  it('is 413 over 1.5 MB', async () => {
    const { client } = fakeClaude(ok({}));
    await withServer({ llmClient: client }, async (url) => {
      const res = await postImage(url, Buffer.concat([JPEG, Buffer.alloc(1600 * 1024)]));
      expect(res.status).toBe(413);
      expect(((await res.json()) as { error: string }).error).toBe('image_too_large');
    });
  });

  it('is 502 when Claude is unavailable, so the client skips silently', async () => {
    const err = new Anthropic.InternalServerError(500, { type: 'error', error: { type: 'api_error', message: 'boom' } }, 'boom', new Headers());
    await withServer({ llmClient: fakeClaude(err).client }, async (url) => {
      const res = await postImage(url, JPEG);
      expect(res.status).toBe(502);
      expect(((await res.json()) as { error: string }).error).toBe('vision_unavailable');
    });
  });
});
