// The offer the visitor is checking. No page code here, so the form, the assistant and
// the tests share one set of rules. A refused change changes nothing.
import { readLetter } from './letter.js';

export const CITIES = {
  austin: { name: 'Austin, TX', state: 'TX', county: 'Travis County' },
  denver: { name: 'Denver, CO', state: 'CO', county: 'Denver County' },
  newyork: { name: 'New York, NY', state: 'NY', county: 'New York County' },
  raleigh: { name: 'Raleigh, NC', state: 'NC', county: 'Wake County' },
  seattle: { name: 'Seattle, WA', state: 'WA', county: 'King County' },
};
export const HOUSEHOLDS = { one: 'One adult', twoOneWorking: 'Two adults, one working', twoBothWorking: 'Two adults, both working' };
export const CHECKS = { pay: 'The pay', employer: 'The employer', budget: 'What you keep' };
const MONEY = { pay: 1000000, bonus: 500000, signOn: 500000, relocation: 500000 };
const TEXT = { employer: 120, jobTitle: 80 };
// A change to one of these makes an earlier answer out of date.
const USES = { pay: ['jobTitle', 'city', 'pay'], employer: ['employer'], budget: ['city', 'pay', 'household', 'children'] };
const refuse = (reason, field) => ({ ok: false, reason, field });

export class OfferState {
  #offer = { employer: '', jobTitle: '', city: 'austin', pay: null, bonus: null, signOn: null, relocation: null, household: 'one', children: 0 };
  #letter = null;
  #letterText = '';
  #checks = {};
  #listeners = [];

  get offer() { return structuredClone(this.#offer); }
  get letter() { return structuredClone(this.#letter); }
  get letterText() { return this.#letterText; }
  get checks() { return structuredClone(this.#checks); }
  onChange(listener) { this.#listeners.push(listener); }
  #changed() { for (const listener of this.#listeners) listener(); return { ok: true }; }

  update(patch) {
    const next = this.offer;
    for (const [key, value] of Object.entries(patch)) {
      if (!Object.hasOwn(next, key)) return refuse(`"${key}" is not on this page.`, key);
      if (Object.hasOwn(MONEY, key)) {
        const text = String(value ?? '').replace(/[$,\s]/g, '');
        const m = /^(\d+(?:\.\d*)?)(k?)$/i.exec(text);
        if (text && !m) return refuse('Enter a number, such as 95,000.', key);
        const amount = m ? Number(m[1]) * (m[2] ? 1000 : 1) : null;
        if (amount > MONEY[key]) return refuse(`Enter ${MONEY[key].toLocaleString('en-US')} or less.`, key);
        next[key] = amount || null;
      } else if (Object.hasOwn(TEXT, key)) {
        if (String(value).length > TEXT[key]) return refuse(`Use ${TEXT[key]} characters or fewer.`, key);
        next[key] = String(value);
      } else if (key === 'city') {
        if (!Object.hasOwn(CITIES, value)) return refuse(`Choose one of: ${Object.values(CITIES).map((c) => c.name).join('; ')}.`, key);
        next.city = value;
      } else if (key === 'household') {
        if (!Object.hasOwn(HOUSEHOLDS, value)) return refuse('Choose who is in your home.', key);
        next.household = value;
      } else {
        const n = Number(value);
        if (!Number.isInteger(n) || n < 0 || n > 3) return refuse('Choose 0 to 3 children.', key);
        next.children = n;
      }
    }
    for (const [check, fields] of Object.entries(USES)) if (fields.some((f) => next[f] !== this.#offer[f])) delete this.#checks[check];
    this.#offer = next;
    return this.#changed();
  }

  /** Reads a letter and fills in what it says. Fields the letter doesn't mention stay as they were. */
  useLetter(text) {
    const read = readLetter(text);
    if (!read.ok) return read;
    this.#letter = read;
    this.#letterText = String(text);
    const patch = Object.fromEntries(Object.entries(read.facts).map(([k, f]) => [k, typeof f.value === 'string' ? f.value.slice(0, TEXT[k] ?? 40) : f.value]));
    return this.update(patch);
  }

  /** What a check still needs before it can run, or null. */
  missingFor(check) {
    const { employer, jobTitle, pay } = this.#offer;
    if (check === 'employer') return employer.trim().length < 2 ? refuse('Enter the employer first.', 'employer') : null;
    if (!pay) return refuse('Enter the yearly pay first.', 'pay');
    return check === 'pay' && jobTitle.trim().length < 2 ? refuse('Enter the job title first.', 'jobTitle') : null;
  }
  saveCheck(check, result) { this.#checks[check] = structuredClone(result); return this.#changed(); }

  /** A plain copy of the page for the assistant. */
  getState() {
    const { city, ...rest } = this.offer;
    return {
      offer: { ...rest, city, cityName: CITIES[city].name, county: `${CITIES[city].county}, ${CITIES[city].state}`, household: rest.household, householdMeans: HOUSEHOLDS[rest.household] },
      letter: this.#letter ? { inLetter: this.#letter.topics.filter((t) => t.quote).map(({ label, quote }) => ({ label, quote })), notMentioned: this.#letter.topics.filter((t) => !t.quote).map(({ label, ask }) => ({ label, ask })) } : 'No letter has been pasted.',
      checks: Object.fromEntries(Object.keys(CHECKS).map((k) => [k, this.#checks[k] ?? 'not checked'])),
    };
  }
}
