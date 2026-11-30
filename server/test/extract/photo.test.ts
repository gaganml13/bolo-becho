import Anthropic from '@anthropic-ai/sdk';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.ts';
import { extractListing } from '../../src/extract/index.ts';
import { categoryForItem, detectPhotoConflicts } from '../../src/extract/photo.ts';
import { extractWithRules } from '../../src/extract/rules.ts';

const HI = 'यह लाल बनारसी सिल्क दुपट्टा है, कीमत बारह सौ रुपये, तीन पीस हैं';
const HI_ROMAN = 'Yeh laal banarasi silk dupatta hai, keemat barah sau rupaye, teen piece hain';

describe('photo conflict question', () => {
  it.each([
    [HI, 'hi-IN', 'आपने लाल बोला, फ़ोटो में नीला दिख रहा है। कौन सा सही है?'],
    [HI_ROMAN, 'hi-IN', 'आपने लाल बोला, फ़ोटो में नीला दिख रहा है। कौन सा सही है?'], // romanised speech, native-script question
    ['ಇದು ಕೆಂಪು ರೇಷ್ಮೆ ಸೀರೆ, ಬೆಲೆ ಎರಡು ಸಾವಿರ ರೂಪಾಯಿ', 'kn-IN', 'ನೀವು ಕೆಂಪು ಅಂದಿರಿ, ಆದರೆ ಫೋಟೋದಲ್ಲಿ ನೀಲಿ ಕಾಣುತ್ತಿದೆ. ಯಾವುದು ಸರಿ?'],
    ['Red cotton kurta, 450 rupees, 5 available', 'en-IN', 'You said red, but the photo shows blue. Which one is right?'],
    ['ई लाल साड़ी बा, दाम दू हजार', 'bho-IN', 'रउआ लाल बोलनी, बाकिर फोटो में नीला लउकत बा। कवन सही बा?'],
  ])('%s', (transcript, language, question) => {
    const [c, ...rest] = detectPhotoConflicts(transcript, language, { colour: 'blue' });
    expect(rest).toEqual([]);
    expect(c.field).toBe('colour');
    expect(c.question).toBe(question);
    expect(c.spoken.value).toBe('red');
    expect(c.photo.value).toBe('blue');
  });

  it('keeps the seller’s word and gives both options in their language', () => {
    const [c] = detectPhotoConflicts(HI_ROMAN, 'hi-IN', { colour: 'blue' });
    expect(c.spoken).toEqual({ value: 'red', word: 'laal', label: 'लाल' });
    expect(c.photo).toEqual({ value: 'blue', label: 'नीला' });
  });

  it.each([
    ['maroon', 'close shade'],
    ['pink', 'close shade'],
    ['multicolour', 'photo has no single colour'],
    ['red', 'same'],
  ])('no question when the photo says %s (%s)', (colour) => {
    expect(detectPhotoConflicts(HI, 'hi-IN', { colour })).toEqual([]);
  });

  it('no question when the seller named no colour (the photo just fills the gap)', () => {
    expect(detectPhotoConflicts('banarasi silk dupatta, 1200 rupaye', 'hi-IN', { colour: 'blue' })).toEqual([]);
  });

  it('no question when any of the spoken colours matches ("laal aur hara")', () => {
    expect(detectPhotoConflicts('laal aur hara dupatta, 800 rupaye', 'hi-IN', { colour: 'green' })).toEqual([]);
  });

  it('no question without a photo', () => {
    expect(detectPhotoConflicts(HI, 'hi-IN', undefined)).toEqual([]);
  });

  it('asks about the item when the photo shows something else', () => {
    const [c] = detectPhotoConflicts(HI_ROMAN, 'hi-IN', { item_type: 'jhola bag', colour: 'red' });
    expect(c.field).toBe('item');
    expect(c.question).toBe('आपने दुपट्टा बोला, फ़ोटो में बैग दिख रहा है। कौन सा सही है?');
    expect(c.photo.value).toBe('jhola bag'); // sent back as confirmed.item_type if chosen
  });

  it('uses feminine agreement for साड़ी', () => {
    const [c] = detectPhotoConflicts('yeh cotton bag hai, 300 rupaye', 'hi-IN', { item_type: 'saree' });
    expect(c.question).toBe('आपने बैग बोला, फ़ोटो में साड़ी दिख रही है। कौन सा सही है?');
  });

  it('does not ask when the classifier confuses similar items (dupatta vs saree, diya vs lamp)', () => {
    expect(detectPhotoConflicts(HI, 'hi-IN', { item_type: 'saree' })).toEqual([]);
    expect(detectPhotoConflicts('mitti ke diye, 12 ka set', 'hi-IN', { item_type: 'lamp' })).toEqual([]);
  });

  it('can ask about both, colour first', () => {
    const c = detectPhotoConflicts(HI, 'hi-IN', { item_type: 'tote bag', colour: 'blue' });
    expect(c.map((x) => x.field)).toEqual(['colour', 'item']);
  });

  it('never re-asks a field the seller confirmed', () => {
    expect(detectPhotoConflicts(HI, 'hi-IN', { item_type: 'tote bag', colour: 'blue' }, { colour: 'blue', item_type: 'tote bag' })).toEqual([]);
    expect(detectPhotoConflicts(HI, 'hi-IN', { item_type: 'tote bag', colour: 'blue' }, { colour: 'red' }).map((x) => x.field)).toEqual(['item']);
  });
});

