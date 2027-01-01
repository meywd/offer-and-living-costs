// Reads an offer letter with plain rules: no AI, and nothing leaves the page.
// It only reports what it finds word for word, so a visitor can check every line.
export const MAX_LETTER = 20000;
const CITIES = [['newyork', /\bnew york\b|\bmanhattan\b/i], ['austin', /\baustin\b/i], ['raleigh', /\braleigh\b/i], ['denver', /\bdenver\b/i], ['seattle', /\bseattle\b/i]];
const MONEY = /\$\s?(\d[\d,]*(?:\.\d+)?)\s?(k\b)?/gi;
// What an amount is for: the nearest of these words in the same sentence decides.
const KINDS = [
  ['relocation', /relocat\w*|moving (?:costs?|expenses?|allowance)/gi],
  ['signOn', /sign(?:ing)?[- ]?on(?: bonus)?|signing bonus/gi],
  ['bonus', /\bbonus\b/gi],
  ['pay', /salary|base pay|base compensation|annualized|per year|annually|a year|per hour|hourly|an hour/gi],
];
const LIMITS = { pay: 1000000, bonus: 500000, signOn: 500000, relocation: 500000 };

export const TOPICS = [
  { key: 'start', label: 'Start date', match: /\bstart(?:ing)? date\b|\bcommenc\w+|\bfirst day\b|\bbegin(?:ning)? (?:on|work)/i, ask: 'When would I start, and is the date fixed?' },
  { key: 'bonusTerms', label: 'Whether the bonus is guaranteed', match: /\b(?:discretion\w*|not guaranteed|guaranteed|target bonus|eligible (?:for|to)[^.]*bonus)/i, ask: 'Is any bonus guaranteed? What was paid in the last two years?' },
  { key: 'repay', label: 'Paying money back if you leave', match: /\b(?:repay\w*|pay back|claw ?back|reimburse the company|return (?:the|any)[^.]*(?:bonus|relocation))/i, ask: 'If I leave early, must I pay back the sign-on bonus or moving money? For how long, and is it before or after tax?' },
  { key: 'health', label: 'Health insurance', match: /\b(?:health|medical|dental)\b[^.]*(?:insurance|benefit|plan|coverage)|\bbenefits? (?:package|program|plan)/i, ask: 'What does health insurance cost me each month, and when does it start?' },
  { key: 'retirement', label: 'Retirement savings', match: /401\s?\(?k\)?|\bretirement\b/i, ask: 'Is there a 401(k), and how much does the employer add?' },
  { key: 'timeOff', label: 'Paid time off', match: /\b(?:paid time off|PTO|vacation|paid leave|sick leave|holidays)\b/i, ask: 'How many paid days off do I get, including sick days?' },
  { key: 'ending', label: 'How the job can end', match: /\bat[- ]will\b|\bterminat\w+|\bseverance\b|\bnotice period\b/i, ask: 'How much notice would I get, and is there severance pay?' },
  { key: 'conditions', label: 'Conditions before it is final', match: /\b(?:contingent|conditional|subject to|background check|reference check|drug (?:test|screen))/i, ask: 'What must happen before this offer is final? I should not resign before then.' },
  { key: 'compete', label: 'Limits on your next job', match: /\bnon-?compet\w*|\bnon-?solicit\w*|\brestrictive covenant/i, ask: 'Is there a non-compete or similar agreement? Can I read it before I accept?' },
  { key: 'disputes', label: 'How disputes are settled', match: /\barbitrat\w+|\bclass action\b|\bjury\b/i, ask: 'Would I have to use private arbitration instead of a court?' },
  { key: 'visa', label: 'Visa sponsorship', match: /\bvisa\b|\bH-?1B\b|\bsponsor\w*|\bwork authori[sz]ation/i, ask: 'If I need a visa, will the company sponsor it and pay every fee it must?' },
];

