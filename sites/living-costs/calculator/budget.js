// Monthly budget. Typical costs fill the gaps and are labelled as estimates. A cost with
// no source stays "not entered"; none are invented.
import { calculatePaycheck, MAX_PAY } from './paycheck.js';
import { PLACES } from './tax-data.js';
import { RENTS, RENT_NOTE, RENT_SOURCE } from './rents.js';
import { EATING_OUT_GUIDE, EATING_OUT_SOURCE, LIVING_COSTS, LIVING_COST_NOTE, LIVING_COST_SOURCE } from './living-costs.js';

export const COSTS = {
  rent: 'Rent and basic utilities',
  groceries: 'Groceries',
  eatingOut: 'Eating out',
  childcare: 'Childcare',
  medical: 'Health insurance and medical',
  transport: 'Transport',
  phone: 'Phone and internet',
  leisure: 'Leisure and learning',
  household: 'Clothes and household items',
  extra: 'Anything else (savings, debt, travel)',
};
/** Who is in the home. It decides the typical costs and whether childcare is needed. */
export const HOUSEHOLDS = {
  one: 'One adult',
  twoOneWorking: 'Two adults, one working',
  twoBothWorking: 'Two adults, both working',
};
const MAX_COST = 100_000;
const cents = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

/** The official rent estimate for a city. Bedrooms: 0 (studio) to 4. */
export function rentEstimate(place, bedrooms = 1) {
  if (!Object.hasOwn(RENTS, place)) throw new RangeError(`place must be one of: ${Object.keys(RENTS).join(', ')}.`);
  const rooms = Number(bedrooms);
  if (!Number.isInteger(rooms) || rooms < 0 || rooms > 4) throw new RangeError('bedrooms must be a whole number from 0 to 4.');
  return { place, city: PLACES[place].name, area: RENTS[place].area, bedrooms: rooms, monthly: RENTS[place].monthly[rooms], note: RENT_NOTE, source: RENT_SOURCE };
}

function readCosts(raw = {}) {
  const costs = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!Object.hasOwn(COSTS, key)) throw new RangeError(`cost must be one of: ${Object.keys(COSTS).join(', ')}.`);
    if (value === '' || value === null || value === undefined) continue;
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0 || n > MAX_COST) throw new RangeError(`${COSTS[key]} must be between 0 and ${MAX_COST.toLocaleString('en-US')}.`);
    costs[key] = n;
  }
  return costs;
}

function readHousehold(raw) {
  // Married filing jointly means two adults; assume this offer is the only pay unless told otherwise.
  const household = raw.household ?? (raw.filing === 'joint' ? 'twoOneWorking' : 'one');
  if (!Object.hasOwn(HOUSEHOLDS, household)) throw new RangeError(`household must be one of: ${Object.keys(HOUSEHOLDS).join(', ')}.`);
  return household;
}

/** One bedroom for the adults, two with 1 or 2 children, three with 3 or 4, then four. */
const usualBedrooms = (children) => Math.min(4, 1 + Math.ceil(children / 2));

/** Typical monthly costs, without rent. `monthly` is null for more than 3 children: MIT has no figure. */
export function livingCostEstimate(place, household = 'one', children = 0) {
  if (!Object.hasOwn(LIVING_COSTS, place)) throw new RangeError(`place must be one of: ${Object.keys(LIVING_COSTS).join(', ')}.`);
  readHousehold({ household });
  if (!Number.isInteger(children) || children < 0) throw new RangeError('children must be a whole number, zero or more.');
  const data = LIVING_COSTS[place];
  let monthly = null;
  if (children <= 3) {
    monthly = { childcare: household === 'twoOneWorking' ? 0 : cents(data.childcare[children] / 12) };
    for (const [key, byChildren] of Object.entries(household === 'one' ? data.one : data.two)) monthly[key] = cents(byChildren[children] / 12);
  }
  return { place, county: data.county, household, children, monthly, note: LIVING_COST_NOTE, source: { ...LIVING_COST_SOURCE, url: data.url } };
}

/** Average spending on eating out near a city: a guide to show beside the empty box, not a cost we add. */
export function eatingOutGuide(place) {
  if (!Object.hasOwn(EATING_OUT_GUIDE, place)) throw new RangeError(`place must be one of: ${Object.keys(EATING_OUT_GUIDE).join(', ')}.`);
  const { area, yearly, people, url } = EATING_OUT_GUIDE[place];
  return { place, area, monthly: Math.round(yearly / 12), people, note: `Average for a household of about ${people} people in ${area}, at all income levels.`, source: { name: EATING_OUT_SOURCE, url } };
}

/**
 * What is left each month. Costs the visitor enters win; the rest are typical costs for
 * the city and household, labelled as estimates.
 */
