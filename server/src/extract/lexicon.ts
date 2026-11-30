// Spoken-number and unit vocabulary for Hindi (Devanagari + romanised), Kannada (script +
// romanised) and Indian English. Keys are matched after `wordKey()` normalisation.

/** Lower-cases Latin, drops the Devanagari nukta and folds chandrabindu → anusvara. */
export function wordKey(word: string): string {
  return word.normalize('NFC').replace(/़/g, '').replace(/ँ/g, 'ं').toLowerCase();
}

export type NumberWord =
  | { type: 'unit'; value: number } // 0–99 (+ fractions, + Kannada hundreds like "ainooru" = 500): additive
  | { type: 'mult'; value: number } // sau / nooru / hundred = 100, hazaar = 1000, lakh, crore
  | { type: 'frac'; delta: number }; // sawa +0.25, saade +0.5, paune −0.25 applied to the next number

const units: Array<[number, string[]]> = [
  // ---- Hindi (romanised + Devanagari) and English ----
  [0, ['shunya', 'sunya', 'zero', 'शून्य']],
  [1, ['ek', 'one', 'एक']],
  [2, ['do', 'two', 'दो']],
  [3, ['teen', 'tin', 'three', 'तीन']],
  [4, ['char', 'chaar', 'four', 'चार']],
  [5, ['paanch', 'panch', 'paach', 'five', 'पांच', 'पाँच', 'पाच']],
  [6, ['chhe', 'chhah', 'chah', 'che', 'six', 'छह', 'छः', 'छे', 'छै']],
  [7, ['saat', 'seven', 'सात']],
  [8, ['aath', 'aat', 'eight', 'आठ']],
  [9, ['nau', 'nine', 'नौ']],
  [10, ['das', 'dus', 'ten', 'दस']],
  [11, ['gyarah', 'gyaarah', 'gyara', 'eleven', 'ग्यारह']],
  [12, ['barah', 'baarah', 'bara', 'baara', 'twelve', 'बारह']],
  [13, ['terah', 'tera', 'thirteen', 'तेरह']],
  [14, ['chaudah', 'chauda', 'fourteen', 'चौदह']],
  [15, ['pandrah', 'pandra', 'pundrah', 'fifteen', 'पंद्रह', 'पन्द्रह']],
  [16, ['solah', 'sola', 'sixteen', 'सोलह']],
  [17, ['satrah', 'satra', 'seventeen', 'सत्रह']],
  [18, ['atharah', 'athaarah', 'athara', 'eighteen', 'अठारह']],
  [19, ['unnis', 'unees', 'unnees', 'nineteen', 'उन्नीस']],
  [20, ['bees', 'bis', 'twenty', 'बीस']],
  [21, ['ikkis', 'ikkees', 'इक्कीस']],
  [22, ['baais', 'bais', 'बाईस']],
  [23, ['teis', 'तेईस']],
  [24, ['chaubis', 'chaubees', 'चौबीस']],
  [25, ['pachchis', 'pachees', 'pachis', 'pachchees', 'पच्चीस']],
  [26, ['chhabbis', 'chhabbees', 'छब्बीस']],
  [27, ['sattais', 'sattaees', 'सत्ताईस']],
  [28, ['atthais', 'athais', 'अट्ठाईस']],
  [29, ['untees', 'untis', 'उनतीस']],
  [30, ['tees', 'thirty', 'तीस']],
  [31, ['ikattis', 'iktees', 'इकतीस']],
  [32, ['battis', 'battees', 'बत्तीस']],
  [33, ['taintis', 'tentees', 'तैंतीस']],
  [34, ['chautis', 'chontees', 'चौंतीस']],
  [35, ['paintis', 'paintees', 'पैंतीस']],
  [36, ['chhattis', 'chhattees', 'छत्तीस']],
  [37, ['saintis', 'saintees', 'सैंतीस']],
  [38, ['adtis', 'artees', 'अड़तीस']],
  [39, ['untalis', 'उनतालीस']],
  [40, ['chalis', 'chaalis', 'chaalees', 'forty', 'चालीस']],
  [41, ['iktalis', 'इकतालीस']],
  [42, ['bayalis', 'बयालीस']],
  [43, ['taintalis', 'तैंतालीस']],
  [44, ['chavalis', 'चवालीस']],
  [45, ['paintalis', 'paintaalees', 'पैंतालीस']],
  [46, ['chhiyalis', 'छियालीस']],
  [47, ['saintalis', 'सैंतालीस']],
  [48, ['adtalis', 'अड़तालीस']],
  [49, ['unchas', 'उनचास']],
  [50, ['pachas', 'pachaas', 'fifty', 'पचास']],
  [51, ['ikyavan', 'इक्यावन']],
  [52, ['bavan', 'baavan', 'बावन']],
  [53, ['tirpan', 'तिरपन']],
  [54, ['chauvan', 'चौवन']],
  [55, ['pachpan', 'पचपन']],
  [56, ['chhappan', 'छप्पन']],
  [57, ['sattavan', 'सत्तावन']],
  [58, ['atthavan', 'अट्ठावन']],
  [59, ['unsath', 'उनसठ']],
  [60, ['saath', 'sixty', 'साठ']],
  [61, ['iksath', 'इकसठ']],
  [62, ['basath', 'बासठ']],
  [63, ['tirsath', 'तिरसठ']],
  [64, ['chausath', 'चौंसठ']],
  [65, ['painsath', 'पैंसठ']],
  [66, ['chhiyasath', 'छियासठ']],
  [67, ['sadsath', 'सड़सठ']],
  [68, ['adsath', 'अड़सठ']],
  [69, ['unhattar', 'उनहत्तर']],
  [70, ['sattar', 'seventy', 'सत्तर']],
  [71, ['ikhattar', 'इकहत्तर']],
  [72, ['bahattar', 'बहत्तर']],
  [73, ['tihattar', 'तिहत्तर']],
  [74, ['chauhattar', 'चौहत्तर']],
  [75, ['pachattar', 'pachhattar', 'पचहत्तर']],
  [76, ['chhihattar', 'छिहत्तर']],
  [77, ['satattar', 'सतहत्तर']],
  [78, ['athattar', 'अठहत्तर']],
  [79, ['unasi', 'उन्यासी']],
  [80, ['assi', 'eighty', 'अस्सी']],
  [81, ['ikyasi', 'इक्यासी']],
  [82, ['bayasi', 'बयासी']],
  [83, ['tirasi', 'तिरासी']],
  [84, ['chaurasi', 'चौरासी']],
  [85, ['pachasi', 'पचासी']],
  [86, ['chhiyasi', 'छियासी']],
  [87, ['sattasi', 'सत्तासी']],
  [88, ['athasi', 'अट्ठासी']],
  [89, ['nawasi', 'navasi', 'नवासी']],
  [90, ['nabbe', 'ninety', 'नब्बे']],
  [91, ['ikyanve', 'इक्यानवे']],
  [92, ['banve', 'बानवे']],
  [93, ['tiranve', 'तिरानवे']],
  [94, ['chauranve', 'चौरानवे']],
  [95, ['pachanve', 'पचानवे']],
  [96, ['chhiyanve', 'छियानवे']],
  [97, ['sattanve', 'सत्तानवे']],
  [98, ['atthanve', 'अट्ठानवे']],
  [99, ['ninyanve', 'निन्यानवे']],
  // Fractions that stand alone as numbers
  [0.25, ['paav', 'pav', 'pao', 'पाव', 'quarter', 'kaal', 'kaalu', 'ಕಾಲು']],
  [0.5, ['aadha', 'adha', 'aadhi', 'adhi', 'आधा', 'आधी', 'आधे', 'half', 'ardha', 'ಅರ್ಧ']],
  [1.5, ['dedh', 'derh', 'डेढ़', 'डेढ', 'ondoovare', 'onduvare', 'ಒಂದೂವರೆ', 'ಒಂದುವರೆ']],
  [2.5, ['dhai', 'dhaai', 'adhai', 'adhaai', 'ढाई', 'अढ़ाई', 'eraduvare', 'eradoovare', 'ಎರಡೂವರೆ', 'ಎರಡುವರೆ']],
  [3.5, ['mooruvare', 'ಮೂರೂವರೆ']],
  // ---- Kannada (romanised + script) ----
  [1, ['ondu', 'ಒಂದು']],
  [2, ['eradu', 'yeradu', 'ಎರಡು']],
  [3, ['mooru', 'muru', 'ಮೂರು']],
  [4, ['naalku', 'nalku', 'ನಾಲ್ಕು']],
  [5, ['aidu', 'aydu', 'ಐದು']],
  [6, ['aaru', 'ಆರು']],
  [7, ['elu', 'yelu', 'ಏಳು']],
  [8, ['entu', 'yentu', 'ಎಂಟು']],
  [9, ['ombattu', 'ಒಂಬತ್ತು']],
  [10, ['hattu', 'ಹತ್ತು']],
  [11, ['hannondu', 'ಹನ್ನೊಂದು']],
  [12, ['hanneradu', 'ಹನ್ನೆರಡು']],
  [13, ['hadimooru', 'ಹದಿಮೂರು']],
  [14, ['hadinaalku', 'ಹದಿನಾಲ್ಕು']],
  [15, ['hadinaidu', 'ಹದಿನೈದು']],
  [16, ['hadinaaru', 'ಹದಿನಾರು']],
  [17, ['hadinelu', 'ಹದಿನೇಳು']],
  [18, ['hadinentu', 'ಹದಿನೆಂಟು']],
  [19, ['hattombattu', 'ಹತ್ತೊಂಬತ್ತು']],
  [20, ['ippattu', 'ಇಪ್ಪತ್ತು']],
  [25, ['ippattaidu', 'ಇಪ್ಪತ್ತೈದು']],
  [30, ['moovattu', 'ಮೂವತ್ತು']],
  [40, ['nalavattu', 'ನಲವತ್ತು']],
  [50, ['aivattu', 'ಐವತ್ತು']],
  [60, ['aravattu', 'ಅರವತ್ತು']],
  [70, ['eppattu', 'ಎಪ್ಪತ್ತು']],
  [80, ['embattu', 'ಎಂಬತ್ತು']],
  [90, ['tombattu', 'ತೊಂಬತ್ತು']],
  [150, ['nooraivattu', 'ನೂರೈವತ್ತು']],
  [200, ['innooru', 'ಇನ್ನೂರು']],
  [250, ['innooraivattu', 'ಇನ್ನೂರೈವತ್ತು']],
  [300, ['munnooru', 'ಮುನ್ನೂರು']],
  [400, ['naanooru', 'nanooru', 'ನಾನೂರು', 'ನಾನ್ನೂರು']],
  [500, ['ainooru', 'ainuru', 'ಐನೂರು', 'ಐದುನೂರು']],
  [600, ['aarunooru', 'ಆರುನೂರು']],
  [700, ['elunooru', 'ಏಳುನೂರು']],
  [800, ['entunooru', 'ಎಂಟುನೂರು']],
  [900, ['ombainooru', 'ಒಂಬೈನೂರು']],
];

