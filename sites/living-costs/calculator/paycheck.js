// Paycheck calculator. Pure functions: no page, network or AI.
import {
  FEDERAL, PLACES, CHECKED_ON, SOCIAL_SECURITY_RATE, MEDICARE_RATE, EXTRA_MEDICARE_RATE,
  EXTRA_MEDICARE_WITHHOLDING_START, CHILD_CREDIT_PHASEOUT,
} from './tax-data.js';

export const PAY_PERIODS = { weekly: 52, biweekly: 26, semimonthly: 24, monthly: 12 };
export const YEARS = [2026, 2027];
export const MAX_PAY = 1_000_000; // New York switches to another method just above this.

// incomeTax / payrollTax: does the deduction lower that tax?
export const DEDUCTIONS = {
  retirement: { label: 'Traditional 401(k)', incomeTax: true, payrollTax: false },
  rothRetirement: { label: 'Roth 401(k)', incomeTax: false, payrollTax: false },
  health: { label: 'Health, dental and vision insurance', incomeTax: true, payrollTax: true },
  hsa: { label: 'Health savings account (HSA)', incomeTax: true, payrollTax: true },
  healthFsa: { label: 'Health FSA', incomeTax: true, payrollTax: true },
  dependentCareFsa: { label: 'Dependent care FSA', incomeTax: true, payrollTax: true },
  transit: { label: 'Transit pass', incomeTax: true, payrollTax: true },
  parking: { label: 'Work parking', incomeTax: true, payrollTax: true },
  afterTax: { label: 'After-tax deductions', incomeTax: false, payrollTax: false },
};

const cents = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const sum = (list) => list.reduce((a, b) => a + b, 0);

/** Tax for each bracket the income reaches. Drives the coloured bracket bar. */
export function bracketBreakdown(taxable, brackets) {
  return brackets.flatMap(([from, rate], i) => {
    const to = brackets[i + 1]?.[0] ?? Infinity;
    const amount = Math.min(taxable, to) - from;
    return amount > 0 ? [{ from, to: to === Infinity ? null : to, rate, amount, tax: amount * rate }] : [];
  });
}

/** Tax from a withholding table, using the state's printed base where it gives one. */
function taxOn(taxable, brackets) {
  const [from, rate, base] = brackets.findLast(([start]) => taxable >= start);
  return base === undefined ? sum(bracketBreakdown(taxable, brackets).map((b) => b.tax)) : base + (taxable - from) * rate;
}

function money(value, name, max = MAX_PAY) {
  const n = value === undefined || value === null || value === '' ? 0 : Number(value);
  if (!Number.isFinite(n) || n < 0) throw new RangeError(`${name} must be zero or more.`);
  if (n > max) throw new RangeError(`${name} must be ${max.toLocaleString('en-US')} or less.`);
  return n;
}
function oneOf(value, allowed, name) {
  if (!allowed.includes(value)) throw new RangeError(`${name} must be one of: ${allowed.join(', ')}.`);
  return value;
}

function readInput(raw = {}) {
  const input = {
    year: oneOf(Number(raw.year ?? 2027), YEARS, 'year'),
    place: oneOf(raw.place, Object.keys(PLACES), 'place'),
    filing: oneOf(raw.filing ?? 'single', ['single', 'joint', 'separate', 'head'], 'filing'),
    frequency: oneOf(raw.frequency ?? 'biweekly', Object.keys(PAY_PERIODS), 'frequency'),
    base: money(raw.base, 'base'),
    bonus: money(raw.bonus, 'bonus'),
    children: money(raw.children, 'children', 20),
    age: raw.age === undefined || raw.age === null || raw.age === '' ? null : money(raw.age, 'age', 120),
    familyHsa: Boolean(raw.familyHsa),
    temporaryVisa: Boolean(raw.temporaryVisa),
    nonresident: Boolean(raw.nonresident),
    deductions: {},
  };
  if (!input.base) throw new RangeError('base must be more than zero.');
  if (!Number.isInteger(input.children)) throw new RangeError('children must be a whole number.');
  money(input.base + input.bonus, 'base plus bonus');
  // Deductions are dollars per year unless deductionsPer is "paycheck".
  const times = oneOf(raw.deductionsPer ?? 'year', ['year', 'paycheck'], 'deductionsPer') === 'paycheck'
    ? PAY_PERIODS[input.frequency] : 1;
  for (const key of Object.keys(raw.deductions ?? {})) oneOf(key, Object.keys(DEDUCTIONS), 'deduction');
  for (const key of Object.keys(DEDUCTIONS)) input.deductions[key] = money(raw.deductions?.[key], key) * times;
  return input;
}

