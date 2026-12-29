import test from 'node:test';
import assert from 'node:assert/strict';
import { calculatePaycheck, compareYears, negotiate, deductionEffect } from '../sites/living-costs/calculator/paycheck.js';
import { FEDERAL, PLACES } from '../sites/living-costs/calculator/tax-data.js';

const austin = { place: 'austin', base: 95000 };
const line = (r, label, part = 'annual') => r[part].lines.find((l) => l.label === label)?.amount;
const near = (a, b, tol = 0.011) => assert.ok(Math.abs(a - b) <= tol, `${a} is not close to ${b}`);

test('2027 single, $95,000, no state tax', () => {
  const r = calculatePaycheck(austin);
  assert.equal(r.federalBrackets.taxable, 78400);
  near(line(r, 'Federal income tax'), 11789.5);
  near(line(r, 'Social Security') + line(r, 'Medicare'), 7267.5);
  near(r.annual.takeHome, 75943);
  near(r.monthlyTakeHome, 6328.58);
  near(r.paycheck.gross, 3653.85);
  near(line(r, 'Federal income tax', 'paycheck'), 453.44);
});

test('pay frequencies split the same year', () => {
  for (const [frequency, amount] of [['weekly', 1460.44], ['biweekly', 2920.88], ['semimonthly', 3164.29], ['monthly', 6328.58]]) {
    near(calculatePaycheck({ ...austin, frequency }).paycheck.takeHome, amount);
  }
});

test('2026 and 2027 comparison', () => {
  const r = compareYears(austin);
  near(r.lines[0].before, 12070);
  near(r.lines[0].change, -280.5);
  near(r.takeHomeChange, 280.5);
});

test('deductions lower the right taxes', () => {
  const r = calculatePaycheck({ ...austin, deductionsPer: 'paycheck', deductions: { retirement: 182.69, health: 150, hsa: 100, afterTax: 20 } });
  near(line(r, 'Federal income tax', 'paycheck'), 358.25);
  near(line(r, 'Social Security', 'paycheck'), 211.04);
  near(line(r, 'Medicare', 'paycheck'), 49.36);
  near(r.paycheck.takeHome, 2582.51);
  const e = deductionEffect({ ...austin, deductionsPer: 'paycheck', deductions: { retirement: 182.69, health: 150, hsa: 100, afterTax: 20 } });
  near(e.takeHomeFalls, 338.36, 0.02);
  near(e.putAside, 452.69);
  near(e.taxSaved + e.takeHomeFalls, e.putAside, 0.02);
});

test('Roth and after-tax deductions do not lower tax', () => {
  assert.equal(calculatePaycheck({ ...austin, deductions: { rothRetirement: 5000, afterTax: 1000 } }).annual.tax, calculatePaycheck(austin).annual.tax);
});

test('a raise is reduced by tax', () => {
  const r = negotiate(austin, 5000);
  near(r.keptPerYear, 3517.5);
  near(r.keptPerMonth, 293.13);
});

test('legal limits are applied and explained', () => {
  const r = calculatePaycheck({ ...austin, deductions: { retirement: 20000, rothRetirement: 10000, hsa: 6000 } });
  const of = (k) => r.deductions.find((d) => d.key === k).annual;
  assert.equal(of('retirement') + of('rothRetirement'), 25500);
  assert.equal(of('hsa'), 4500);
  assert.equal(r.notes.filter((n) => n.includes('was lowered')).length, 2);
});

test('North Carolina withholding: single deduction for married, larger for head of household', () => {
  const nc = (filing) => line(calculatePaycheck({ place: 'raleigh', base: 95000, filing }), 'North Carolina income tax');
  near(nc('single'), 114 * 26); // the state rounds each check to whole dollars
  near(nc('joint'), nc('single'));
  near(nc('head'), 105 * 26);
  near(line(calculatePaycheck({ place: 'raleigh', base: 95000, year: 2026 }), 'North Carolina income tax'), 129 * 26);
});

test('Colorado 2027 brackets match the base amounts printed on DR 1098', () => {
  const co = (wages) => line(calculatePaycheck({ place: 'denver', base: wages + 5500 }), 'Colorado income tax');
  near(co(25000), 925);
  near(co(100000), 4075);
  near(co(500000), 21675);
  near(co(750000), 40175);
  near(line(calculatePaycheck({ place: 'denver', base: 95000, year: 2026 }), 'Colorado income tax'), 89500 * 0.044);
  near(line(calculatePaycheck({ place: 'denver', base: 95000 }), 'Denver occupational tax'), 69);
});

test("New York matches the state's own worked examples (1/27 tables)", () => {
  // The examples use exemptions; one child here equals one exemption.
  const check = (input, label, printed) => {
    const r = calculatePaycheck({ place: 'newyork', children: 3, ...input });
    near(line(r, label, 'paycheck'), printed, 0.1); // the state rounds each table to whole dollars
  };
  const state = 'New York State income tax';
  const city = 'New York City resident tax';
  const semi = { base: 120000, frequency: 'semimonthly' };
  const monthly = { base: 600000, frequency: 'monthly' };
  check({ ...semi, filing: 'joint' }, state, 243.60);
  check({ ...monthly, filing: 'joint' }, state, 3622.01);
  check({ ...monthly, filing: 'single' }, state, 3576.63);
  check({ ...semi, filing: 'joint' }, city, 184.37);
  check({ ...monthly, filing: 'joint' }, city, 2068.73);
});

