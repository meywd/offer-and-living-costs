import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { ActionRegistry } from '../sites/living-costs/runtime/actions.js';
import { checkPlace, findAddress } from '../sites/living-costs/address-check.js';
import { LOOKUPS, monthlyBudget, monthlyLivingCosts, takeHomePay } from '../sites/living-costs/lookups.js';
import { PageState } from '../sites/living-costs/page-state.js';
import { checkBudget, checkEmployer, checkPay, findCompanies, findJobs, whatIsSent } from '../sites/offer-check/checks.js';
import { EXAMPLE_LETTER } from '../sites/offer-check/example-letter.js';
import { LOOKUPS as LETTER_LOOKUPS } from '../sites/offer-check/lookups.js';
import { OfferState } from '../sites/offer-check/offer-state.js';

const partner = (answers) => ({ calls: [], async ask(name, args) { this.calls.push([name, args]); return answers[name]; } });
const down = { ok: false, reason: 'It did not answer.' };
const read = (path) => JSON.parse(readFileSync(new URL(`../sites/${path}`, import.meta.url), 'utf8'));
const offer = { employer: 'Intel', jobTitle: 'Software Developer', city: 'austin', pay: 95000, household: 'one', children: 0 };
const wages = { ok: true, title: 'Software Developers', area: { name: 'Austin' }, citation: 'DOL', levels: [['I', 95888], ['II', 119641.6], ['III', 143395.2], ['IV', 167148.8]].map(([level, y]) => ({ level, yearlyCents: y * 100 })) };

