import { describe, expect, it } from 'vitest';
import { normaliseNumbers } from '../../src/extract/normalise.ts';

const first = (text: string) => normaliseNumbers(text).mentions[0];

describe('spoken numbers → values', () => {
  it.each([
    // From the spec
    ['barah sau', 1200],
    ['dhai sau', 250],
    ['sawa sau', 125], // sawa = 1.25×
    ['sawa hazaar', 1250],
    ['dedh sau', 150], // dedh = 1.5×
    ['dedh hazaar', 1500],
    ['ek hazaar', 1000],
    ['hazaar', 1000],
    ['ondu saavira', 1000],
    // Hindi compounds and fractions
    ['sawa do sau', 225],
    ['saade teen sau', 350],
    ['paune do hazaar', 1750],
    ['paune sau', 75],
    ['do sau pachaas', 250],
    ['ek hazaar aur do sau', 1200],
    ['do lakh pachas hazaar', 250_000],
    ['पंद्रह सौ', 1500],
    ['साढ़े चार सौ', 450],
    ['ढाई हज़ार', 2500],
    // Kannada
    ['ondu saavirada ainooru', 1500],
    ['ಒಂದು ಸಾವಿರದ ಐನೂರು', 1500],
    ['ಎರಡು ಸಾವಿರ', 2000],
    ['ಇನ್ನೂರು', 200],
    ['ಐದು ನೂರು', 500],
    ['ippattu aidu', 25],
    // English and digits
    ['fifteen hundred', 1500],
    ['twelve hundred', 1200],
    ['twenty five', 25],
    ['one thousand two hundred', 1200],
    ['1.5k', 1500],
    ['2 hazaar', 2000],
    ['1,200', 1200],
    ['१२००', 1200],
    ['೫೦೦', 500],
  ])('%s = %d', (said, value) => {
    expect(first(said)?.value).toBe(value);
  });
});

describe('units', () => {
  it.each([
    ['ek darjan', 'count', 12, 'piece'],
    ['aadha darjan', 'count', 6, 'piece'],
    ['do dozen', 'count', 24, 'piece'],
    ['दो दर्जन', 'count', 24, 'piece'],
    ['paav kilo', 'weight', 250, 'g'],
    ['aadha kilo', 'weight', 500, 'g'],
    ['dedh kilo', 'weight', 1500, 'g'],
    ['ಅರ್ಧ ಕಿಲೋ', 'weight', 500, 'g'],
    ['ಎರಡೂವರೆ ಕೆಜಿ', 'weight', 2500, 'g'],
    ['500 gram', 'weight', 500, 'g'],
    ['250g', 'weight', 250, 'g'],
    ['ek litre', 'volume', 1000, 'ml'],
    ['6 meter', 'length', 6, 'm'],
    ['teen piece', 'count', 3, 'piece'],
    ['10 pcs', 'count', 10, 'piece'],
    ['५ पीस', 'count', 5, 'piece'],
    ['paanch set', 'count', 5, 'set'],
    ['do jodi', 'count', 2, 'pair'],
    ['char go', 'count', 4, 'piece'],
  ])('%s → %s %d %s', (said, kind, value, unit) => {
    expect(first(said)).toMatchObject({ kind, value, unit });
  });

  it.each([
    ['barah sau rupaye', 1200],
    ['₹1200', 1200],
    ['Rs. 1,200/-', 1200],
    ['INR 499', 499],
    ['ondu saavira rupayi', 1000],
    ['ಐನೂರು ರೂಪಾಯಿಗೆ', 500],
    ['तीन सौ रुपये', 300],
    ['fifteen hundred rupees', 1500],
  ])('%s is money ₹%d', (said, value) => {
    expect(first(said)).toMatchObject({ kind: 'money', value, unit: 'inr' });
  });

  it('a price word before a bare number makes it money', () => {
    expect(first('keemat 850')).toMatchObject({ kind: 'money', value: 850, priceCue: true });
    expect(first('ಬೆಲೆ ಎರಡು ಸಾವಿರ')).toMatchObject({ kind: 'money', value: 2000 });
  });

  it('a stock word after a bare number makes it a count', () => {
    expect(first('mooru ide')).toMatchObject({ kind: 'count', value: 3, stock: true });
    expect(first('ಹತ್ತು ಇವೆ')).toMatchObject({ kind: 'count', value: 10, stock: true });
  });
});

describe('words that only look like numbers', () => {
  it.each([
    ['daam pandrah sau kar do', [1500]], // "kar do" = do it, not 2
    ['mujhe bata do', []],
    ['ek saath le jao', [1]], // "ek saath" = together; "saath" is not 60
    ['tin ka dabba', []], // tin the metal
    ['kal aana', []], // kal = tomorrow
    ['so beautiful', []],
  ])('%s', (said, values) => {
    expect(normaliseNumbers(said).mentions.map((m) => m.value)).toEqual(values);
  });

  it('commas separate numbers: "ಎರಡು ಸಾವಿರ, ಮೂರು ಇವೆ" is 2000 and 3', () => {
    const { mentions } = normaliseNumbers('ಬೆಲೆ ಎರಡು ಸಾವಿರ, ಮೂರು ಇವೆ');
    expect(mentions.map((m) => [m.kind, m.value])).toEqual([['money', 2000], ['count', 3]]);
  });

  it('a stock cue in the next clause does not leak back', () => {
    const { mentions } = normaliseNumbers('keemat barah sau rupaye, teen piece hain');
    expect(mentions[0]).toMatchObject({ kind: 'money', value: 1200, stock: false });
    expect(mentions[1]).toMatchObject({ kind: 'count', value: 3, stock: true });
  });
});

describe('normalised text', () => {
  it('rewrites spoken amounts canonically and leaves other words alone', () => {
    expect(normaliseNumbers('Aam ka achaar, aadha kilo, do sau pachaas rupaye').text).toBe('Aam ka achaar, 500 g, ₹250');
    expect(normaliseNumbers('ek darjan chudiyan sawa sau rupaye mein').text).toBe('12 piece chudiyan ₹125 mein');
  });
});
