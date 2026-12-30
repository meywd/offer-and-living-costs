// What the visitor has entered, and everything worked out from it. No page code here, so
// the form, the assistant and the tests all share one set of rules.
// Operations return {ok: true} or {ok: false, reason, field}. A refused change changes nothing.
import { bracketBreakdown, compareYears, deductionEffect, DEDUCTIONS, MAX_PAY, YEARS, PAY_PERIODS } from './calculator/paycheck.js';
import { FEDERAL, PLACES } from './calculator/tax-data.js';
import { compareCities, COSTS, HOUSEHOLDS, monthlyBudget, payNeeded, personalCosts } from './calculator/budget.js';
import { compareOffers } from './calculator/offers.js';

export const FILING = { auto: 'Work it out for me', single: 'Single', joint: 'Married filing jointly', separate: 'Married filing separately', head: 'Head of household' };
export const OFFER_MONEY = ['bonus', 'signOn', 'relocation', 'movingCosts'];
export const MAX_OTHER_OFFERS = 3;
const SETTINGS = ['year', 'place', 'base', 'household', 'children', 'bedrooms', 'filing', 'age', 'familyHsa', 'temporaryVisa', 'nonresident', 'frequency'];
const OFFER_KEYS = ['place', 'base', 'relocationTaxPaid', ...OFFER_MONEY];

/** "95,000", "$95k" or 95000 to a number. Empty is null; anything else unclear is NaN. */
export function readMoney(value) {
  if (value === null || value === undefined) return null;
  const text = String(value).replace(/[$,\s]/g, '');
  if (!text) return null;
  const match = /^(\d+(?:\.\d*)?|\.\d+)(k?)$/i.exec(text);
  return match ? Number(match[1]) * (match[2] ? 1000 : 1) : NaN;
}

const WORDS = [[/^base plus bonus/, 'Pay plus bonus'], [/^base/, 'Yearly pay'], [/^children/, 'Children'], [/^bedrooms/, 'Bedrooms'], [/^age/, 'Age'], [/^place/, 'City']];
const plain = (message) => {
  let text = message;
  for (const [from, to] of WORDS) text = text.replace(from, to);
  for (const [key, { label }] of Object.entries(DEDUCTIONS)) text = text.replace(new RegExp(`^${key} `), `${label} `);
  return text[0].toUpperCase() + text.slice(1);
};
const refuse = (reason, field) => ({ ok: false, reason, field });

