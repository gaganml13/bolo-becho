import { wordKey } from './lexicon.ts';
import type { Category } from './schema.ts';

// Seller vocabulary across Hindi (romanised + Devanagari), Kannada (romanised + script) and English.
// Each entry maps spoken words to a canonical English value.

function index<T>(entries: Array<[T, string[]]>): Map<string, T> {
  const m = new Map<string, T>();
  for (const [v, words] of entries) for (const w of words) m.set(wordKey(w), v);
  return m;
}

export interface ProductNoun {
  category: Category;
  en: string;
}

export const PRODUCT_NOUNS = index<ProductNoun>([
  [{ category: 'saree', en: 'Saree' }, ['saree', 'sari', 'saari', 'sarees', 'saris', 'साड़ी', 'साडी', 'साड़ियाँ', 'ಸೀರೆ', 'ಸೀರೆಗಳು', 'seere']],
  [{ category: 'dupatta', en: 'Dupatta' }, ['dupatta', 'dupata', 'duppatta', 'दुपट्टा', 'दुपट्टे', 'ದುಪಟ್ಟಾ', 'ದುಪಟ್ಟ']],
  [{ category: 'dupatta', en: 'Chunni' }, ['chunni', 'chunari', 'chunri', 'odhni', 'चुन्नी', 'चुनरी', 'ओढ़नी']],
  [{ category: 'clothing', en: 'Kurta' }, ['kurta', 'kurtas', 'कुर्ता', 'कुर्ते', 'ಕುರ್ತಾ', 'ಕುರ್ತ']],
  [{ category: 'clothing', en: 'Kurti' }, ['kurti', 'kurtis', 'कुर्ती', 'ಕುರ್ತಿ']],
  [{ category: 'clothing', en: 'Shawl' }, ['shawl', 'shawls', 'shaal', 'शॉल', 'शाल', 'ಶಾಲು']],
  [{ category: 'clothing', en: 'Stole' }, ['stole', 'stoles']],
  [{ category: 'clothing', en: 'Lehenga' }, ['lehenga', 'lehnga', 'लहंगा', 'ಲೆಹೆಂಗಾ']],
  [{ category: 'clothing', en: 'Shirt' }, ['shirt', 'shirts', 'कमीज', 'ಶರ್ಟ್', 'ಅಂಗಿ']],
  [{ category: 'clothing', en: 'Dress' }, ['dress', 'frock', 'फ्रॉक']],
  [{ category: 'bag', en: 'Bag' }, ['bag', 'bags', 'बैग', 'ಬ್ಯಾಗ್', 'ಚೀಲ', 'cheela']],
  [{ category: 'bag', en: 'Jhola Bag' }, ['jhola', 'jhole', 'झोला', 'झोले', 'thaila', 'थैला']],
  [{ category: 'bag', en: 'Potli Bag' }, ['potli', 'पोटली']],
  [{ category: 'bag', en: 'Purse' }, ['purse', 'purses', 'पर्स']],
  [{ category: 'jewellery', en: 'Bangles' }, ['chudi', 'chudiyan', 'choodi', 'choodiyan', 'chudiyaan', 'bangle', 'bangles', 'चूड़ी', 'चूड़ियाँ', 'चूड़ियां', 'ಬಳೆ', 'ಬಳೆಗಳು', 'bale']],
  [{ category: 'jewellery', en: 'Earrings' }, ['jhumka', 'jhumke', 'jhumki', 'earring', 'earrings', 'झुमका', 'झुमके', 'बाली', 'ಓಲೆ', 'ಜುಮ್ಕಿ']],
  [{ category: 'jewellery', en: 'Necklace' }, ['necklace', 'mala', 'माला', 'हार', 'ಸರ', 'ಹಾರ']],
  [{ category: 'jewellery', en: 'Anklets' }, ['payal', 'paayal', 'पायल', 'anklet', 'anklets', 'ಕಾಲ್ಗೆಜ್ಜೆ', 'gejje']],
  [{ category: 'jewellery', en: 'Ring' }, ['ring', 'anguthi', 'अंगूठी', 'ಉಂಗುರ']],
  [{ category: 'pottery', en: 'Diyas' }, ['diya', 'diye', 'deeya', 'deeye', 'दीया', 'दीये', 'दिया', 'दिए', 'ಹಣತೆ', 'ಹಣತೆಗಳು']],
  [{ category: 'pottery', en: 'Kulhads' }, ['kulhad', 'kulhar', 'kulhad', 'कुल्हड़', 'कुल्हड']],
  [{ category: 'pottery', en: 'Pot' }, ['matka', 'matki', 'मटका', 'मटकी', 'pot', 'pots', 'ಮಡಕೆ', 'ಗಡಿಗೆ']],
  [{ category: 'home_decor', en: 'Lamp' }, ['lamp', 'lamps', 'deepa', 'ದೀಪ', 'ದೀಪಗಳು', 'दीपक']],
  [{ category: 'home_decor', en: 'Candles' }, ['candle', 'candles', 'मोमबत्ती', 'मोमबत्तियाँ', 'ಮೇಣದಬತ್ತಿ']],
  [{ category: 'home_decor', en: 'Wall Hanging' }, ['toran', 'तोरण', 'ತೋರಣ']],
  [{ category: 'home_decor', en: 'Painting' }, ['painting', 'paintings', 'पेंटिंग', 'ಚಿತ್ರ']],
  [{ category: 'home_decor', en: 'Cushion Cover' }, ['cushion', 'कुशन']],
  [{ category: 'handicraft', en: 'Idol' }, ['murti', 'moorti', 'idol', 'statue', 'मूर्ति', 'ಮೂರ್ತಿ', 'ವಿಗ್ರಹ']],
  [{ category: 'handicraft', en: 'Basket' }, ['basket', 'tokri', 'टोकरी', 'ಬುಟ್ಟಿ']],
  [{ category: 'handicraft', en: 'Mat' }, ['chatai', 'चटाई', 'mat', 'ಚಾಪೆ']],
  [{ category: 'toy', en: 'Toy' }, ['toy', 'toys', 'khilona', 'khilone', 'खिलौना', 'खिलौने', 'ಆಟಿಕೆ', 'ಆಟಿಕೆಗಳು', 'gombe', 'ಗೊಂಬೆ']],
  [{ category: 'toy', en: 'Doll' }, ['doll', 'dolls', 'gudiya', 'गुड़िया']],
  [{ category: 'food', en: 'Laddoos' }, ['laddoo', 'laddu', 'ladoo', 'ladu', 'laddoos', 'लड्डू', 'ಲಡ್ಡು', 'ಉಂಡೆ']],
  [{ category: 'food', en: 'Pickle' }, ['achaar', 'achar', 'pickle', 'अचार', 'ಉಪ್ಪಿನಕಾಯಿ', 'uppinakayi']],
  [{ category: 'food', en: 'Papad' }, ['papad', 'papadam', 'पापड़', 'ಹಪ್ಪಳ', 'happala']],
  [{ category: 'food', en: 'Honey' }, ['honey', 'shahad', 'शहद', 'ಜೇನು', 'ಜೇನುತುಪ್ಪ']],
  [{ category: 'food', en: 'Sweets' }, ['mithai', 'मिठाई', 'sweets', 'ಸಿಹಿ']],
  [{ category: 'food', en: 'Namkeen' }, ['namkeen', 'नमकीन', 'mixture', 'ಖಾರ']],
  [{ category: 'food', en: 'Spice Mix' }, ['masala', 'मसाला', 'ಮಸಾಲೆ']],
]);