/** Lowers any deduction above its legal yearly limit and says so. */
function applyLimits(input, notes) {
  const { limits } = FEDERAL[input.year];
  const d = { ...input.deductions };
  const cap = (key, limit) => {
    if (d[key] > limit + 0.005) {
      notes.push(`${DEDUCTIONS[key].label} was lowered to the ${input.year} limit of $${limit.toLocaleString('en-US')}.`);
      d[key] = limit;
    }
  };
  // Extra "catch-up" amounts for older workers. Age counts at the end of the year.
  const age = input.age ?? 0;
  const catchUp = age >= 60 && age <= 63 ? limits.catchUp60 : age >= 50 ? limits.catchUp50 : 0;
  const retirement = limits.retirement + catchUp;
  if (input.age === null && d.retirement + d.rothRetirement > retirement) notes.push('People aged 50 or over can put more into a 401(k). Enter an age to use the higher limit.');
  if (catchUp && d.retirement > limits.retirement) notes.push('If you earned more than about $150,000 from this employer last year, the extra catch-up amount must go into a Roth 401(k), which does not lower tax now.');
  cap('retirement', retirement);
  cap('rothRetirement', retirement - d.retirement); // the two share one limit
  cap('hsa', (input.familyHsa ? limits.hsaFamily : limits.hsaSelf) + (age >= 55 ? limits.hsaCatchUp55 : 0));
  cap('healthFsa', limits.healthFsa);
  cap('dependentCareFsa', input.filing === 'separate' ? limits.dependentCareFsa / 2 : limits.dependentCareFsa);
  cap('transit', limits.transitMonthly * 12);
  cap('parking', limits.transitMonthly * 12);
  return d;
}

function yearTotals(bonus, input, deductions) {
  const gross = input.base + bonus;
  const periods = PAY_PERIODS[input.frequency];
  const fed = FEDERAL[input.year];
  const local = PLACES[input.place][input.year];
  const total = (test) => sum(Object.entries(deductions).filter(([k]) => test(DEDUCTIONS[k])).map(([, v]) => v));
  const incomeWages = Math.max(0, gross - total((t) => t.incomeTax));
  const payrollWages = Math.max(0, gross - total((t) => t.payrollTax));

  const taxable = Math.max(0, incomeWages - fed.standardDeduction[input.filing]);
  const brackets = bracketBreakdown(taxable, fed.brackets[input.filing]);
  const beforeCredit = sum(brackets.map((b) => b.tax));
  // The credit falls by $50 for each $1,000 (or part) above the threshold.
  const over = Math.max(0, incomeWages - CHILD_CREDIT_PHASEOUT[input.filing]);
  const childCredit = Math.min(beforeCredit, Math.max(0, input.children * fed.childTaxCredit - Math.ceil(over / 1000) * 50));

  const lines = [
    { key: 'federal', label: 'Federal income tax', amount: beforeCredit - childCredit, source: fed.source },
    { key: 'socialSecurity', label: 'Social Security', amount: Math.min(payrollWages, fed.socialSecurityCap) * SOCIAL_SECURITY_RATE },
    { key: 'medicare', label: 'Medicare', amount: payrollWages * MEDICARE_RATE
      + Math.max(0, payrollWages - EXTRA_MEDICARE_WITHHOLDING_START) * EXTRA_MEDICARE_RATE },
  ];
  for (const t of local.incomeTax) {
    const wages = Math.max(0, incomeWages - t.allowance[input.filing] - (t.perDependent ?? 0) * input.children);
    const table = input.filing === 'joint' ? t.brackets.joint : t.brackets.single;
    const tax = taxOn(wages, table);
    lines.push({ key: t.label, label: t.label, amount: t.wholeDollarChecks ? Math.round(tax / periods) * periods : tax, source: t.source });
  }
  for (const p of local.payroll) {
    if (p.exemptOnTemporaryVisa && input.temporaryVisa) continue;
    const amount = Math.min(Math.min(gross, p.wageCap ?? Infinity) * p.rate, p.yearlyMax ?? Infinity);
    lines.push({ key: p.label, label: p.label, amount, source: p.source });
  }
  for (const f of local.flat) {
    // These caps apply week by week or month by month, so a bonus only counts once.
    const weekly = (pay) => Math.min(f.weekly, pay * f.payRate);
    const monthly = (pay) => (pay >= f.minMonthlyPay ? f.monthly : 0);
    const amount = f.weekly ? weekly(input.base / 52) * 51 + weekly(input.base / 52 + bonus)
      : monthly(input.base / 12) * 11 + monthly(input.base / 12 + bonus);
    lines.push({ key: f.label, label: f.label, amount, source: f.source });
  }
  const tax = sum(lines.map((l) => l.amount));
  const deducted = sum(Object.values(deductions));
  return { gross, taxable, brackets, childCredit, lines, tax, deducted, takeHome: gross - tax - deducted };
}

/**
 * Estimates take-home pay. Yearly totals include the bonus; the regular
 * paycheck does not.
 */
