// Compares 2 to 4 job offers, each with its own city, pay and one-off relocation money.
import { calculatePaycheck } from './paycheck.js';
import { PLACES } from './tax-data.js';
import { monthlyBudget } from './budget.js';

export const RELOCATION_SOURCE = {
  name: 'IRS Publication 15-B (2026)', url: 'https://www.irs.gov/publications/p15b', status: 'official', checkedOn: '2026-12-30',
  note: 'Relocation money from an employer is taxed as pay. The main exception is for military moves.',
};
const NY_SOURCE = 'https://www.tax.ny.gov/pdf/memos/income/m18-6i.pdf';
const MAX_ONE_OFF = 500_000;
// These describe the offer. Everything else (household, filing, children, year) is shared.
const OFFER_FIELDS = ['label', 'place', 'base', 'bonus', 'signOn', 'relocation', 'relocationTaxPaid', 'movingCosts', 'costs', 'bedrooms', 'deductions', 'deductionsPer'];
const cents = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const blank = (v) => v === undefined || v === null || v === '';

function oneOff(value, name) {
  const n = blank(value) ? 0 : Number(value);
  if (!Number.isFinite(n) || n < 0 || n > MAX_ONE_OFF) throw new RangeError(`${name} must be between 0 and ${MAX_ONE_OFF.toLocaleString('en-US')}.`);
  return n;
}

function assess(shared, offer, index) {
  for (const key of Object.keys(offer)) if (!OFFER_FIELDS.includes(key)) throw new RangeError(`"${key}" is not part of an offer.`);
  const raw = { ...shared, ...offer };
  const bonus = oneOff(offer.bonus, 'bonus');
  const signOn = oneOff(offer.signOn, 'sign-on bonus');
  const relocation = oneOff(offer.relocation, 'relocation money');
  const moving = oneOff(offer.movingCosts, 'moving costs');
  const budget = monthlyBudget({ ...raw, bonus });
  if (budget.status !== 'estimated') return budget;

  // What each extra amount adds to the year's take-home pay, on top of the one before.
  const yearly = (extra) => calculatePaycheck({ ...raw, bonus: extra }).annual.takeHome;
  const withBonus = yearly(bonus);
  const withSignOn = yearly(bonus + signOn);
  const bonusKept = cents(withBonus - yearly(0));
  const signOnKept = cents(withSignOn - withBonus);
  const relocationKept = offer.relocationTaxPaid ? relocation : cents(yearly(bonus + signOn + relocation) - withSignOn);

  const everyYear = cents(budget.left * 12 + bonusKept);
  const oneOffNet = cents(signOnKept + relocationKept - moving);
  const notes = [];
  if (relocation && !offer.relocationTaxPaid) notes.push('Relocation money is taxed as pay, so you keep less than the amount offered. Ask whether the employer covers the tax ("gross-up").');
  if (relocation && !offer.relocationTaxPaid && raw.place === 'newyork') notes.push(`New York lets you subtract qualifying moving costs on your state return, so you may keep a little more than this. See ${NY_SOURCE}`);
  if (relocation || signOn) notes.push('Ask whether you must pay any of this back if you leave early.');
  if (blank(offer.movingCosts)) notes.push('Moving costs have not been entered, so they are not included.');
  return {
    status: 'estimated', index, label: offer.label || `${PLACES[raw.place].name} offer`, place: raw.place, city: PLACES[raw.place].name,
    budget, monthlyLeft: budget.left, bonusKept, signOnKept,
    relocation: { offered: relocation, kept: relocationKept, tax: cents(relocation - relocationKept), taxPaidByEmployer: Boolean(offer.relocationTaxPaid), source: RELOCATION_SOURCE },
    movingCosts: blank(offer.movingCosts) ? null : moving,
    oneOffNet, firstYear: cents(everyYear + oneOffNet), everyYear,
    missing: [...budget.missing, ...(blank(offer.movingCosts) ? ['Moving costs'] : [])], notes,
  };
}

/**
 * `shared` holds the household, filing status, children and year. Each offer has a place
 * and base, and may have a bonus (every year), sign-on bonus and relocation money (once),
 * and moving costs. The current job can be entered as one of the offers.
 */
export function compareOffers(shared, offers) {
  if (!Array.isArray(offers) || offers.length < 2 || offers.length > 4) throw new RangeError('Enter 2 to 4 offers.');
  const results = offers.map((offer, i) => assess(shared, offer, i));
  const stopped = results.find((r) => r.status !== 'estimated');
  if (stopped) return stopped;

  const best = (key) => results.reduce((a, b) => (b[key] > a[key] ? b : a));
  const first = best('firstYear');
  const later = best('everyYear');
  // A better yearly offer can start behind if moving costs more than the help. When does it catch up?
  const catchUpMonths = first === later ? null
    : Math.ceil((first.oneOffNet - later.oneOffNet) / ((later.everyYear - first.everyYear) / 12));
  return { status: 'estimated', offers: results, bestFirstYear: first.index, bestLaterYears: later.index, catchUpMonths };
}
