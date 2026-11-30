// Live check of /api/extract's Claude path on a few mixed-language sentences, side by side with
// the rule-based extractor. Makes one Claude request per sentence (more if a retry is needed).
//   add ANTHROPIC_API_KEY to server/.env, then: npm run try-extract
import Anthropic from '@anthropic-ai/sdk';
import { extractListing } from '../src/extract/index.ts';

if (!process.env.ANTHROPIC_API_KEY?.trim()) {
  console.error('ANTHROPIC_API_KEY is not set (add it to server/.env). Nothing sent.');
  process.exit(1);
}

const llm = new Anthropic();
const sentences: Array<[string, string]> = [
  ['Yeh laal banarasi silk dupatta hai, asli zari ka kaam, keemat barah sau rupaye, teen piece hain', 'hi-IN'],
  ['ಇದು ಕೆಂಪು ರೇಷ್ಮೆ ಸೀರೆ, ಕೈಯಿಂದ ನೇಯ್ದದ್ದು, ಇದರ ಬೆಲೆ ಒಂದು ಸಾವಿರದ ಐನೂರು ರೂಪಾಯಿ, ಎರಡು ಇವೆ', 'kn-IN'],
  ['Desi ghee ke besan laddoo, paav kilo ka dibba dedh sau rupaye, bees dibbe ready hain', 'hi-IN'],
  ['Saree ka daam 12 rupaye hai, 6 meter lambi, peeli', 'hi-IN'],
];

let failed = false;
for (const [transcript, language] of sentences) {
  const t0 = performance.now();
  const ai = await extractListing({ transcript, language }, { llm, log: (m) => console.warn(m) });
  const ms = Math.round(performance.now() - t0);
  const rules = await extractListing({ transcript, language });
  if (ai.source !== 'llm') failed = true;
  const pick = (l: typeof ai.listing) => ({ name: l.product_name, cat: l.category, price: l.price_inr, qty: l.quantity, unit: l.unit, title_local: l.title_local });
  console.log(`\n${transcript}  [${language}]`);
  console.log(`  ${ai.source === 'llm' ? `claude (${ai.model}, ${ms} ms)` : 'FELL BACK TO RULES'}:`, pick(ai.listing));
  console.log('  rules:', pick(rules.listing));
  console.log('  warnings:', ai.warnings.map((w) => w.code).join(', ') || 'none');
}
process.exit(failed ? 1 : 0);