test('New York printed bases agree with the steps they summarise', () => {
  for (const year of [2026, 2027]) for (const table of Object.values(PLACES.newyork[year].incomeTax[0].brackets)) {
    table.slice(1).forEach(([start, , base], i) => {
      const [from, rate, before] = table[i];
      near(base, before + (start - from) * rate, 4); // catches a mistyped rate or base
    });
  }
});

test('New York City brackets and leave caps', () => {
  const r = calculatePaycheck({ place: 'newyork', base: 65000 });
  assert.equal(line(r, 'New York City resident tax'), 2236);
  assert.equal(line(calculatePaycheck({ place: 'newyork', base: 200000 }), 'NY Paid Family Leave'), 451.81);
  near(line(r, 'NY disability insurance'), 31.2);
});

test('Washington: WA Cares is skipped on a temporary work visa', () => {
  const r = calculatePaycheck({ place: 'seattle', base: 100000 });
  near(line(r, 'WA Cares'), 580);
  near(line(r, 'WA Paid Family and Medical Leave'), 848.4);
  assert.equal(line(calculatePaycheck({ place: 'seattle', base: 100000, temporaryVisa: true }), 'WA Cares'), undefined);
});

test('high pay: Social Security cap and extra Medicare', () => {
  const r = calculatePaycheck({ ...austin, base: 300000 });
  near(line(r, 'Social Security'), 192300 * 0.062);
  near(line(r, 'Medicare'), 300000 * 0.0145 + 100000 * 0.009);
  assert.ok(r.notes.some((n) => n.includes('Social Security stops')));
});

test('child tax credit applies, phases out and never goes below zero', () => {
  const kids = (o) => calculatePaycheck({ ...austin, filing: 'joint', children: 2, ...o }).annual.childTaxCredit;
  assert.equal(kids({}), 4600);
  assert.equal(kids({ base: 410000 }), 4100);
  const low = calculatePaycheck({ ...austin, base: 36000, filing: 'joint', children: 2 });
  assert.equal(line(low, 'Federal income tax'), 0);
});

test('older workers can put more into a 401(k) and HSA', () => {
  const saved = (age, key = 'retirement') => calculatePaycheck({ ...austin, base: 100000, age, deductions: { [key]: 60000 / (key === 'hsa' ? 6 : 1) } })
    .deductions.find((d) => d.key === key).annual;
  assert.deepEqual([49, 50, 59, 60, 63, 64].map((a) => saved(a)), [25500, 34000, 34000, 37250, 37250, 34000]);
  assert.deepEqual([54, 55].map((a) => saved(a, 'hsa')), [4500, 5500]);
  const r = calculatePaycheck({ ...austin, base: 100000, age: 52, deductions: { retirement: 30000 } });
  near(line(r, 'Federal income tax'), 6289.5);
  near(r.annual.takeHome, 56060.5);
  assert.ok(calculatePaycheck({ ...austin, deductions: { retirement: 30000 } }).notes.some((n) => n.includes('Enter an age')));
});

test('weekly and monthly caps count a bonus once', () => {
  near(line(calculatePaycheck({ place: 'denver', year: 2026, base: 4800, bonus: 2400, frequency: 'monthly' }), 'Denver occupational tax'), 5.75);
  near(line(calculatePaycheck({ place: 'newyork', base: 5200, bonus: 5200, frequency: 'weekly' }), 'NY disability insurance'), 26.1);
});

test('a bonus changes the year but not the regular paycheck', () => {
  const plain = calculatePaycheck(austin);
  const r = calculatePaycheck({ ...austin, bonus: 10000 });
  assert.equal(r.paycheck.takeHome, plain.paycheck.takeHome);
  assert.equal(r.annual.gross, 105000);
});

test('nonresidents get "not estimated", not a wrong number', () => {
  const r = calculatePaycheck({ ...austin, nonresident: true });
  assert.equal(r.status, 'not_estimated');
  assert.equal(r.annual, undefined);
  assert.equal(compareYears({ ...austin, nonresident: true }).status, 'not_estimated');
});

test('bad input is refused', () => {
  for (const bad of [{ base: -1 }, { base: 'abc' }, { base: 0 }, { base: 2e6 }, { place: 'paris' }, { year: 2030 },
    { filing: 'x' }, { frequency: 'daily' }, { children: 1.5 }, { deductions: { gym: 5 } }, { base: 20000, deductions: { afterTax: 30000 } }]) {
    assert.throws(() => calculatePaycheck({ ...austin, ...bad }), RangeError, JSON.stringify(bad));
  }
});

test('data: brackets rise, and every state line names a source', () => {
  for (const f of Object.values(FEDERAL)) {
    for (const table of Object.values(f.brackets)) {
      assert.equal(table.length, 7);
      table.slice(1).forEach(([start], i) => assert.ok(start > table[i][0]));
    }
  }
  for (const p of Object.values(PLACES)) for (const y of [2026, 2027]) {
    for (const item of [...p[y].incomeTax, ...p[y].payroll, ...p[y].flat]) assert.match(item.source.url, /^https:/, item.label);
  }
});

test('totals always add up, and more pay never means less take-home', () => {
  for (const place of Object.keys(PLACES)) for (const year of [2026, 2027]) for (const filing of ['single', 'joint', 'separate', 'head']) {
    let last = 0;
    for (let base = 20000; base <= 1000000; base += 7000) {
      const { annual } = calculatePaycheck({ place, year, filing, base, children: 1 });
      near(annual.gross - annual.tax - annual.deductions, annual.takeHome, 0.02);
      assert.ok(annual.takeHome > last, `${place} ${year} ${filing} ${base}`);
      last = annual.takeHome;
    }
  }
});
