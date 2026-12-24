// Turns a brief in English, Hinglish or simple Hindi into search filters. Runs in the browser, no AI cost.
import { CATEGORIES, CITY_ALIASES, LANGUAGES, PRODUCTS, TIER1, TIER2, findProduct } from '../onoin-tax.js';
const EMPTY = { q: '', platform: '', category: '', sub: '', gender: '', language: '', city: '', tier: '', fmin: '', fmax: '', views: '', er: '', auth: '', women: '', age: '', growth: '', cpv: '', cpe: '', brand: '', rate: '', count: '', sort: 'score' };

const WORDS = {
  'Real estate': ['real estate', 'property', 'realty', 'flats', 'प्रॉपर्टी'], Trading: ['trading', 'trader', 'stock market', 'stocks', 'share market', 'options', 'ipo', 'crypto', 'ट्रेडिंग', 'शेयर'], Finance: ['finance', 'financial', 'money', 'mutual fund', 'investment', 'income tax', 'gst', 'credit card', 'insurance', 'फाइनेंस', 'loan', 'fintech', 'upi', 'लोन', 'बीमा'],
  Education: ['education', 'teacher', 'study', 'exam', 'career', 'skill', 'एजुकेशन', 'पढ़ाई', 'course', 'coaching', 'edtech', 'upsc', 'neet', 'कोचिंग', 'कोर्स'], FMCG: ['fmcg', 'household', 'snack', 'home care', 'consumer goods', 'packaged food'],
  Beauty: ['beauty', 'skincare', 'skin care', 'makeup', 'make up', 'hair', 'ब्यूटी', 'shampoo', 'lipstick', 'serum', 'sunscreen', 'face wash', 'facewash', 'perfume', 'cosmetic', 'स्किन', 'मेकअप'], Fashion: ['fashion', 'clothing', 'style', 'फैशन', 'saree', 'kurti', 'jewellery', 'jewelry', 'shoes', 'sneakers', 'ethnic wear', 'साड़ी', 'कुर्ती', 'ज्वेलरी', 'कपड़े'], Food: ['food', 'recipe', 'cooking', 'restaurant', 'फूड', 'खाना', 'paneer', 'dairy', 'milk', 'ghee', 'curd', 'dahi', 'butter', 'cheese', 'masala', 'spices', 'atta', 'namkeen', 'biscuit', 'chips', 'chai', 'coffee', 'snacks', 'sweets', 'mithai', 'pickle', 'achar', 'bakery', 'chocolate', 'पनीर', 'दूध', 'डेयरी', 'घी', 'दही', 'मक्खन', 'मसाला', 'आटा', 'नमकीन', 'बिस्कुट', 'चाय', 'कॉफी', 'मिठाई', 'अचार', 'रेसिपी', 'कुकिंग'],
  Fitness: ['fitness', 'gym', 'yoga', 'workout', 'फिटनेस', 'protein', 'supplement', 'whey', 'प्रोटीन', 'जिम'], Tech: ['tech', 'gadget', 'phone', 'ai tools', 'coding', 'टेक', 'mobile', 'laptop', 'earbuds', 'smartwatch', 'software', 'मोबाइल'], Travel: ['travel', 'trip', 'hotel', 'ट्रैवल', 'flight', 'resort', 'holiday'], Parenting: ['parenting', 'mother', 'mom ', 'baby', 'kids', 'diaper', 'toys', 'बच्चे'],
  Comedy: ['comedy', 'funny', 'comedian', 'कॉमेडी'], Business: ['business', 'startup', 'entrepreneur', 'marketing', 'motivation', 'बिज़नेस', 'बिजनेस'], Health: ['doctor', 'health', 'ayurved', 'wellness'], Automobile: ['automobile', 'cars', 'bikes', 'car review', 'bike', 'scooter', 'electric vehicle', 'कार', 'बाइक'], Gaming: ['gaming', 'gamer', 'bgmi'], Entertainment: ['music', 'dance', 'singer', 'actor', 'entertainment'], Lifestyle: ['lifestyle', 'home decor', 'spiritual', 'vlog'], Sports: ['sports', 'sport', 'cricket', 'football', 'kabaddi', 'स्पोर्ट्स', 'क्रिकेट'],
};
const HI = [[/फीमेल|लेडीज़?|लेडी|लड़कियां|लड़कियों|लड़की|गर्ल्स|महिला(?= *(क्रिएटर|इन्फ्लुएंसर|इंफ्लुएंसर|ब्लॉगर|यूट्यूबर))/g, ' female '], [/(^|\s)मेल(?=\s|$)/g, ' male '], [/क्रिएटर(्स)?|इन्फ्लुएंसर(्स)?|इंफ्लुएंसर(्स)?|ब्लॉगर(्स)?|यूट्यूबर(्स)?/g, ' creators '], [/इंडिया|भारत/g, ' india '],
  [/अबव|के ऊपर|से ऊपर|से ज़्यादा|से ज्यादा|से अधिक|प्लस/g, ' above '], [/के अंदर|के भीतर|अंदर/g, ' se kam '], [/ब्रांड/g, ' brand '],
  [/हिंदी|हिन्दी/g, ' hindi '], [/मराठी/g, ' marathi '], [/गुजराती/g, ' gujarati '], [/मुंबई/g, ' mumbai '], [/दिल्ली/g, ' delhi '], [/फॉलोअर(्स)?|फॉलोवर(्स)?/g, ' followers '], [/एंगेजमेंट/g, ' engagement '], [/व्यूज़?|व्यूस/g, ' views '],
  [/बजट/g, ' budget '], [/महिला|औरत/g, ' women '], [/लाख/g, ' lakh '], [/करोड़/g, ' crore '], [/मिलियन/g, ' million '], [/हज़ार|हजार/g, ' thousand '], [/से कम|के नीचे|से नीचे/g, ' se kam '], [/इंस्टाग्राम/g, ' instagram '], [/यूट्यूब/g, ' youtube '], [/क्रिएटर(्स)?/g, ' creators ']];
