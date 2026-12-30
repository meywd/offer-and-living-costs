import test from 'node:test';
import assert from 'node:assert/strict';
import { PageState, readMoney, PLACES } from '../sites/living-costs/page-state.js';

test('reads money the way people type it', () => {
  assert.deepEqual(['95,000', '$95k', ' 300 ', '', 1.5].map(readMoney), [95000, 95000, 300, null, 1.5]);
  for (const bad of ['abc', '-5', '1e9', '95.000.1']) assert.ok(Number.isNaN(readMoney(bad)), bad);
});

test('starts with a full answer', () => {
  const r = new PageState().results();
  assert.equal(Math.round(r.budget.left), 2813);
  assert.equal(r.cities.length, 5);
  assert.equal(r.offers, null);
});

test('a refused change changes nothing and names the field', () => {
  const page = new PageState();
  const before = JSON.stringify(page.getState());
  for (const [run, field] of [[() => page.update({ base: 'lots' }), 'base'], [() => page.update({ base: 5_000_000 }), 'base'],
    [() => page.update({ place: 'paris' }), 'place'], [() => page.setCost('rent', 'x'), 'rent'], [() => page.setCost('yacht', 1), 'yacht'],
    [() => page.setDeduction('retirement', 2_000_000), 'retirement'], [() => page.update({ colour: 'red' }), 'colour'], [() => page.updateOffer('offer-9', {}), 'offers']]) {
    const result = run();
    assert.equal(result.ok, false);
    assert.equal(result.field, field);
    assert.doesNotMatch(result.reason, /\bbase\b|\bplace\b/);
  }
  assert.equal(JSON.stringify(page.getState()), before);
});

test('filing status follows the household unless chosen', () => {
  const page = new PageState();
  const filing = (patch) => { page.update(patch); return page.results().filing; };
  assert.equal(filing({}), 'single');
  assert.equal(filing({ children: 1 }), 'head');
  assert.equal(filing({ household: 'twoOneWorking' }), 'joint');
  assert.equal(filing({ filing: 'separate' }), 'separate');
});

test('offers: drafts wait for pay, then compare; the main offer matches the top of the page', () => {
  const page = new PageState();
  const { id } = page.addOffer({ place: 'seattle' });
  assert.equal(page.results().offers, null);
  page.updateOffer(id, { base: '120k', relocation: '10,000', movingCosts: 6000 });
  page.updateOffer('main', { movingCosts: 0 });
  const { offers, budget } = page.results();
  assert.deepEqual(offers.offers.map((o) => o.id), ['main', id]);
  assert.equal(offers.offers[0].monthlyLeft, budget.left);
  assert.equal(Math.round(offers.offers[1].firstYear), 38491);
  page.updateOffer('main', { place: 'denver' });
  assert.equal(page.input.place, 'denver');
  page.addOffer(); page.addOffer();
  assert.equal(page.addOffer().ok, false);
  assert.equal(page.removeOffer(id).ok, true);
});

test('city gaps name the biggest cause, and the matching pay really matches', () => {
  const page = new PageState();
  const { cities, budget } = page.results();
  const seattle = cities.find((c) => c.place === 'seattle');
  assert.deepEqual(seattle.gap, { difference: -1109, reason: { label: 'rent', change: 650 } });
  page.update({ place: 'seattle', base: seattle.payToMatch });
  assert.ok(Math.abs(page.results().budget.left - budget.left) < 12);
});

test('bracket amounts add up to taxable income, in every city', () => {
  for (const place of Object.keys(PLACES)) {
    const page = new PageState();
    page.update({ place, base: 400000 });
    const r = page.results();
    assert.ok(Math.abs(r.brackets.reduce((a, b) => a + b.amount, 0) - r.budget.pay.federalBrackets.taxable) < 0.02);
  }
});

test('nonresidents get a reason instead of numbers, and can switch back', () => {
  const page = new PageState();
  assert.equal(page.update({ nonresident: true }).ok, true);
  assert.equal(page.getState().status, 'not_estimated');
  assert.match(page.getState().reason, /nonresident/);
  page.update({ nonresident: false });
  assert.equal(page.getState().status, 'estimated');
});

test('the state given to the assistant stays small', () => {
  const page = new PageState();
  page.addOffer({ base: 100000 }); page.addOffer({ base: 110000 }); page.addOffer({ base: 120000 });
  assert.ok(JSON.stringify(page.getState()).length < 7000, String(JSON.stringify(page.getState()).length));
});

test('when the pay is too low, shows the pay that covers the costs', () => {
  const page = new PageState();
  page.update({ base: 40000, place: 'newyork' });
  const here = page.results().cities.find((c) => c.place === 'newyork');
  assert.ok(here.left < 0 && here.payToMatch === null);
  page.update({ base: here.payToCover });
  const { left } = page.results().budget;
  assert.ok(left >= 0 && left < 12, String(left));
});