export function calculatePaycheck(raw) {
  const input = readInput(raw);
  if (input.nonresident) {
    return { status: 'not_estimated', input,
      reason: 'People taxed as nonresidents, often in their first year in the US, usually cannot use the standard deduction, so this calculator would be wrong for them.' };
  }
  const notes = [];
  const deductions = applyLimits(input, notes);
  const periods = PAY_PERIODS[input.frequency];
  const regular = yearTotals(0, input, deductions);
  if (regular.takeHome < 0) throw new RangeError('The deductions are more than the pay left after tax.');
  const year = input.bonus ? yearTotals(input.bonus, input, deductions) : regular;

  if (input.bonus) notes.push('Employers often withhold flat rates from a bonus, such as 22% federal tax and, in New York State, 11.7%. So more or less may be taken from the bonus itself. The yearly figure spreads the bonus over the normal brackets.');
  if (input.children) notes.push('The child tax credit needs a child under 17 with a Social Security number valid for work.');
  if (input.filing === 'joint') notes.push('This assumes one income. A second job in the household usually means more tax is due.');
  const federalPay = regular.gross - deductions.health - deductions.hsa - deductions.healthFsa
    - deductions.dependentCareFsa - deductions.transit - deductions.parking;
  if (federalPay > Math.min(FEDERAL[input.year].socialSecurityCap, EXTRA_MEDICARE_WITHHOLDING_START)) {
    notes.push('At this pay, Social Security stops partway through the year, so later paychecks are larger. The paycheck shown is the yearly average.');
  }
  for (const l of year.lines) {
    if (l.source && l.source.status !== 'official') {
      notes.push(l.source.note ? `${l.label}: ${l.source.note}`
        : l.source.status === 'carried' ? `${l.label}: carried forward from the last known rate.`
          : `${l.label}: rate reported by a secondary source.`);
    } else if (l.source?.note) notes.push(`${l.label}: ${l.source.note}`);
  }

  const line = (l, n) => ({ key: l.key, label: l.label, amount: cents(l.amount / n), ...(l.source && { source: l.source }) });
  const view = (t, n) => ({
    gross: cents(t.gross / n), tax: cents(t.tax / n), deductions: cents(t.deducted / n), takeHome: cents(t.takeHome / n),
  });
  return {
    status: 'estimated',
    checkedOn: CHECKED_ON,
    year: input.year,
    place: { id: input.place, name: PLACES[input.place].name, county: PLACES[input.place].county },
    frequency: input.frequency,
    childrenEntered: input.children,
    paycheck: { ...view(regular, periods), lines: regular.lines.map((l) => line(l, periods)) },
    monthlyTakeHome: cents(regular.takeHome / 12),
    annual: {
      ...view(year, 1), lines: year.lines.map((l) => line(l, 1)), childTaxCredit: cents(year.childCredit),
      taxRate: year.tax / year.gross,
    },
    federalBrackets: {
      taxable: cents(year.taxable), topRate: year.brackets.at(-1)?.rate ?? 0,
      steps: year.brackets.map((b) => ({ ...b, amount: cents(b.amount), tax: cents(b.tax) })),
    },
    deductions: Object.entries(deductions).filter(([, v]) => v > 0).map(([key, v]) => ({
      key, label: DEDUCTIONS[key].label, annual: cents(v), perPaycheck: cents(v / periods),
      lowersIncomeTax: DEDUCTIONS[key].incomeTax, lowersPayrollTax: DEDUCTIONS[key].payrollTax,
    })),
    notes: [...new Set(notes)],
  };
}

/** What changed between 2026 and 2027 for the same pay. */
export function compareYears(raw) {
  const before = calculatePaycheck({ ...raw, year: 2026 });
  const after = calculatePaycheck({ ...raw, year: 2027 });
  if (after.status !== 'estimated') return after;
  const old = new Map(before.annual.lines.map((l) => [l.key, l.amount]));
  return {
    status: 'estimated', before, after,
    takeHomeChange: cents(after.annual.takeHome - before.annual.takeHome),
    lines: after.annual.lines.map((l) => ({
      label: l.label, before: old.get(l.key) ?? 0, after: l.amount, change: cents(l.amount - (old.get(l.key) ?? 0)),
    })),
  };
}

/** How much of a raise in base pay is kept. */
export function negotiate(raw, extra) {
  const raise = money(extra, 'raise');
  const now = calculatePaycheck(raw);
  if (now.status !== 'estimated') return now;
  const then = calculatePaycheck({ ...raw, base: Number(raw.base) + raise });
  const kept = cents(then.annual.takeHome - now.annual.takeHome);
  return { status: 'estimated', raise, keptPerYear: kept, keptPerMonth: cents(kept / 12), before: now, after: then };
}

/** What the chosen deductions really cost once the tax saving is counted. */
export function deductionEffect(raw) {
  const withThem = calculatePaycheck(raw);
  if (withThem.status !== 'estimated') return withThem;
  const without = calculatePaycheck({ ...raw, deductions: {} });
  return {
    status: 'estimated',
    putAside: withThem.paycheck.deductions,
    taxSaved: cents(without.paycheck.tax - withThem.paycheck.tax),
    takeHomeFalls: cents(without.paycheck.takeHome - withThem.paycheck.takeHome),
  };
}