describe('categoryForItem', () => {
  it.each([
    ['jhola bag', 'bag'],
    ['tote', 'bag'],
    ['silk saree', 'saree'],
    ['terracotta diyas', 'pottery'],
    ['brass lamp', 'home_decor'],
    ['earrings', 'jewellery'],
    ['laddoo', 'food'],
    ['spaceship', null],
    ['', null],
  ])('%s → %s', (item, cat) => expect(categoryForItem(item)).toBe(cat));
});

describe('rules with a confirmed answer', () => {
  it('uses the confirmed colour in name, titles and description (native script)', () => {
    const { listing } = extractWithRules(HI, 'hi-IN', { colour: 'blue' }, { colour: 'blue' });
    expect(listing.colour).toBe('blue');
    expect(listing.field_confidence.colour).toBe(0.95);
    expect(listing.product_name).toBe('नीला बनारसी सिल्क दुपट्टा');
    expect(listing.title_local).toBe('नीला बनारसी सिल्क दुपट्टा');
    expect(listing.title_en).toBe('Blue Banarasi Silk Dupatta');
    expect(listing.description_local).toContain('नीला');
    expect(listing.price_inr).toBe(1200);
  });

  it('uses the confirmed item (romanised speech keeps English words)', () => {
    const { listing } = extractWithRules(HI_ROMAN, 'hi-IN', { item_type: 'jhola bag' }, { item_type: 'jhola bag' });
    expect(listing.category).toBe('bag');
    expect(listing.product_name).toBe('laal banarasi silk jhola bag');
    expect(listing.title_en).toBe('Red Banarasi Silk Jhola Bag');
  });

  it('takes the category from the photo when the seller never named the item', () => {
    const { listing } = extractWithRules('keemat paanch sau rupaye, do piece hain', 'hi-IN', { item_type: 'jhola bag', colour: 'blue', material: 'cotton' });
    expect(listing).toMatchObject({ category: 'bag', colour: 'blue', material: 'cotton', price_inr: 500, quantity: 2 });
    expect(listing.field_confidence.colour).toBe(0.5);
  });
});

describe('extractListing with photo attributes', () => {
  it('returns the conflicts, and none once the seller has answered', async () => {
    const first = await extractListing({ transcript: HI, language: 'hi-IN', photo: { colour: 'blue', item_type: 'dupatta' } });
    expect(first.conflicts.map((c) => c.field)).toEqual(['colour']);
    expect(first.listing.colour).toBe('red'); // the seller's words win until they say otherwise

    const second = await extractListing({ transcript: HI, language: 'hi-IN', photo: { colour: 'blue', item_type: 'dupatta' }, confirmed: { colour: 'blue' } });
    expect(second.conflicts).toEqual([]);
    expect(second.listing.colour).toBe('blue');
  });

  it('tells Claude what the seller confirmed', async () => {
    const calls: Array<Record<string, any>> = [];
    const client = {
      beta: { messages: { parse: async (p: Record<string, any>) => (calls.push(p), Promise.reject(new SyntaxError('x'))) } },
    } as unknown as Anthropic;
    await extractListing({ transcript: HI, language: 'hi-IN', photo: { colour: 'blue', item_type: 'dupatta' }, confirmed: { colour: 'blue' } }, { llm: client });
    const prompt = calls[0].messages[0].content as string;
    expect(prompt).toContain('"item_type":"dupatta"');
    expect(prompt).toContain('Seller confirmed after a follow-up question');
    expect(prompt).toContain('{"colour":"blue"}');
  });

  it('round-trips over HTTP', async () => {
    const server = createApp({}).listen(0);
    await new Promise((r) => server.once('listening', r));
    const { port } = server.address() as AddressInfo;
    try {
      const post = (body: unknown) =>
        fetch(`http://127.0.0.1:${port}/api/extract`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const res = await post({ transcript: HI_ROMAN, language: 'hi-IN', photo: { item_type: 'dupatta', colour: 'blue', material: 'silk' } });
      const body = (await res.json()) as Record<string, any>;
      expect(body.conflicts).toHaveLength(1);
      expect(body.conflicts[0].question).toBe('आपने लाल बोला, फ़ोटो में नीला दिख रहा है। कौन सा सही है?');

      expect((await post({ transcript: 'x', confirmed: { colour: 'blue', size: 'L' } })).status).toBe(400);
    } finally {
      await new Promise((r) => server.close(r));
    }
  });
});