const mults: Array<[number, string[]]> = [
  [100, ['sau', 'so', 'saw', 'hundred', 'सौ', 'nooru', 'nuru', 'ನೂರು', 'ನೂರ']],
  [1000, ['hazaar', 'hazar', 'hajar', 'hajaar', 'thousand', 'k', 'हज़ार', 'हजार', 'saavira', 'savira', 'saavirada', 'saviradha', 'ಸಾವಿರ', 'ಸಾವಿರದ']],
  [100_000, ['lakh', 'laakh', 'lac', 'lakhs', 'लाख', 'laksha', 'ಲಕ್ಷ']],
  [10_000_000, ['crore', 'karod', 'करोड़', 'करोड', 'koti', 'ಕೋಟಿ']],
];

const fracs: Array<[number, string[]]> = [
  [0.25, ['sawa', 'savva', 'sava', 'सवा']],
  [0.5, ['saade', 'saadhe', 'sade', 'sadhe', 'साढ़े', 'साढे']],
  [-0.25, ['paune', 'pone', 'paun', 'पौने']],
];

export const NUMBER_WORDS = new Map<string, NumberWord>();
for (const [value, words] of units) {
  for (const w of words) if (!NUMBER_WORDS.has(wordKey(w))) NUMBER_WORDS.set(wordKey(w), { type: 'unit', value });
}
for (const [value, words] of mults) for (const w of words) NUMBER_WORDS.set(wordKey(w), { type: 'mult', value });
for (const [delta, words] of fracs) for (const w of words) NUMBER_WORDS.set(wordKey(w), { type: 'frac', delta });

