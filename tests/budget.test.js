import test from 'node:test';
import assert from 'node:assert/strict';
import { monthlyBudget, payNeeded, rentEstimate, COSTS } from '../sites/living-costs/calculator/budget.js';
import { calculatePaycheck } from '../sites/living-costs/calculator/paycheck.js';
import { PLACES } from '../sites/living-costs/calculator/tax-data.js';

const austin = { place: 'austin', base: 95000 };

test('uses the official rent when none is entered, and says so', () => {
  const b = monthlyBudget(austin);
  assert.equal(b.lines[0].amount, 1530);
  assert.equal(b.lines[0].basis, 'official estimate');
  assert.equal(b.left, 4798.58); // 6328.58 - 1530
  assert.deepEqual(b.missing, ['Food', 'Transport', 'Other costs']);
});

test('entered costs win, and zero counts as entered', () => {
  const b = monthlyBudget({ ...austin, costs: { rent: 2100, food: 500, transport: 0, other: '' } });
  assert.equal(b.total, 2600);
  assert.equal(b.left, 3728.58);
  assert.deepEqual(b.missing, ['Other costs']);
});

test('childcare is only asked for when there are children', () => {
  assert.ok(monthlyBudget({ ...austin, children: 1 }).missing.includes(COSTS.childcare));
});

test('a shortfall shows as a negative amount', () => {
  assert.ok(monthlyBudget({ ...austin, base: 30000, costs: { rent: 3000 } }).left < 0);
});

test('rent rises with bedrooms in every city', () => {
  for (const place of Object.keys(PLACES)) {
    const rents = [0, 1, 2, 3, 4].map((n) => rentEstimate(place, n).monthly);
    rents.slice(1).forEach((r, i) => assert.ok(r > rents[i], place));
  }
});

test('pay needed covers the need, and $100 less does not', () => {
  for (const place of Object.keys(PLACES)) for (const filing of ['single', 'joint']) {
    const input = { place, filing, deductions: { health: 2400 } };
    const r = payNeeded(input, 5000);
    assert.ok(calculatePaycheck({ ...input, base: r.base }).monthlyTakeHome >= 5000);
    assert.ok(calculatePaycheck({ ...input, base: r.base - 100 }).monthlyTakeHome < 5000);
  }
});

test('nonresidents and impossible needs get no made-up figure', () => {
  assert.equal(monthlyBudget({ ...austin, nonresident: true }).status, 'not_estimated');
  assert.equal(payNeeded({ place: 'austin', nonresident: true }, 4000).status, 'not_estimated');
  assert.equal(payNeeded({ place: 'newyork' }, 90000).status, 'out_of_range');
});

test('bad input is refused', () => {
  for (const f of [() => rentEstimate('paris'), () => rentEstimate('austin', 9), () => monthlyBudget({ ...austin, costs: { rent: -1 } }),
    () => monthlyBudget({ ...austin, costs: { yacht: 5 } }), () => payNeeded(austin, 0)]) assert.throws(f, RangeError);
});
