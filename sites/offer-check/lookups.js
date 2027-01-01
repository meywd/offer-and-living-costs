// The look-up Offer Check shares with other sites. It uses only the text it is given.
import { MAX_LETTER, readLetter } from './letter.js';

export const LOOKUPS = [{
  name: 'check_letter_text', effect: 'read',
  description: 'Read the text of a US job offer letter with fixed rules. Returns the employer, job title, pay, bonuses and moving money it finds, what it mentions in its own words, and what it leaves out, with a question to ask for each. Changes nothing and keeps nothing. Call it when letter text is given in the request or chat.',
  inputSchema: { type: 'object', additionalProperties: false, required: ['text'], properties: { text: { type: 'string', minLength: 1, maxLength: MAX_LETTER, description: 'The letter, exactly as given.' } } },
  execute: ({ text }) => {
    const r = readLetter(text);
    if (!r.ok) return r;
    return {
      ok: true, facts: Object.fromEntries(Object.entries(r.facts).map(([k, f]) => [k, f.value])),
      mentioned: r.topics.filter((t) => t.quote).map(({ label, quote }) => ({ label, quote })),
      notMentioned: r.topics.filter((t) => !t.quote).map(({ label, ask }) => ({ label, ask })),
      limits: ['Found by matching common words, so it can miss things. Not legal advice.'], page: new URL('./', import.meta.url).href,
    };
  },
}];