const UNIT = { k: 1e3, thousand: 1e3, hazaar: 1e3, hazar: 1e3, l: 1e5, lakh: 1e5, lakhs: 1e5, lac: 1e5, m: 1e6, mn: 1e6, million: 1e6, cr: 1e7, crore: 1e7 };
const KEYS = [['rate', /₹|\brs\b|rupee|budget|\bcost|price|\brate\b(?! *of)|\bcharge/], ['women', /women|woman|female|ladies|girls/], ['auth', /authentic|genuine|credib|\breal\b(?! estate)/], ['er', /engagement|\ber\b/], ['views', /view/], ['fol', /follower|subscriber|\bsubs\b/], ['count', /creator|influencer|youtuber/]];

export function parseBrief(text) {
  try { return parse(text); } catch { return { ...EMPTY, q: String(text || '').trim().slice(0, 200) }; } // a brief must never break the page
}
function parse(text) {
  const raw = String(text || '').trim();
  if (/^@[\w.]+$|^\S*(instagram|youtube)\.com\/\S+$/i.test(raw)) return { ...EMPTY, q: raw }; // one exact account
  let t = ` ${String(text || '').toLowerCase()} `;
  for (const [re, to] of HI) t = t.replace(re, to);
  t = t.replace(/\b(d2c|b2b|b2c|c2c|\d ?bhk|f&o|4k|5g|4g|3d|2d|h1b|k12)\b/g, ' '); // codes with a digit are not numbers
  t = t.replace(/(^|[^\d\s.]|[a-z] ) *\b(?:a |ek |one )?(million|lakh|crore)\b/g, (m, pre, u, at) => (/\d\s*$/.test(t.slice(0, at + pre.length)) ? m : `${pre} 1 ${u}`));
  const f = { ...EMPTY };
  t = t.replace(/\b(13|18|25|35|45|55) ?(?:-|–|to|se) ?(17|24|34|44|54|64)\b(?! *(k|l|lakh|%|million|followers))(?: *(?:years?|yrs?|age|saal))?/g, (m, a, b) => { f.age = `${a} to ${b}`; return ' '; });
  // the creator's own gender ("female creators", "ladki influencer") is not the audience's ("60% women audience")
  t = t.replace(/\b(female|women|woman|ladies|lady|girls?|ladki(?:yan)?|mahila)\s+((?:\w+\s+){0,2}?)(creators?|influencers?|youtubers?|bloggers?|vloggers?|anchors?|models?)\b/g, (m, w, mid, c) => { f.gender = 'f'; return ` ${mid} ${c} `; });
  t = t.replace(/\b(male|men|man|boys?|ladke)\s+((?:\w+\s+){0,2}?)(creators?|influencers?|youtubers?|bloggers?|vloggers?|anchors?|models?)\b/g, (m, w, mid, c) => { f.gender = 'm'; return ` ${mid} ${c} `; });
  const nums = [...t.matchAll(/(₹|\brs\.?|\binr)?\s*(\d[\d,]*(?:\.\d+)?)\s*(?:(k|thousand|hazaar|hazar|lakhs?|lac|l|million|mn|m|crore|cr)\b)?\s*(%|percent)?/g)];
  nums.forEach((m, i) => {
    const start = m.index, end = start + m[0].length;
    const before = t.slice(i ? nums[i - 1].index + nums[i - 1][0].length : 0, start), after = t.slice(end, nums[i + 1]?.index ?? t.length);
    const value = parseFloat(m[2].replace(/,/g, '')) * (UNIT[m[3]] || 1);
    if (!(value > 0)) return;
    // "1 lakh se 5 lakh followers", "100K to 500K followers"
    const nx = nums[i + 1], tail = nx ? t.slice(nx.index + nx[0].length) : '';
    if (!m[4] && nx && /^\s*(to|se|-|–|and|till)\s*$/.test(after) && /^\W*(\w+\W+){0,2}?(follower|subscriber)/.test(tail)) { f.fmin = String(value); return; }
    const pv = nums[i - 1];
    if (!m[4] && pv && f.fmin && /^\s*(to|se|-|–|and|till)\s*$/.test(before)) { f.fmax = String(value); return; }
    let best = m[1] ? 'rate' : null, dist = m[1] ? 0 : 60;
    if (!best) for (const [key, re] of KEYS) {
      if ((m[4] ? ['women', 'auth', 'er'] : ['rate', 'views', 'fol', 'count', 'er']).indexOf(key) < 0) continue;
      if (key === 'count' && m[3]) continue;
      const a = after.search(re);
      if (a >= 0 && a < dist) { best = key; dist = a; }
      let b = -1; for (const x of before.matchAll(new RegExp(re.source, 'g'))) b = x.index + x[0].length;
      if (b >= 0 && before.length - b + 6 < dist) { best = key; dist = before.length - b + 6; }
    }
    if (!m[4] && /\b(budget|bajat|rate|cost|price|kharcha)\W*(₹|rs\.?|inr)?\W*$/.test(before)) best = 'rate'; // "budget 10 hazar followers 10k+": the word right before wins
    if (m[4] && !best) best = 'er';
    const max = /\b(under|below|less than|up ?to|max(imum)?|within)\W*(₹|rs)?\W*$/.test(before) || /^\W*(\w+\W+){0,2}?(se kam|se neeche|se niche|tak\b|or less|max|andar)/.test(after);
    if (!best && max && m[3]) best = 'rate';
    // "50 finance creators": a small plain number is how many to show
    if (best === 'count' || (best !== 'rate' && !m[3] && !m[4] && value <= 200 && /\b(find|top|best|show|list|need|chahiye|mujhe)\W*(me|mujhe)?\W*$/.test(before))) { if (value <= 200 && !m[3]) f.count = String(value); return; }
    if (best === 'fol') f[max ? 'fmax' : 'fmin'] = String(!m[3] && value < 1000 ? value * 1000 : value); // "15 ke above followers" means 15K
    else if (best === 'er') { if (value <= 30) f.er = String(value); }
    else if (best === 'rate') {
      // "budget 10+" / "10K se zyada": no upper limit, so nothing to filter. "budget 10" means 10K: nobody posts for ₹10
      if (/^\s*(\+|above|plus|or more|se (zyada|jyada|jada|adhik|upar))/.test(after)) return;
      f.rate = String(!m[3] && !m[1] && value < 100 ? value * 1000 : value);
    } else if (best) f[best] = String(value);
  });
  // a product ("my paneer brand"): it ranks creators who posted about it first, and sets the category and subcategory
  const raw2 = ` ${String(text || '').toLowerCase()} `;
  f.topic = findProduct(raw2) || '';
  // not in our list: the word before "brand / company / product" ("mera chicken ka brand", "my kombucha brand")
  if (!f.topic) {
    const g = raw2.match(/(?:^|[\s,.।])([a-z]{3,20}|[\u0900-\u097f]{2,20})\s+(?:(?:ka|ki|ke|का|की|के)\s+)?(?:brand|company|product|business|ब्रांड|कंपनी|प्रोडक्ट|बिज़नेस|बिजनेस)/);
    if (g && !['mera', 'meri', 'mere', 'my', 'our', 'apna', 'apni', 'hamara', 'hamari', 'new', 'naya', 'nayi', 'small', 'chhota', 'मेरा', 'मेरी', 'मेरे', 'हमारा', 'हमारी', 'अपना', 'अपनी', 'नया', 'नई', 'the', 'one', 'ek', 'एक', 'hai', 'है'].includes(g[1])) f.topic = g[1];
  }
  const has = (w) => (/^[a-z]/.test(w) ? new RegExp(`(^|[^a-z])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(t) : t.includes(w)); // "automobile" is not "mobile"
  for (const [cat, words] of Object.entries(WORDS)) if (words.some(has)) { f.category = cat; break; }
  // the creators' own kind, said outright ("comedy creators", "finance wale influencers"), wins over the product's category
  const said = Object.entries(WORDS).find(([, words]) => words.some((w) => new RegExp(`(^|[^a-z])${w.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s+(?:wale\\s+|vale\\s+|वाले\\s+)?(creators?|influencers?|youtubers?|bloggers?|vloggers?|pages?)`).test(t)))?.[0];
  if (said) f.category = said;
  else if (PRODUCTS[f.topic]) f.category = PRODUCTS[f.topic].category;
  if (f.category) f.sub = CATEGORIES[f.category].find((s) => t.includes(s.toLowerCase())) || (PRODUCTS[f.topic]?.category === f.category ? PRODUCTS[f.topic].sub : '') || '';
  if (/instagram|\binsta\b|\breels?\b/.test(t)) f.platform = 'instagram'; else if (/youtube|\byt\b|youtuber/.test(t)) f.platform = 'youtube';
  f.language = LANGUAGES.find((l) => new RegExp(`\\b${l.toLowerCase()}\\b`).test(t)) || '';
  f.city = [...TIER1, ...TIER2].find((c) => new RegExp(`\\b${c.toLowerCase()}\\b`).test(t)) || Object.entries(CITY_ALIASES).find(([a]) => new RegExp(`\\b${a}\\b`).test(t))?.[1] || '';
  f.tier = (t.match(/tier[ -]?([123])/) || [])[1] || '';
  if (f.tier && f.fmin === f.tier) f.fmin = '';
  if (f.tier && f.count === f.tier) f.count = '';
  const understood = Object.entries(f).some(([k, v]) => v && k !== 'sort');
  if (!understood && /[a-z0-9\u0900-\u097f]/i.test(t) && String(text).trim().split(/\s+/).length <= 4) f.q = String(text).trim(); // a name or handle; a long sentence we did not understand is no name
  return f;
}