test('the shared look-ups give the same numbers as the page', () => {
  const page = new PageState();
  page.update({ place: 'seattle', base: 120000, household: 'twoBothWorking', children: 1 });
  const { answer } = page.getState();
  const args = { city: 'seattle', yearlyPay: 120000, household: 'twoBothWorking', children: 1 };
  const budget = monthlyBudget(args);
  assert.equal(budget.leftMonthly, answer.leftEachMonth);
  assert.equal(takeHomePay(args).takeHomeMonthly, answer.monthlyTakeHome);
  assert.equal(monthlyLivingCosts({ city: 'seattle', household: 'twoBothWorking', children: 1 }).totalMonthly, answer.monthlyCosts);
  assert.ok(budget.notIncluded.includes('Eating out'));
});
test('both sites publish what they register, and share only reads', async () => {
  for (const [site, network, lookups] of [['living-costs', 'living_costs', LOOKUPS], ['offer-check', 'offer_check', LETTER_LOOKUPS]]) {
    const tools = read(`${site}/agent-manifest.json`).actions.agentTools;
    const listed = read(`${site}/${network}.network.json`).tools.flatMap((t) => t.tools ?? []).filter((t) => t.startsWith('website_')).map((t) => t.slice(8));
    assert.deepEqual([...tools].sort(), [...new Set(listed)].sort());
    const source = readFileSync(new URL(`../sites/${site}/site-actions.js`, import.meta.url), 'utf8');
    const named = [...source.matchAll(/^\s+name: '(\w+)'/gm)].map((m) => m[1]);
    assert.deepEqual([...named, ...lookups.map((l) => l.name)].sort(), [...tools].sort());
    const registry = new ActionRegistry();
    const { registerActions } = await import(`../sites/${site}/bridge/bridge-actions.js`);
    registerActions({ register: (a) => { assert.equal(a.effect, 'read'); registry.register({ base: 'https://x.example', network }, a); } });
  }
});
test('files both sites need are the same in each', () => {
  for (const file of ['partner-call.js', 'assistant.js']) assert.equal(readFileSync(new URL(`../sites/living-costs/${file}`, import.meta.url), 'utf8'), readFileSync(new URL(`../sites/offer-check/${file}`, import.meta.url), 'utf8'));
  assert.deepEqual(readdirSync(new URL('../sites/living-costs/runtime', import.meta.url)), readdirSync(new URL('../sites/offer-check/runtime', import.meta.url)));
});
test('the pay check places the offer among the levels', async () => {
  const headline = async (pay) => (await checkPay(partner({ get_prevailing_wage: wages }), { ...offer, pay }, '15-1252')).headline;
  assert.equal(await headline(95000), '$888 below the lowest official level');
  assert.equal(await headline(95888), 'At or above Level I, $23,754 below Level II');
  assert.equal(await headline(200000), 'At or above Level IV, the highest');
});
test('a partner that fails is "not checked", never a pass', async () => {
  const visit = partner({ find_occupation: down, get_prevailing_wage: down, check_company: down, check_chosen_company: down, get_monthly_budget: down });
  const results = [(await findJobs(visit, offer)).result, await checkPay(visit, offer, 'x'), (await findCompanies(visit, offer)).result, await checkEmployer(visit, { id: 'cik:1', name: 'A' }), await checkBudget(visit, offer)];
  for (const r of results) { assert.equal(r.status, 'not checked'); assert.equal(r.tone, undefined); }
  const empty = partner({});
  assert.equal((await checkBudget(empty, offer)).status, 'not checked');
});
test('layoff notices: found, none and not checked read differently', async () => {
  const at = async (status, records = []) => (await checkEmployer(partner({ check_chosen_company: { ok: true, findings: [{ source: 'layoffs', label: 'WARN', status, records }] } }), { id: 'cik:1', name: 'A' })).headline;
  assert.match(await at('found', [{ name: 'A', date: '2026-11-16', link: 'javascript:alert(1)' }]), /2026-11-16/);
  assert.match(await at('none_under_name'), /^No state layoff/);
  assert.match(await at('not_checked'), /not checked/);
  const none = await checkEmployer(partner({ check_chosen_company: { ok: true, findings: [{ source: 'layoffs', status: 'none_under_name', records: [] }] } }), { id: 'name:A', name: 'A' });
  assert.equal(none.tone, null);
});
test('the budget check uses the real look-up', async () => {
  const r = await checkBudget({ ask: async (name, args) => LOOKUPS.find((l) => l.name === name).execute(args) }, offer);
  assert.equal(r.headline, '$2,813 left each month');
  assert.match((await checkBudget({ ask: async (n, a) => monthlyBudget(a) }, { ...offer, city: 'newyork', household: 'twoOneWorking', children: 1 })).headline, /short each month/);
});
test('each partner gets only what the dialog lists', async () => {
  const jobs = partner({ find_occupation: { ok: true, matches: [{ socCode: '15-1252', title: 'Software Developers' }] }, get_prevailing_wage: wages });
  await findJobs(jobs, offer); await checkPay(jobs, offer, '15-1252');
  assert.ok(!JSON.stringify(jobs.calls).includes('95000') && !JSON.stringify(jobs.calls).includes('Intel'));
  assert.equal(whatIsSent('employer', offer).length, 1);
});
test('a change clears only the checks that used it', () => {
  const state = new OfferState();
  assert.ok(state.useLetter(EXAMPLE_LETTER).ok);
  for (const c of ['pay', 'employer', 'budget']) state.saveCheck(c, { status: 'checked' });
  state.update({ children: 1 });
  assert.deepEqual(Object.keys(state.checks), ['pay', 'employer']);
  assert.equal(state.update({ pay: 'lots' }).ok, false);
  assert.equal(state.offer.pay, 95000);
  assert.ok(!JSON.stringify(state.getState()).includes('Dear Candidate'));
});
test('the address check keeps going when one sense fails', async () => {
  const visit = partner({ find_place: { ok: true, places: [{ label: 'A street', lat: 1, lon: 2 }] }, sense_noise: { level: 'warn', findings: [{ level: 'calm', fact: 'b' }, { level: 'warn', fact: 'a' }], ask: [], limits: [], sources: [] }, sense_water: down });
  const { places } = await findAddress(visit, '1 Main Street');
  const { senses } = await checkPlace(visit, places[0]);
  assert.equal(senses.length, 5);
  assert.deepEqual(senses[0].facts, ['a', 'b']);
  assert.ok(senses.slice(1).every((s) => s.verdict === 'Not checked'));
  assert.equal((await findAddress(visit, ' ')).ok, false);
});
