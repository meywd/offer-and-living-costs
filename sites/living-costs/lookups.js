// The look-ups Living Costs shares with other sites. They read no page and no visitor
// data: each one starts from a fresh set of answers and uses only what the caller gives.
import { HOUSEHOLDS, PageState, PLACES, YEARS } from './page-state.js';
import { LIVING_COST_NOTE, LIVING_COST_SOURCE } from './calculator/living-costs.js';
import { RENT_SOURCE } from './calculator/rents.js';
import { FEDERAL } from './calculator/tax-data.js';

const SITE = new URL('./', import.meta.url).href;
const FILING = ['auto', 'single', 'joint', 'separate', 'head'];
const input = {
  city: { type: 'string', enum: Object.keys(PLACES), description: 'austin, raleigh, denver, seattle or newyork. No other city is covered.' },
  yearlyPay: { type: 'number', minimum: 1, maximum: 1000000, description: 'Yearly pay in US dollars, before tax and without bonuses.' },
  household: { type: 'string', enum: Object.keys(HOUSEHOLDS), description: `Who works: ${Object.entries(HOUSEHOLDS).map(([k, v]) => `${k} = ${v}`).join('; ')}. Default one.` },
  children: { type: 'integer', minimum: 0, maximum: 6, description: 'Children in the home. Default 0.' },
  bedrooms: { type: 'integer', minimum: 0, maximum: 4, description: 'Bedrooms; 0 is a studio. Leave out for the usual size.' },
  filing: { type: 'string', enum: FILING, description: 'Tax filing status. Default auto: worked out from the household.' },
  year: { type: 'integer', enum: YEARS, description: 'Tax year. Default 2027.' },
};
const pick = (...keys) => Object.fromEntries(keys.map((k) => [k, input[k]]));
const LIMITS = ['Estimates, not tax or financial advice.'];

function workOut({ city, yearlyPay, ...rest }) {
  const state = new PageState();
  const changed = state.update({ place: city, ...(yearlyPay !== undefined && { base: yearlyPay }), ...rest });
  if (!changed.ok) return changed;
  const s = state.getState();
  return s.status === 'estimated' ? { ok: true, state: s, full: state.results() } : { ok: false, reason: s.reason };
}
const asked = (s) => ({ city: s.settings.city, year: s.settings.year, household: HOUSEHOLDS[s.settings.household], children: s.settings.children });

export function takeHomePay(args) {
  const r = workOut(args);
  if (!r.ok) return r;
  const { annual } = r.full.budget.pay;
  return {
    ok: true, ...asked(r.state), filing: r.state.filingUsed, yearlyPay: args.yearlyPay,
    takeHomeYearly: annual.takeHome, takeHomeMonthly: r.state.answer.monthlyTakeHome,
    taxes: annual.lines.map(({ label, amount }) => ({ label, yearly: amount })),
    notes: r.full.budget.pay.notes, limits: LIMITS, source: FEDERAL[r.state.settings.year].source.url, page: SITE,
  };
}
function costsOf(r) {
  return {
    costs: r.state.costs.map(({ label, amount, basis }) => ({ label, monthly: amount, basis })),
    totalMonthly: r.state.answer.monthlyCosts, notIncluded: r.state.answer.notIncluded,
    limits: [...LIMITS, LIVING_COST_NOTE],
    sources: [`Rent: ${RENT_SOURCE.name}`, `Typical costs: ${LIVING_COST_SOURCE.credit}`], page: SITE,
  };
}
export function monthlyLivingCosts(args) {
  const r = workOut(args);
  return r.ok ? { ok: true, ...asked(r.state), ...costsOf(r) } : r;
}
export function monthlyBudget(args) {
  const r = workOut(args);
  if (!r.ok) return r;
  const here = r.full.cities.find((c) => c.place === args.city);
  return {
    ok: true, ...asked(r.state), yearlyPay: args.yearlyPay, takeHomeMonthly: r.state.answer.monthlyTakeHome,
    leftMonthly: r.state.answer.leftEachMonth, yearlyPayToCoverCosts: here.payToCover, ...costsOf(r),
  };
}

export const LOOKUPS = [
  {
    name: 'get_take_home_pay', effect: 'read', execute: takeHomePay,
    description: 'Work out US take-home pay after federal, state and city taxes for yearly pay in Austin, Raleigh, Denver, Seattle or New York, 2026 or 2027. Returns yearly and monthly take-home and each tax. Changes nothing on the page. Call it for a what-if question about pay after tax.',
    inputSchema: { type: 'object', additionalProperties: false, required: ['city', 'yearlyPay'], properties: pick('city', 'yearlyPay', 'household', 'children', 'filing', 'year') },
  },
  {
    name: 'get_monthly_living_costs', effect: 'read', execute: monthlyLivingCosts,
    description: 'Read typical monthly living costs in one of the five cities for a household: rent, groceries, childcare, transport, medical and more, with sources. Eating out is not included. Changes nothing. Call it when asked what a city costs, without pay.',
    inputSchema: { type: 'object', additionalProperties: false, required: ['city'], properties: pick('city', 'household', 'children', 'bedrooms') },
  },
  {
    name: 'get_monthly_budget', effect: 'read', execute: monthlyBudget,
    description: 'Answer "can I live on this pay in this city?": monthly take-home pay, typical living costs and what is left each month, or how much is missing and what pay would cover it. Changes nothing. Call it for a what-if question with both pay and city.',
    inputSchema: { type: 'object', additionalProperties: false, required: ['city', 'yearlyPay'], properties: pick('city', 'yearlyPay', 'household', 'children', 'bedrooms', 'filing', 'year') },
  },
];