/**
 * Words that are numbers only in numeric context: "do" (2 / "kar do" = do it),
 * "saath" (60 / "ke saath" = with), "so"/"saw" (100 / English), "kaal" (quarter / "kal" = tomorrow),
 * "tin" (3 / tin metal), "k", "one" ("one of"), "aaru" (6 / Kannada "who"), "char", "pao"/"pav" (bread).
 */
export const AMBIGUOUS = new Set(
  ['do', 'दो', 'saath', 'so', 'saw', 'kaal', 'kaalu', 'tin', 'k', 'one', 'aaru', 'ಆರು', 'elu', 'pao', 'pav', 'aadhi', 'adhi', 'char', 'sava', 'bara', 'tera', 'sola', 'satra', 'che']
    .map(wordKey),
);

/** Verb helpers after which "do"/"दो" means "give/do", e.g. "kar do", "bata do". */
export const VERB_BEFORE_DO = new Set(
  ['kar', 'karo', 'de', 'le', 'bata', 'dikha', 'rakh', 'bhej', 'bol', 'likh', 'badal', 'hata', 'jod', 'laga', 'chhod', 'bana',
    'कर', 'दे', 'ले', 'बता', 'दिखा', 'रख', 'भेज', 'बोल', 'लिख', 'बदल', 'हटा', 'जोड़', 'लगा', 'छोड़', 'बना'].map(wordKey),
);

