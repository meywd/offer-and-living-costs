// Monthly budget. Costs the visitor has not entered stay "missing"; none are invented.
import { calculatePaycheck, MAX_PAY } from './paycheck.js';
import { PLACES } from './tax-data.js';
import { RENTS, RENT_NOTE, RENT_SOURCE } from './rents.js';

export const COSTS = {
  rent: 'Rent',
  food: 'Food',
  transport: 'Transport',
  childcare: 'Childcare',
  other: 'Other costs',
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

/**
 * What is left each month after the costs given.
 * Without a rent, the official estimate for `bedrooms` is used and labelled as such.
 */
export function monthlyBudget(raw) {
  const pay = calculatePaycheck(raw);
  if (pay.status !== 'estimated') return pay;
  const entered = readCosts(raw.costs);
  const estimate = rentEstimate(raw.place, raw.bedrooms);
  const lines = Object.entries(COSTS).map(([key, label]) => {
    if (key in entered) return { key, label, amount: cents(entered[key]), basis: 'entered' };
    if (key === 'rent') return { key, label, amount: estimate.monthly, basis: 'official estimate' };
    return { key, label, amount: null, basis: 'not entered' };
  });
  const total = cents(lines.reduce((a, l) => a + (l.amount ?? 0), 0));
  const rent = lines[0].amount;
  return {
    status: 'estimated', pay, lines, total,
    takeHome: pay.monthlyTakeHome,
    left: cents(pay.monthlyTakeHome - total),
    missing: lines.filter((l) => l.amount === null && !(l.key === 'childcare' && !pay.childrenEntered)).map((l) => l.label),
    rentShareOfTakeHome: pay.monthlyTakeHome > 0 ? rent / pay.monthlyTakeHome : null,
    rentEstimate: estimate,
  };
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
