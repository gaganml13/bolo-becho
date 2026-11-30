import { describe, expect, it } from 'vitest';
import { parseCommand, parseName, parsePhone, parseVillage } from '../../src/shop/voice.ts';

describe('parsePhone', () => {
  it.each([
    ['9876543210', '9876543210'],
    ['98765 43210', '9876543210'],
    ['+91-98765-43210', '9876543210'],
    ['09876543210', '9876543210'],
    ['mera number hai nau aath saat chhe paanch chaar teen do ek shunya', '9876543210'],
    ['नौ आठ सात छह पाँच चार तीन दो एक शून्य', '9876543210'],
    ['ಒಂಬತ್ತು ಎಂಟು ಏಳು ಆರು ಐದು ನಾಲ್ಕು ಮೂರು ಎರಡು ಒಂದು ಸೊನ್ನೆ', '9876543210'],
    ['nine eight seven six five, four three two one zero', '9876543210'],
    ['atthanve chhihattar chauvan battis das', '9876543210'], // spoken in pairs: 98 76 54 32 10
    ['nine double eight seven six five four three two one', '9887654321'],
    ['७००७० ८९८९८', '7007089898'],
  ])('%s → %s', (said, phone) => expect(parsePhone(said)).toBe(phone));

  it.each(['12345', '1234567890', 'mera number', '98765 4321', ''])('rejects %j', (said) => expect(parsePhone(said)).toBeNull());
});

describe('parseName / parseVillage', () => {
  it.each([
    ['Mera naam Sunita Devi hai', 'Sunita Devi'],
    ['मेरा नाम सुनीता देवी है', 'सुनीता देवी'],
    ['ನನ್ನ ಹೆಸರು ಲಕ್ಷ್ಮಿ', 'ಲಕ್ಷ್ಮಿ'],
    ['My name is Asha', 'Asha'],
    ['sunita', 'Sunita'],
  ])('name: %s → %s', (said, name) => expect(parseName(said)).toBe(name));

  it.each([
    ['Main Chiraigaon se hoon', 'Chiraigaon'],
    ['मेरा गाँव चिरईगांव है', 'चिरईगांव'],
    ['ನಮ್ಮ ಊರು ಮಂಡ್ಯ', 'ಮಂಡ್ಯ'],
    ['ನಾನು ಇಳಕಲ್‌ನಿಂದ', 'ಇಳಕಲ್‌'],
    ['I am from Channapatna', 'Channapatna'],
  ])('village: %s → %s', (said, v) => expect(parseVillage(said)).toBe(v));

  it('returns null when only filler words were heard', () => {
    expect(parseName('mera naam hai')).toBeNull();
  });
});

describe('parseCommand', () => {
  it.each([
    ['mera dukaan dikhao'],
    ['meri dukan dikhaiye'],
    ['मेरी दुकान दिखाओ'],
    ['ನನ್ನ ಅಂಗಡಿ ತೋರಿಸು'],
    ['show my shop'],
  ])('%s → show_shop', (said) => expect(parseCommand(said)).toEqual({ intent: 'show_shop' }));

  it.each([
    ['saree ka daam 1400 karo', 1400, 'Saree'],
    ['saree ka daam chaudah sau kar do', 1400, 'Saree'],
    ['साड़ी का दाम चौदह सौ करो', 1400, 'Saree'],
    ['laal dupatta ki keemat dedh hazaar rakho', 1500, 'Dupatta'],
    ['ಸೀರೆ ಬೆಲೆ ಸಾವಿರದ ನಾನೂರು ಮಾಡಿ', 1400, 'Saree'],
    ['make the saree price 1,400 rupees', 1400, 'Saree'],
    ['daam 900 karo', 900, null],
  ])('%s → set_price %d', (said, price, noun) => {
    const c = parseCommand(said);
    expect(c).toMatchObject({ intent: 'set_price', price });
    if (c.intent === 'set_price') expect(c.item.noun?.en ?? null).toBe(noun);
  });

  it('keeps the colour to tell two sarees apart', () => {
    const c = parseCommand('laal saree ka daam 1400 karo');
    expect(c.intent === 'set_price' && c.item.colours).toEqual(['red']);
  });

  it.each([
    ['do bik gaye', 2],
    ['दो बिक गए', 2],
    ['ek bik gaya', 1],
    ['bik gaya', 1],
    ['saree teen bik gayi', 3],
    ['ಎರಡು ಮಾರಾಟವಾಯಿತು', 2],
    ['two sold', 2],
  ])('%s → sold %d', (said, count) => expect(parseCommand(said)).toMatchObject({ intent: 'sold', count }));

  it('says when it did not understand', () => {
    expect(parseCommand('aaj mausam accha hai')).toEqual({ intent: 'unknown' });
  });
});