export type UnitKind = 'money' | 'weight' | 'volume' | 'length' | 'count';
export type CanonicalUnit = 'inr' | 'g' | 'ml' | 'm' | 'inch' | 'piece' | 'set' | 'pair' | 'box';

export interface UnitWord {
  kind: UnitKind;
  unit: CanonicalUnit;
  /** Multiply the spoken number by this to get the canonical unit (kilo → 1000 g, darjan → 12 piece) */
  factor: number;
}

const unitWords: Array<[UnitWord, string[]]> = [
  [{ kind: 'money', unit: 'inr', factor: 1 }, ['rupaye', 'rupaiye', 'rupay', 'rupaya', 'rupiya', 'rupaiya', 'rupee', 'rupees', 'rs', 'inr', 'rupayi', 'rupaayi', 'rupai', '₹', 'रुपये', 'रुपए', 'रुपया', 'रुपयों', 'रु', 'ರೂಪಾಯಿ', 'ರೂಪಾಯಿಗೆ', 'ರೂಪಾಯಿಗಳು', 'ರೂ', 'bucks']],
  [{ kind: 'weight', unit: 'g', factor: 1000 }, ['kilo', 'kilos', 'kg', 'kgs', 'kilogram', 'kilograms', 'किलो', 'किलोग्राम', 'ಕಿಲೋ', 'ಕೆಜಿ', 'ಕಿಲೋಗ್ರಾಂ']],
  [{ kind: 'weight', unit: 'g', factor: 1 }, ['gram', 'grams', 'gm', 'gms', 'g', 'ग्राम', 'ಗ್ರಾಂ', 'ಗ್ರಾಮ್']],
  [{ kind: 'volume', unit: 'ml', factor: 1000 }, ['litre', 'liter', 'litres', 'liters', 'ltr', 'l', 'लीटर', 'ಲೀಟರ್']],
  [{ kind: 'volume', unit: 'ml', factor: 1 }, ['ml', 'मिली', 'ಮಿಲಿ']],
  [{ kind: 'length', unit: 'm', factor: 1 }, ['meter', 'metre', 'meters', 'metres', 'mtr', 'm', 'मीटर', 'ಮೀಟರ್']],
  [{ kind: 'length', unit: 'm', factor: 0.9144 }, ['gaj', 'gaz', 'yard', 'yards', 'गज', 'ಗಜ']],
  [{ kind: 'length', unit: 'inch', factor: 1 }, ['inch', 'inches', 'इंच', 'ಇಂಚು']],
  [{ kind: 'count', unit: 'piece', factor: 12 }, ['darjan', 'dazan', 'dozen', 'dozens', 'दर्जन', 'ಡಜನ್']],
  [{ kind: 'count', unit: 'piece', factor: 1 }, ['piece', 'pieces', 'pc', 'pcs', 'pis', 'nag', 'go', 'items', 'item', 'पीस', 'नग', 'ಪೀಸ್', 'ಪೀಸುಗಳು', 'ತುಂಡು']],
  [{ kind: 'count', unit: 'set', factor: 1 }, ['set', 'sets', 'सेट', 'ಸೆಟ್']],
  [{ kind: 'count', unit: 'pair', factor: 1 }, ['pair', 'pairs', 'jodi', 'joda', 'jodiyan', 'जोड़ी', 'जोड़ा', 'जोड़े', 'ಜೋಡಿ']],
  [{ kind: 'count', unit: 'box', factor: 1 }, ['box', 'boxes', 'dibba', 'dibbe', 'dabba', 'dabbe', 'packet', 'packets', 'pack', 'डिब्बा', 'डिब्बे', 'पैकेट', 'ಡಬ್ಬ', 'ಡಬ್ಬಿ', 'ಪ್ಯಾಕೆಟ್']],
];