export const MATERIALS = index<string>([
  ['silk', ['silk', 'resham', 'reshmi', 'रेशम', 'रेशमी', 'सिल्क', 'ರೇಷ್ಮೆ', 'reshme', 'ಸಿಲ್ಕ್']],
  ['cotton', ['cotton', 'suti', 'sooti', 'सूती', 'कॉटन', 'ಹತ್ತಿ', 'ಕಾಟನ್']],
  ['khadi', ['khadi', 'खादी', 'ಖಾದಿ']],
  ['wool', ['wool', 'woollen', 'woolen', 'oon', 'ऊन', 'ऊनी', 'ಉಣ್ಣೆ']],
  ['linen', ['linen']],
  ['jute', ['jute', 'जूट', 'ಸೆಣಬು']],
  ['terracotta', ['terracotta', 'mitti', 'मिट्टी', 'ಮಣ್ಣು', 'ಮಣ್ಣಿನ', 'clay']],
  ['brass', ['brass', 'peetal', 'pital', 'पीतल', 'ಹಿತ್ತಾಳೆ']],
  ['copper', ['copper', 'tamba', 'तांबा', 'ತಾಮ್ರ']],
  ['silver', ['silver', 'chandi', 'चांदी', 'ಬೆಳ್ಳಿ']],
  ['wood', ['wood', 'wooden', 'lakdi', 'lakdi', 'लकड़ी', 'ಮರ', 'ಮರದ']],
  ['bamboo', ['bamboo', 'baans', 'बांस', 'ಬಿದಿರು']],
  ['glass', ['glass', 'kaanch', 'kanch', 'काँच', 'कांच', 'ಗಾಜು', 'ಗಾಜಿನ']],
  ['leather', ['leather', 'chamda', 'चमड़ा', 'ಚರ್ಮ']],
]);