export class PageState {
  #input = {
    year: 2027, place: 'austin', base: 95000, household: 'one', children: 0, bedrooms: null, filing: 'auto', age: null,
    familyHsa: false, temporaryVisa: false, nonresident: false, frequency: 'biweekly',
    costs: {}, deductions: {}, main: {}, others: [],
  };
  #version = 0;
  #nextId = 1;
  #saved = null;
  #listeners = [];

  get input() { return structuredClone(this.#input); }
  get version() { return this.#version; }
  onChange(listener) { this.#listeners.push(listener); }

  #commit(next, field) {
    try {
      this.#saved = PageState.#workOut(next);
    } catch (error) {
      if (error instanceof RangeError) return refuse(plain(error.message), field);
      throw error;
    }
    this.#input = next;
    this.#version += 1;
    for (const listener of this.#listeners) listener();
    return { ok: true, version: this.#version };
  }

  /** Change any of the main settings, such as {place: 'seattle', base: 120000}. */
  update(patch) {
    const next = this.input;
    for (const [key, value] of Object.entries(patch)) {
      if (!SETTINGS.includes(key)) return refuse(`"${key}" is not a setting on this page.`, key);
      if (key === 'base') {
        next.base = readMoney(value);
        if (!(next.base > 0)) return refuse('Enter your yearly pay as a number, such as 95,000.', key);
      } else if (key === 'filing') {
        if (!Object.hasOwn(FILING, value)) return refuse('Choose one of the filing options.', key);
        next.filing = value;
      } else if (key === 'bedrooms' || key === 'age') next[key] = value === '' || value === null ? null : Number(value);
      else if (key === 'children' || key === 'year') next[key] = Number(value);
      else next[key] = value;
    }
    return this.#commit(next, Object.keys(patch)[0]);
  }

  #setMoney(group, key, value, allowed, label) {
    if (!Object.hasOwn(allowed, key)) return refuse(`"${key}" is not on this page.`, key);
    const amount = readMoney(value);
    if (Number.isNaN(amount)) return refuse(`${label}: enter a number, such as 300.`, key);
    const next = this.input;
    if (amount === null) delete next[group][key];
    else next[group][key] = amount;
    return this.#commit(next, key);
  }
  /** A monthly cost. Empty goes back to the typical cost. */
  setCost(key, value) { return this.#setMoney('costs', key, value, COSTS, COSTS[key]); }
  /** A deduction, per paycheck. Empty removes it. */
  setDeduction(key, value) { return this.#setMoney('deductions', key, value, DEDUCTIONS, DEDUCTIONS[key]?.label); }

  /** Add an offer to compare with the main one. */
  addOffer(offer = {}) {
    if (this.#input.others.length >= MAX_OTHER_OFFERS) return refuse(`You can compare up to ${MAX_OTHER_OFFERS + 1} offers. Remove one first.`, 'offers');
    const next = this.input;
    const id = `offer-${this.#nextId}`;
    const used = [next.place, ...next.others.map((o) => o.place)];
    next.others.push({ id, place: Object.keys(PLACES).find((p) => !used.includes(p)) ?? 'austin', base: null });
    const problem = PageState.#editOffer(next, id, offer);
    if (problem) return problem;
    const result = this.#commit(next, 'offers');
    if (!result.ok) return result;
    this.#nextId += 1;
    return { ...result, id };
  }
  /** Change an offer. The id "main" is the offer at the top of the page. */
  updateOffer(id, patch) {
    const next = this.input;
    return PageState.#editOffer(next, id, patch) ?? this.#commit(next, Object.keys(patch)[0]);
  }
  removeOffer(id) {
    const next = this.input;
    if (!next.others.some((o) => o.id === id)) return refuse('That offer is not on the page.', 'offers');
    next.others = next.others.filter((o) => o.id !== id);
    return this.#commit(next, 'offers');
  }
  static #editOffer(next, id, patch) {
    const offer = id === 'main' ? next.main : next.others.find((o) => o.id === id);
    if (!offer) return refuse('That offer is not on the page.', 'offers');
    for (const [key, value] of Object.entries(patch)) {
      if (!OFFER_KEYS.includes(key)) return refuse(`"${key}" is not part of an offer.`, key);
      const target = id === 'main' && (key === 'place' || key === 'base') ? next : offer;
      if (key === 'place') {
        if (!Object.hasOwn(PLACES, value)) return refuse(`Choose one of: ${Object.values(PLACES).map((p) => p.name).join('; ')}.`, key);
        target.place = value;
      } else if (key === 'relocationTaxPaid') offer[key] = Boolean(value);
      else {
        const amount = readMoney(value);
        if (Number.isNaN(amount) || (key === 'base' && id === 'main' && !amount)) return refuse('Enter a number, such as 95,000.', key);
        target[key] = key === 'base' && amount === 0 ? null : amount;
      }
    }
    return null;
  }

  static filingFor({ filing, household, children }) {
    if (filing !== 'auto') return filing;
    return household === 'one' ? (children > 0 ? 'head' : 'single') : 'joint';
  }
  static #shared(input) {
    const { year, household, children, age, familyHsa, temporaryVisa, nonresident, frequency } = input;
    return { year, household, children, age, familyHsa, temporaryVisa, nonresident, frequency, filing: PageState.filingFor(input) };
  }

  static #workOut(input) {
    const shared = PageState.#shared(input);
    const own = { place: input.place, base: input.base, costs: input.costs, deductions: input.deductions, deductionsPer: 'paycheck', ...(input.bedrooms !== null && { bedrooms: input.bedrooms }) };
    const raw = { ...shared, ...own };
    const budget = monthlyBudget(raw);
    if (budget.status !== 'estimated') return { status: budget.status, reason: budget.reason };

    const { cities } = compareCities(raw);
    const here = cities.find((c) => c.place === input.place);
    for (const city of cities) {
      city.gap = explainGap(city, here);
      const payFor = (need) => (need > 0 ? payNeeded({ ...raw, place: city.place }, need).base ?? null : null);
      // Matching a city where the visitor is short would be no help: show the pay that covers the costs.
      city.payToCover = city.left < 0 ? payFor(city.total) : null;
      city.payToMatch = city === here || here.left < 0 ? null : payFor(city.total + here.left);
    }

    const complete = input.others.filter((o) => o.base);
    const toOffer = ({ id, ...offer }) => ({ ...offer, costs: personalCosts(input.costs), deductions: input.deductions, deductionsPer: 'paycheck', ...(input.bedrooms !== null && { bedrooms: input.bedrooms }) });
    const offers = complete.length ? compareOffers(shared, [{ ...own, ...input.main }, ...complete.map(toOffer)]) : null;
    offers?.offers.forEach((o, i) => { o.id = i ? complete[i - 1].id : 'main'; });

    const taxable = budget.pay.federalBrackets.taxable;
    const table = FEDERAL[input.year].brackets[shared.filing];
    const reached = bracketBreakdown(taxable, table);
    return {
      status: 'estimated', filing: shared.filing, budget, cities, offers,
      years: compareYears(raw), deductionEffect: budget.pay.deductions.length ? deductionEffect(raw) : null,
      brackets: table.map(([from, rate], i) => ({ from, to: table[i + 1]?.[0] ?? null, rate, amount: reached[i]?.amount ?? 0, tax: reached[i]?.tax ?? 0 })),
    };
  }

  results() { return (this.#saved ??= PageState.#workOut(this.#input)); }

  /** A short plain copy of the page for the assistant. */
  getState() {
    const { main, others, costs, ...settings } = this.input;
    const r = this.results();
    const base = { version: this.#version, settings: { ...settings, city: PLACES[settings.place].name } };
    if (r.status !== 'estimated') return { ...base, status: r.status, reason: r.reason };
    const { budget } = r;
    return {
      ...base, status: 'estimated', filingUsed: r.filing,
      answer: { monthlyTakeHome: budget.takeHome, monthlyCosts: budget.total, leftEachMonth: budget.left, notIncluded: budget.missing },
      costs: budget.lines.map(({ key, label, amount, basis }) => ({ key, label, amount, basis })),
      eatingOutGuide: budget.eatingOutGuide.note && `$${budget.eatingOutGuide.monthly} a month. ${budget.eatingOutGuide.note}`,
      paycheck: { frequency: settings.frequency, ...budget.pay.paycheck, lines: budget.pay.paycheck.lines.map(({ label, amount }) => ({ label, amount })) },
      change2026to2027: r.years.takeHomeChange,
      cities: r.cities.map(({ place, city, takeHome, total, left, payToMatch, payToCover }) => ({ place, city, takeHome, costs: total, left, payToMatch, payToCover })),
      offers: r.offers ? { bestFirstYear: r.offers.offers[r.offers.bestFirstYear].id, bestLaterYears: r.offers.offers[r.offers.bestLaterYears].id, catchUpMonths: r.offers.catchUpMonths,
        list: r.offers.offers.map((o) => ({ id: o.id, city: o.city, base: o.budget.pay.annual.gross, leftEachMonth: o.monthlyLeft, relocationOffered: o.relocation.offered, relocationKept: o.relocation.kept, movingCosts: o.movingCosts, leftFirstYear: o.firstYear, leftLaterYears: o.everyYear })) }
        : { note: 'Only one offer has been entered.', drafts: others, main },
      notes: [...budget.notes, ...budget.pay.notes],
    };
  }
}

/** Why one city leaves more or less than another: the biggest single difference. */
export function explainGap(city, here) {
  if (city === here) return null;
  const difference = Math.round(city.left) - Math.round(here.left);
  const parts = [['take-home pay', city.takeHome - here.takeHome, true]];
  for (const [key, label] of Object.entries(COSTS)) {
    parts.push([{ rent: 'rent', household: 'clothes and household items', medical: 'medical costs' }[key] ?? label.toLowerCase(), (city.amounts[key] ?? 0) - (here.amounts[key] ?? 0), false]);
  }
  const effect = ([, change, isPay]) => (isPay ? change : -change) * Math.sign(difference);
  const [label, change] = parts.reduce((a, b) => (effect(b) > effect(a) ? b : a));
  return { difference, reason: difference === 0 ? null : { label, change: Math.round(change) } };
}

export { COSTS, DEDUCTIONS, HOUSEHOLDS, MAX_PAY, PAY_PERIODS, PLACES, YEARS };