export const UNIT_WORDS = new Map<string, UnitWord>();
for (const [u, words] of unitWords) for (const w of words) UNIT_WORDS.set(wordKey(w), u);

/** Words that, just before a number, mark it as a price. */
export const PRICE_CUES = new Set(
  ['daam', 'dam', 'daama', 'keemat', 'kimat', 'kimmat', 'keemath', 'price', 'prices', 'rate', 'cost', 'mrp', 'mulya',
    'दाम', 'कीमत', 'मूल्य', 'रेट', 'प्राइस', 'bele', 'ಬೆಲೆ', 'ಬೆಲೆಯು', 'ದರ', 'ರೇಟ್'].map(wordKey),
);

/** Words that, just after a number (or its unit), mark it as stock on hand. */
export const STOCK_CUES = new Set(
  ['available', 'stock', 'hain', 'ba', 'baa', 'pade', 'padi', 'pada', 'bache', 'bachi', 'rakhe', 'uplabdh', 'ide', 'ive', 'idhe', 'left', 'ready',
    'उपलब्ध', 'हैं', 'पड़े', 'बचे', 'रखे', 'स्टॉक', 'ಇವೆ', 'ಇದೆ', 'ಲಭ್ಯ', 'ಸ್ಟಾಕ್', 'ಉಳಿದಿವೆ'].map(wordKey),
);

/** Linking words skipped when looking for a unit/currency after a number: "250 ka", "ek set mein". */
export const FILLERS = new Set(['ka', 'ki', 'ke', 'ko', 'mein', 'me', 'only', 'sirf', 'bas', 'का', 'की', 'के', 'में', 'each', 'har', 'ಗೆ'].map(wordKey));

/** Joiners allowed inside a number: "ek hazaar aur do sau", "one thousand and two hundred". */
export const JOINERS = new Set(['aur', 'and', 'और', 'mattu', 'ಮತ್ತು'].map(wordKey));

/** Case suffixes that can stick to Kannada number/unit words ("ಸಾವಿರಕ್ಕೆ", "ರೂಪಾಯಿಗೆ"). */
export const KANNADA_SUFFIXES = ['ಕ್ಕೆ', 'ಗೆ', 'ದ', 'ಗಳು', 'ಗಳ', 'ಅನ್ನು', 'kke', 'akke', 'ge', 'da', 'ada'];