export const COLOURS = index<string>([
  ['red', ['red', 'laal', 'lal', 'लाल', 'ಕೆಂಪು', 'kempu']],
  ['blue', ['blue', 'neela', 'neeli', 'नीला', 'नीली', 'ನೀಲಿ', 'neeli']],
  ['green', ['green', 'hara', 'hari', 'hare', 'हरा', 'हरी', 'हरे', 'ಹಸಿರು', 'hasiru']],
  ['yellow', ['yellow', 'peela', 'peeli', 'peele', 'पीला', 'पीली', 'ಹಳದಿ', 'haladi']],
  ['white', ['white', 'safed', 'safed', 'सफ़ेद', 'सफेद', 'ಬಿಳಿ', 'bili']],
  ['black', ['black', 'kaala', 'kaali', 'kala', 'काला', 'काली', 'ಕಪ್ಪು', 'kappu']],
  ['pink', ['pink', 'gulabi', 'गुलाबी', 'ಗುಲಾಬಿ']],
  ['orange', ['orange', 'narangi', 'kesariya', 'kesari', 'नारंगी', 'केसरिया', 'ಕಿತ್ತಳೆ']],
  ['maroon', ['maroon', 'mehroon', 'मैरून']],
  ['golden', ['golden', 'sunehra', 'sunehri', 'सुनहरा', 'सुनहरी', 'ಚಿನ್ನದ', 'ಬಂಗಾರದ']],
  ['purple', ['purple', 'baingani', 'jamuni', 'बैंगनी', 'जामुनी', 'ನೇರಳೆ']],
  ['brown', ['brown', 'bhura', 'भूरा', 'ಕಂದು']],
]);

/** Regional styles kept in the English title ("Banarasi", "Mysore"). */
export const STYLES = index<string>([
  ['Banarasi', ['banarasi', 'banarsi', 'बनारसी', 'ಬನಾರಸಿ']],
  ['Kanjeevaram', ['kanjeevaram', 'kanjivaram', 'kanchipuram', 'कांजीवरम', 'ಕಾಂಜೀವರಂ']],
  ['Mysore', ['mysore', 'mysuru', 'मैसूर', 'ಮೈಸೂರು']],
  ['Ilkal', ['ilkal', 'ಇಳಕಲ್']],
  ['Chanderi', ['chanderi', 'चंदेरी']],
  ['Kantha', ['kantha', 'kaantha', 'kanta', 'kaanta', 'कांथा']],
  ['Madhubani', ['madhubani', 'मधुबनी']],
  ['Channapatna', ['channapatna', 'ಚನ್ನಪಟ್ಟಣ']],
  ['Bidri', ['bidri', 'ಬಿದ್ರಿ']],
]);

/** Multi-word feature phrases (matched on the word-key sequence). */
export const FEATURES: Array<[string, string[][]]> = [
  ['zari work', [['zari'], ['जरी'], ['ज़री'], ['ಜರಿ']]],
  ['mirror work', [['mirror', 'work'], ['sheesha'], ['shisha'], ['शीशा']]],
  ['embroidery', [['embroidery'], ['kadhai'], ['kadhaai'], ['कढ़ाई'], ['ಕಸೂತಿ']]],
  ['hand block print', [['block', 'print'], ['hand', 'block']]],
  ['handwoven', [['handloom'], ['hathkargha'], ['हथकरघा'], ['ನೇಯ್ದದ್ದು'], ['ಕೈಮಗ್ಗ']]],
  ['pure', [['pure'], ['asli'], ['शुद्ध'], ['असली'], ['ಶುದ್ಧ']]],
  ['made with desi ghee', [['desi', 'ghee'], ['देसी', 'घी'], ['ತುಪ್ಪ']]],
  ['no preservatives', [['no', 'preservative'], ['no', 'preservatives']]],
  ['washable', [['washable']]],
  ['gift pack', [['gift'], ['गिफ्ट']]],
];

/** Phrases that mean the item is handmade. */
export const HANDMADE_CUES: string[][] = [
  ['handmade'], ['hand', 'made'], ['handcrafted'], ['handwoven'], ['handloom'],
  ['haath', 'se'], ['hath', 'se'], ['हाथ', 'से'], ['हस्तनिर्मित'], ['hathkargha'], ['हथकरघा'],
  ['ಕೈಯಿಂದ'], ['ಕೈ', 'ಮಗ್ಗ'], ['ಕೈಮಗ್ಗ'], ['kaiyinda'],
].map((p) => p.map(wordKey));

/** Words allowed inside a product-name phrase in front of the noun ("mitti ke diye", "aam ka achaar"). */
export const NAME_LINKERS = new Set(['ka', 'ki', 'ke', 'wala', 'wali', 'wale', 'का', 'की', 'के', 'वाला', 'वाली', 'वाले'].map(wordKey));

/** Descriptive words that can open a product name ("aam ka achaar", "besan laddoo"). */
export const NAME_DESCRIPTORS = new Set(
  ['aam', 'mango', 'besan', 'nimbu', 'lemon', 'mirror', 'work', 'zari', 'hand', 'block', 'print', 'designer', 'printed',
    'आम', 'बेसन', 'नींबू', 'ಮಾವಿನ', 'ನಿಂಬೆ', 'pure', 'asli', 'असली', 'shudh', 'शुद्ध'].map(wordKey),
);

export const SIZE_WORDS = index<string>([
  ['free size', ['freesize']],
  ['small', ['small', 'chhota', 'chhoti', 'छोटा', 'छोटी', 'ಸಣ್ಣ', 'ಚಿಕ್ಕ']],
  ['medium', ['medium', 'beech', 'मीडियम', 'ಮಧ್ಯಮ']],
  ['large', ['large', 'bada', 'badi', 'बड़ा', 'बड़ी', 'ದೊಡ್ಡ']],
]);