export function monthlyBudget(raw) {
  const household = readHousehold(raw);
  const pay = calculatePaycheck(raw);
  if (pay.status !== 'estimated') return pay;
  const children = pay.childrenEntered;
  const entered = readCosts(raw.costs);
  const rentGuide = rentEstimate(raw.place, raw.bedrooms ?? usualBedrooms(children));
  const typical = livingCostEstimate(raw.place, household, children);
  const lines = Object.entries(COSTS).map(([key, label]) => {
    if (key in entered) return { key, label, amount: cents(entered[key]), basis: 'entered' };
    if (key === 'rent') return { key, label, amount: rentGuide.monthly, basis: 'official estimate' };
    const amount = typical.monthly?.[key] ?? null;
    return { key, label, amount, basis: amount === null ? 'not entered' : 'typical cost' };
  });
  const total = cents(lines.reduce((a, l) => a + (l.amount ?? 0), 0));
  const rent = lines[0].amount;
  const notes = [];
  if (lines.some((l) => l.basis === 'typical cost')) notes.push(LIVING_COST_NOTE);
  if (!typical.monthly) notes.push('There are no typical costs for more than 3 children. Costs you have not entered are not included.');
  if (Number(raw.deductions?.health) > 0 && !('medical' in entered)) {
    notes.push('The typical medical cost already includes health insurance, and you also entered it as a paycheck deduction. Enter only your other medical costs here, or it is counted twice.');
  }
  if (household === 'twoBothWorking') notes.push('These costs are for the whole home, but only this offer is counted as income. Your partner\'s pay is not included.');
  return {
    status: 'estimated', pay, household, lines, total,
    takeHome: pay.monthlyTakeHome,
    left: cents(pay.monthlyTakeHome - total),
    // Always show these beside the amount left. "Anything else" is optional, so it is never reported as missing.
    missing: lines.filter((l) => l.amount === null && l.key !== 'extra').map((l) => l.label),
    rentShareOfTakeHome: pay.monthlyTakeHome > 0 ? rent / pay.monthlyTakeHome : null,
    rentEstimate: rentGuide,
    livingCostEstimate: typical,
    eatingOutGuide: eatingOutGuide(raw.place),
    notes,
  };
}

/** Costs that follow the person, not the city. They are carried to every city compared. */
export const PERSONAL_COSTS = ['eatingOut', 'extra'];
export const personalCosts = (costs = {}) => Object.fromEntries(Object.entries(costs).filter(([key]) => PERSONAL_COSTS.includes(key)));

/**
 * The same pay and household in every city, most left over first. The visitor's own
 * numbers are used for `raw.place`. Other cities use typical costs, plus the visitor's
 * eating out and "anything else".
 */
export function compareCities(raw) {
  const cities = [];
  for (const place of Object.keys(PLACES)) {
    const b = monthlyBudget({ ...raw, place, costs: place === raw.place ? raw.costs : personalCosts(raw.costs) });
    if (b.status !== 'estimated') return b;
    const amounts = Object.fromEntries(b.lines.map((l) => [l.key, l.amount]));
    cities.push({ place, city: PLACES[place].name, takeHome: b.takeHome, rent: amounts.rent, otherCosts: cents(b.total - amounts.rent), total: b.total, left: b.left, amounts, missing: b.missing });
  }
  return { status: 'estimated', cities: cities.sort((a, b) => b.left - a.left) };
}

/** The lowest base pay, to the next $100, that covers `monthlyNeed` after tax. */
export function payNeeded(raw, monthlyNeed) {
  const need = Number(monthlyNeed);
  if (!Number.isFinite(need) || need <= 0 || need > MAX_COST) throw new RangeError('monthly need must be more than zero and at most 100,000.');
  const takeHome = (base) => {
    try {
      return calculatePaycheck({ ...raw, base, bonus: 0 });
    } catch (error) {
      // Deductions can be more than a very low pay can cover: treat it as too low.
      if (error instanceof RangeError && /more than the pay left/.test(error.message)) return { status: 'estimated', monthlyTakeHome: -1 };
      throw error;
    }
  };
  let low = 0;
  let high = MAX_PAY / 100;
  const top = takeHome(MAX_PAY);
  if (top.status !== 'estimated') return top;
  if (top.monthlyTakeHome < need) return { status: 'out_of_range', reason: 'That needs more than $1,000,000 a year, which this calculator does not cover.' };
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (takeHome(middle * 100).monthlyTakeHome >= need) high = middle;
    else low = middle;
  }
  return { status: 'estimated', monthlyNeed: need, base: high * 100, monthlyTakeHome: takeHome(high * 100).monthlyTakeHome };
}
