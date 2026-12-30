import test from 'node:test';
import assert from 'node:assert/strict';
import { compareOffers } from '../sites/living-costs/calculator/offers.js';
import { calculatePaycheck } from '../sites/living-costs/calculator/paycheck.js';
import { monthlyBudget } from '../sites/living-costs/calculator/budget.js';

const near = (a, b, d = 0.05) => assert.ok(Math.abs(a - b) <= d, `${a} vs ${b}`);
const austin = { place: 'austin', base: 95000, movingCosts: 0 };

test('relocation money is taxed as pay: Austin, $10,000', () => {
  const [a] = compareOffers({}, [{ ...austin, relocation: 10000 }, austin]).offers;
  // 22% federal + 6.2% Social Security + 1.45% Medicare = 29.65%
  near(a.relocation.kept, 7035, 1);
  near(a.relocation.tax, 2965, 1);
});

test('when the employer covers the tax, all of it is kept', () => {
  const [a] = compareOffers({}, [{ ...austin, relocation: 10000, relocationTaxPaid: true }, austin]).offers;
  assert.equal(a.relocation.kept, 10000);
});

test('one-off money counts in the first year only; the bonus counts every year', () => {
  const [a, b] = compareOffers({}, [{ ...austin, bonus: 5000, signOn: 4000, relocation: 8000, movingCosts: 6000 }, austin]).offers;
  near(a.firstYear - a.everyYear, a.signOnKept + a.relocation.kept - 6000);
  near(a.everyYear - b.everyYear, a.bonusKept);
  assert.equal(a.monthlyLeft, monthlyBudget(austin).left);
  const all = calculatePaycheck({ place: 'austin', base: 95000, bonus: 17000 }).annual.takeHome;
  near(all, calculatePaycheck({ place: 'austin', base: 95000 }).annual.takeHome + a.bonusKept + a.signOnKept + a.relocation.kept);
});

test('finds the best first year, best later years, and when it catches up', () => {
  const r = compareOffers({}, [{ ...austin, relocationTaxPaid: true, relocation: 9000 }, { ...austin, base: 100000, movingCosts: 3000 }]);
  assert.equal(r.bestFirstYear, 0);
  assert.equal(r.bestLaterYears, 1);
  const [a, b] = r.offers;
  const total = (o, months) => o.oneOffNet + (o.everyYear / 12) * months;
  assert.ok(total(b, r.catchUpMonths) >= total(a, r.catchUpMonths));
  assert.ok(total(b, r.catchUpMonths - 1) < total(a, r.catchUpMonths - 1));
});

test('moving costs left blank are reported, not guessed', () => {
  const [a] = compareOffers({}, [{ place: 'seattle', base: 120000 }, austin]).offers;
  assert.equal(a.movingCosts, null);
  assert.ok(a.missing.includes('Moving costs'));
});

test('the household applies to every offer', () => {
  const { offers } = compareOffers({ filing: 'joint', children: 1 }, [austin, { ...austin, place: 'denver' }]);
  offers.forEach((o) => assert.equal(o.budget.household, 'twoOneWorking'));
});

test('bad input is refused, and nonresidents get no estimate', () => {
  for (const f of [() => compareOffers({}, [austin]), () => compareOffers({}, Array(5).fill(austin)),
    () => compareOffers({}, [{ ...austin, relocation: -1 }, austin]), () => compareOffers({}, [{ ...austin, yacht: 1 }, austin]),
    () => compareOffers({}, [{ ...austin, place: 'paris' }, austin])]) assert.throws(f, RangeError);
  assert.equal(compareOffers({ nonresident: true }, [austin, austin]).status, 'not_estimated');
});
