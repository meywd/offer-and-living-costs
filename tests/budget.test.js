import test from 'node:test';
import assert from 'node:assert/strict';
import { compareCities, eatingOutGuide, livingCostEstimate, monthlyBudget, payNeeded, rentEstimate, COSTS } from '../sites/living-costs/calculator/budget.js';
import { calculatePaycheck } from '../sites/living-costs/calculator/paycheck.js';
import { PLACES } from '../sites/living-costs/calculator/tax-data.js';

const austin = { place: 'austin', base: 95000 };

const line = (b, key) => b.lines.find((l) => l.key === key);

test('fills in rent and typical costs, and labels them', () => {
  const b = monthlyBudget(austin);
  assert.equal(line(b, 'rent').amount, 1530);
  assert.equal(line(b, 'rent').basis, 'official estimate');
  assert.equal(line(b, 'groceries').amount, 346.58); // 4159 / 12
  assert.equal(line(b, 'groceries').basis, 'typical cost');
  // 6328.58 - 1530 - (4159 + 3075 + 8465 + 1479 + 2583 + 4067) / 12 = 2812.91
  assert.ok(Math.abs(b.left - 2812.91) < 0.05, String(b.left));
  assert.deepEqual(b.missing, ['Eating out']);
  assert.equal(line(b, 'extra').amount, null);
});

test('eating out is shown as a guide, never added unless entered', () => {
  const without = monthlyBudget(austin);
  assert.equal(line(without, 'eatingOut').amount, null);
  assert.equal(without.eatingOutGuide.monthly, 290); // 3483 / 12, the South
  assert.match(without.eatingOutGuide.note, /South/);
  assert.equal(eatingOutGuide('seattle').monthly, 503); // 6041 / 12
  const withIt = monthlyBudget({ ...austin, costs: { eatingOut: 200 } });
  assert.ok(Math.abs(without.left - withIt.left - 200) < 0.01);
  assert.deepEqual(withIt.missing, []);
});

test('entered costs win, and zero counts as entered', () => {
  const b = monthlyBudget({ ...austin, costs: { rent: 2100, groceries: 500, transport: 0, phone: '' } });
  assert.deepEqual(['rent', 'groceries', 'transport'].map((k) => line(b, k).amount), [2100, 500, 0]);
  assert.equal(line(b, 'transport').basis, 'entered');
  assert.equal(line(b, 'phone').basis, 'typical cost');
});

// MIT's housing cost and own yearly totals, for 0 to 3 children: one adult, two with one
// working, two both working. Catches a mistyped figure anywhere in the table.
const MIT_CHECK = {
  austin: [[18213, 22884, 22884, 29001], [19301, 22884, 22884, 29001], [42042, 73757, 94055, 115914], [57880, 70651, 76840, 89504], [57880, 83437, 102114, 123959]],
  seattle: [[25589, 30857, 30857, 40370], [26477, 30857, 30857, 40370], [53562, 99083, 131814, 162695], [71167, 87317, 94730, 112120], [71167, 110601, 141298, 172151]],
  raleigh: [[19781, 22715, 22715, 28504], [20716, 22715, 22715, 28504], [45164, 78472, 98137, 115662], [61823, 73773, 80457, 93275], [61823, 88781, 106736, 124188]],
  denver: [[19291, 24527, 24527, 32100], [20594, 24527, 24527, 32100], [45533, 88315, 116867, 139181], [62845, 76697, 83521, 98413], [62845, 99067, 125728, 148077]],
  newyork: [[35525, 40877, 40877, 51188], [37295, 40877, 40877, 51188], [61844, 100519, 125458, 154572], [82577, 95784, 103513, 122049], [82577, 112335, 135538, 164561]],
};

test('typical costs add up to MIT\'s own totals for all 60 households', () => {
  for (const place of Object.keys(PLACES)) {
    const [rentOne, rentTwo, ...totals] = MIT_CHECK[place];
    ['one', 'twoOneWorking', 'twoBothWorking'].forEach((household, h) => [0, 1, 2, 3].forEach((kids) => {
      const yearly = Object.values(livingCostEstimate(place, household, kids).monthly).reduce((a, n) => a + n, 0) * 12;
      const rent = (h ? rentTwo : rentOne)[kids];
      assert.ok(Math.abs(yearly + rent - totals[h][kids]) < 2.5, `${place} ${household} ${kids}`);
    }));
  }
});

test('childcare is counted only when every adult works', () => {
  const family = { ...austin, filing: 'joint', children: 2 };
  assert.equal(line(monthlyBudget(family), 'childcare').amount, 0);
  const both = monthlyBudget({ ...family, household: 'twoBothWorking' });
  assert.equal(line(both, 'childcare').amount, 2106.17); // 25274 / 12
  assert.ok(both.notes.some((n) => /partner's pay is not included/.test(n)));
  assert.equal(both.rentEstimate.bedrooms, 2);
});

test('more than 3 children gets no made-up costs', () => {
  const b = monthlyBudget({ ...austin, children: 4 });
  assert.equal(line(b, 'groceries').amount, null);
  assert.ok(b.missing.includes(COSTS.groceries) && b.missing.includes(COSTS.childcare));
  assert.ok(b.notes.some((n) => /more than 3 children/.test(n)));
});

test('warns when health insurance would be counted twice', () => {
  const warned = (raw) => monthlyBudget({ ...austin, deductions: { health: 2400 }, ...raw }).notes.some((n) => /counted twice/.test(n));
  assert.ok(warned({}));
  assert.ok(!warned({ costs: { medical: 60 } }));
});

test('compares all five cities, most left over first', () => {
  const { cities } = compareCities(austin);
  assert.deepEqual(cities.map((c) => c.place), ['austin', 'raleigh', 'denver', 'seattle', 'newyork']);
  assert.deepEqual(cities.map((c) => Math.round(c.left)), [2813, 2414, 1968, 1704, 699]);
  const mine = compareCities({ ...austin, costs: { rent: 2000, eatingOut: 300 } }).cities;
  const get = (list, place) => list.find((c) => c.place === place);
  assert.equal(get(mine, 'austin').amounts.rent, 2000);
  assert.equal(get(mine, 'seattle').amounts.rent, 2180); // my Austin rent does not follow me
  assert.ok(Math.abs(get(cities, 'seattle').left - get(mine, 'seattle').left - 300) < 0.01); // eating out does
  assert.equal(compareCities({ ...austin, nonresident: true }).status, 'not_estimated');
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
    () => monthlyBudget({ ...austin, costs: { yacht: 5 } }), () => payNeeded(austin, 0),
    () => monthlyBudget({ ...austin, household: 'commune' }), () => livingCostEstimate('paris')]) assert.throws(f, RangeError);
});
