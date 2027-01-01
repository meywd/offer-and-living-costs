// What the assistant can do on this page. Every action calls the same functions as the
// page's own form, so both follow one set of rules (page-state.js).
import { App } from './script.js';
import { COSTS, DEDUCTIONS, FILING, HOUSEHOLDS, PAY_PERIODS, PLACES, YEARS } from './page-state.js';
import { LOOKUPS } from './lookups.js';

const object = (properties, required = []) => ({ type: 'object', additionalProperties: false, required, properties });
const money = (description) => ({ type: 'number', minimum: 0, maximum: 1000000, description });
const flag = (description) => ({ type: 'boolean', description });
const city = { type: 'string', enum: Object.keys(PLACES), description: 'The city.' };
// After a change, the model gets the new answer, so it need not read the page again.
const after = (result) => {
  if (!result.ok) return result;
  const { status, reason, answer, offers } = App.page.getState();
  return { ...result, status, reason, answer, offers };
};
const settings = {
  place: city, base: money('Yearly pay before tax, in dollars.'),
  household: { type: 'string', enum: Object.keys(HOUSEHOLDS), description: Object.entries(HOUSEHOLDS).map(([k, v]) => `${k} = ${v}`).join('; ') },
  children: { type: 'integer', minimum: 0, maximum: 6 }, bedrooms: { type: 'integer', minimum: 0, maximum: 4, description: '0 is a studio.' },
  year: { type: 'integer', enum: YEARS }, filing: { type: 'string', enum: Object.keys(FILING), description: 'auto works it out from the household.' },
  age: { type: 'integer', minimum: 14, maximum: 100 }, frequency: { type: 'string', enum: Object.keys(PAY_PERIODS), description: 'How often they are paid.' },
  temporaryVisa: flag('Works on a temporary visa such as an H-1B.'), nonresident: flag('First year in the US, or files as a nonresident.'),
};
const offer = {
  place: city, base: money('Yearly pay before tax.'), bonus: money('Bonus every year.'), signOn: money('Sign-on bonus, once.'),
  relocation: money('Money from the employer to move.'), relocationTaxPaid: flag('The employer also pays the tax on the moving money.'),
  movingCosts: money('What the move costs the visitor. Only from the visitor; never guess.'),
};
const offerId = { type: 'string', maxLength: 20, description: '"main" for the offer at the top of the page, or an id from website_get_page_state.' };

const ACTIONS = [
  {
    name: 'get_page_state', effect: 'read', inputSchema: object({}), execute: () => App.getState(),
    description: 'Read what this page shows now: the settings, the answer, each living cost, the paycheck, the five cities, the offers being compared, the last address check and the links to partner sites. Call it before answering about the page, in each turn that needs it: the visitor can change the page too.',
  },
  {
    name: 'update_settings', effect: 'write', inputSchema: object(settings), execute: (args) => after(App.page.update(args)),
    description: 'Change the main offer or the household on the page. Call it only when the visitor asks to change the page or gives their own details. For a what-if, use website_get_monthly_budget instead. Returns the new answer, or ok false with a reason.',
  },
  {
    name: 'set_cost', effect: 'write', execute: ({ cost, monthly }) => after(App.page.setCost(cost, monthly ?? null)),
    description: 'Set one monthly living cost to the visitor\'s own number. Leave out monthly to go back to the typical cost. Call it only when the visitor asks.',
    inputSchema: object({ cost: { type: 'string', enum: Object.keys(COSTS), description: Object.entries(COSTS).map(([k, v]) => `${k} = ${v}`).join('; ') }, monthly: money('Dollars a month, from the visitor.') }, ['cost']),
  },
  {
    name: 'set_deduction', effect: 'write', execute: ({ deduction, perPaycheck }) => after(App.page.setDeduction(deduction, perPaycheck ?? null)),
    description: 'Set one amount taken out of each paycheck, such as a 401(k). Leave out perPaycheck to remove it. Call it only when the visitor asks.',
    inputSchema: object({ deduction: { type: 'string', enum: Object.keys(DEDUCTIONS), description: Object.entries(DEDUCTIONS).map(([k, v]) => `${k} = ${v.label}`).join('; ') }, perPaycheck: money('Dollars per paycheck, from the visitor.') }, ['deduction']),
  },
  {
    name: 'add_offer', effect: 'write', inputSchema: object(offer, ['place', 'base']), execute: (args) => after(App.page.addOffer(args)),
    description: 'Add another job offer, or the current job, to compare with the main one. Up to 4 in all. Call it only when the visitor asks to compare. Returns the comparison.',
  },
  {
    name: 'update_offer', effect: 'write', inputSchema: object({ id: offerId, ...offer }, ['id']), execute: ({ id, ...patch }) => after(App.page.updateOffer(id, patch)),
    description: 'Change an offer that is being compared, such as its bonus or moving costs. Call it only when the visitor asks.',
  },
  {
    name: 'remove_offer', effect: 'write', inputSchema: object({ id: offerId }, ['id']), execute: ({ id }) => after(App.page.removeOffer(id)),
    description: 'Remove an added offer from the comparison. Call it only when the visitor asks.',
  },
];

export function registerActions(actions) {
  for (const action of [...ACTIONS, ...LOOKUPS]) actions.register(action);
}