const tidy = (s) => s.replace(/\s+/g, ' ').trim();
/** Sentences and lines. A dot inside a number or after a short form doesn't end one. */
export function sentencesOf(text) {
  return text.replace(/\r/g, '').split(/\n{2,}|\n(?=\s*[-•*\d])|(?<=[.!?;])(?<!\b(?:Inc|Ltd|Co|Corp|Mr|Ms|Mrs|Dr|No|St)\.)\s+(?=[A-Z"“(•-])/).map(tidy).filter(Boolean);
}

function readAmounts(sentences) {
  const found = {};
  for (const sentence of sentences) {
    for (const m of sentence.matchAll(MONEY)) {
      const amount = Number(m[1].replace(/,/g, '')) * (m[2] ? 1000 : 1);
      const end = m.index + m[0].length;
      let best = null;
      for (const [kind, words] of KINDS) {
        for (const w of sentence.matchAll(words)) {
          const distance = w.index >= end ? w.index - end : m.index - (w.index + w[0].length);
          if (distance >= 0 && distance < 90 && (!best || distance < best.distance)) best = { kind, distance, word: w[0] };
        }
      }
      if (!best || found[best.kind]) continue;
      const hourly = best.kind === 'pay' && /^\s*(?:\/|per|an)\s*h(?:ou)?r/i.test(sentence.slice(end));
      const value = hourly ? Math.round(amount * 2080) : amount;
      if (value > 0 && value <= LIMITS[best.kind] && (best.kind !== 'pay' || value >= 10000)) found[best.kind] = { value, quote: sentence, hourly };
    }
  }
  return found;
}

const NAME = "[A-Z][\\w&'’-]*(?: (?:[A-Z][\\w&'’-]*|of|and|&))*(?:,? (?:Inc|LLC|Ltd|Corp|Co)\\b\\.?)?";
const EMPLOYER = [new RegExp(`\\b(?:[Oo]n behalf of|employment (?:at|with|by)|offer of employment from|position (?:at|with)|role (?:at|with)|[Tt]o join|[Jj]oining|work (?:at|for)) (${NAME})`), new RegExp(`\\b(${NAME}) (?:is|are) (?:pleased|delighted|excited|happy) to (?:offer|extend)`),
  new RegExp(`\\b(?:as|of) [A-Za-z/&' -]{3,70}? at (${NAME})(?=[.,]| in | based|$)`)];
const TITLE = [/\b(?:position|role|title|job) of ([A-Z][\w/&' -]{2,60}?)(?=,|\.|;| at | with | in | you | and | based| reporting|$)/, /\bas (?:an?|our|the) ([A-Z][\w/&' -]{2,60}?)(?=,|\.|;| at | with | in | you | and | based| reporting|$)/, /\b(?:job title|title|position)\s*:\s*([A-Z][\w/&' -]{2,60})/i];
const firstMatch = (sentences, patterns, skip) => {
  for (const pattern of patterns) for (const s of sentences) { const m = pattern.exec(s); if (m && !skip?.test(m[1])) return { value: tidy(m[1]).replace(/,$/, ''), quote: s }; }
  return null;
};

/** What a letter says: {ok, facts, topics}. Each fact and topic carries the letter's own words. */
export function readLetter(raw) {
  const text = String(raw ?? '');
  if (tidy(text).length < 40) return { ok: false, reason: 'Paste the text of the offer letter first.' };
  if (text.length > MAX_LETTER) return { ok: false, reason: `That is too long. Paste up to ${MAX_LETTER.toLocaleString('en-US')} characters.` };
  const sentences = sentencesOf(text);
  const facts = readAmounts(sentences);
  const employer = firstMatch(sentences, EMPLOYER, /^(?:The|Our|We|You|This)\b/);
  const jobTitle = firstMatch(sentences, TITLE);
  if (employer) facts.employer = employer;
  if (jobTitle) facts.jobTitle = jobTitle;
  // A letter can name several cities, such as the head office. Prefer one near "office" or "based".
  const named = sentences.flatMap((s) => CITIES.filter(([, p]) => p.test(s)).map(([value]) => ({ value, quote: s })));
  const city = named.find((c) => /\b(?:based|located|location|office|work from|report to)\b/i.test(c.quote)) ?? named[0];
  if (city) facts.city = { ...city, others: [...new Set(named.map((c) => c.value))].filter((v) => v !== city.value) };
  const topics = TOPICS.map(({ key, label, match, ask }) => ({ key, label, ask, quote: sentences.find((s) => match.test(s))?.slice(0, 320) ?? null }));
  return { ok: true, facts, topics };
}
