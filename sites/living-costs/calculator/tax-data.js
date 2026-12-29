// Tax and payroll figures for 2026 and 2027. Every block names its source.
// `status`: "official" = read in the government document named;
//           "secondary" = reported by a payroll or tax publisher;
//           "carried" = no figure for this year found, so the last known one is used.
// Brackets are [starts at, rate], in dollars of taxable income per year. New York
// State and City add a third value: the state's own printed tax at that point, which differs by
// a few dollars from adding up the steps.

export const CHECKED_ON = '2026-12-29';

const src = (name, url, status = 'official', note) => ({ name, url, status, ...(note && { note }) });

const IRS_2026 = src('IRS Rev. Proc. 2025-32', 'https://www.irs.gov/pub/irs-drop/rp-25-32.pdf');
const IRS_2027 = src('IRS Rev. Proc. 2026-35', 'https://www.irs.gov/pub/irs-drop/rp-26-35.pdf');

const RATES = [0.10, 0.12, 0.22, 0.24, 0.32, 0.35, 0.37];
const federal = (...starts) => [0, ...starts].map((start, i) => [start, RATES[i]]);

export const FEDERAL = {
  2026: {
    source: IRS_2026,
    standardDeduction: { single: 16100, joint: 32200, separate: 16100, head: 24150 },
    brackets: {
      single: federal(12400, 50400, 105700, 201775, 256225, 640600),
      joint: federal(24800, 100800, 211400, 403550, 512450, 768700),
      separate: federal(12400, 50400, 105700, 201775, 256225, 384350),
      head: federal(17700, 67450, 105700, 201750, 256200, 640600),
    },
    childTaxCredit: 2200,
    socialSecurityCap: 184500,
    limits: { retirement: 24500, catchUp50: 8000, catchUp60: 11250, hsaCatchUp55: 1000, hsaSelf: 4400, hsaFamily: 8750, healthFsa: 3400, dependentCareFsa: 7500, transitMonthly: 340 },
  },
  2027: {
    source: IRS_2027,
    standardDeduction: { single: 16600, joint: 33200, separate: 16600, head: 24925 },
    brackets: {
      single: federal(12800, 52025, 109125, 208325, 264550, 661375),
      joint: federal(25600, 104050, 218250, 416650, 529100, 793650),
      separate: federal(12800, 52025, 109125, 208325, 264550, 396825),
      head: federal(18250, 69650, 109100, 208300, 264550, 661350),
    },
    childTaxCredit: 2300,
    socialSecurityCap: 192300,
    limits: { retirement: 25500, catchUp50: 8500, catchUp60: 11750, hsaCatchUp55: 1000, hsaSelf: 4500, hsaFamily: 9000, healthFsa: 3500, dependentCareFsa: 7500, transitMonthly: 350 },
  },
};

// The same in both years.
export const SOCIAL_SECURITY_RATE = 0.062;
export const MEDICARE_RATE = 0.0145;
export const EXTRA_MEDICARE_RATE = 0.009;
export const EXTRA_MEDICARE_WITHHOLDING_START = 200000;
export const CHILD_CREDIT_PHASEOUT = { single: 200000, joint: 400000, separate: 200000, head: 200000 };

const NY_STARTS_SINGLE = [0, 8500, 11700, 13900, 80650, 96800, 107650, 157650, 215400, 265400];
const NY_STARTS_JOINT = [0, 8500, 11700, 13900, 80650, 96800, 107650, 157650, 211550, 323200, 373200, 1077550];
const table = (starts, rates, base) => starts.map((s, i) => [s, rates[i], base[i]]);

const NYC_BRACKETS = [[0, 0.0205, 0], [8000, 0.028, 164], [8700, 0.0325, 184], [15000, 0.0395, 388], [25000, 0.0415, 783], [60000, 0.0425, 2236]];
const nyc = (source) => ({
  label: 'New York City resident tax',
  source,
  allowance: { single: 5000, joint: 5500, separate: 5000, head: 5000 },
  perDependent: 1000,
  brackets: { single: NYC_BRACKETS, joint: NYC_BRACKETS },
});

const flat = (rate) => ({ single: [[0, rate]], joint: [[0, rate]] });
const NC_ALLOWANCE = { single: 12750, joint: 12750, separate: 12750, head: 19125 };
const DENVER = {
  label: 'Denver occupational tax', monthly: 5.75, minMonthlyPay: 500,
};
const DENVER_URL = 'https://denvergov.org/Government/Agencies-Departments-Offices/Agencies-Departments-Offices-Directory/Department-of-Finance/Our-Divisions/Treasury/Business-Tax-Information/Business-Tax-FAQ';

// State and city figures follow each state's *withholding* method, because this
// calculator estimates what reaches the bank account on payday.
// incomeTax: { label, allowance, perDependent?, brackets }
// payroll: percentage premiums paid by the employee; flat: fixed amounts.
export const PLACES = {
  austin: {
    name: 'Austin, TX', county: 'Travis County', state: 'TX',
    2026: { incomeTax: [], payroll: [], flat: [] },
    2027: { incomeTax: [], payroll: [], flat: [] },
  },
  seattle: {
    name: 'Seattle, WA', county: 'King County', state: 'WA',
    2026: {
      incomeTax: [], flat: [],
      payroll: [
        { label: 'WA Paid Family and Medical Leave', rate: 0.0113 * 0.7143, wageCap: 184500,
          source: src('Washington ESD', 'https://esd.wa.gov/about-us/news-release/2025/paid-family-medical-leave-premium-rate-increases-113-2026') },
        { label: 'WA Cares', rate: 0.0058, exemptOnTemporaryVisa: true,
          source: src('WA Cares Fund', 'https://wacaresfund.wa.gov/') },
      ],
    },
    2027: {
      incomeTax: [], flat: [],
      payroll: [
        { label: 'WA Paid Family and Medical Leave', rate: 0.012 * 0.707, wageCap: 192300,
          source: src('Washington Paid Leave', 'https://paidleave.wa.gov/updates') },
        { label: 'WA Cares', rate: 0.0058, exemptOnTemporaryVisa: true,
          source: src('WA Cares Fund', 'https://wacaresfund.wa.gov/', 'carried', 'No change to the 0.58% rate was found for 2027.') },
      ],
    },
  },
  raleigh: {
    name: 'Raleigh, NC', county: 'Wake County', state: 'NC',
    2026: {
      payroll: [], flat: [],
      incomeTax: [{ label: 'North Carolina income tax', allowance: NC_ALLOWANCE, wholeDollarChecks: true, brackets: flat(0.0409),
        source: src('USDA National Finance Center bulletin', 'https://help.nfc.usda.gov/bulletins/2026/1767633224.htm') }],
    },
    2027: {
      payroll: [], flat: [],
      incomeTax: [{ label: 'North Carolina income tax', allowance: NC_ALLOWANCE, wholeDollarChecks: true, brackets: flat(0.0359),
        source: src('NCDOR NC-30 (2027)', 'https://www.ncdor.gov/income-tax-withholding-tables-and-instructions-employers/open') }],
    },
  },
  denver: {
    name: 'Denver, CO', county: 'Denver County', state: 'CO',
    2026: {
      incomeTax: [{ label: 'Colorado income tax', brackets: flat(0.044),
        allowance: { single: 5500, joint: 11000, separate: 5500, head: 5500 },
        source: src('Colorado DR 1098 (2026)', 'https://tax.colorado.gov/DR1098') }],
      payroll: [{ label: 'Colorado FAMLI', rate: 0.0044, wageCap: 184500,
        source: src('EY 2026 paid leave rates', 'https://taxnews.ey.com/news/2026-0131-2026-state-disability-paid-family-and-medical-leave-and-long-term-care-insurance-wage-base-and-rates', 'secondary') }],
      flat: [{ ...DENVER, source: src('City of Denver', DENVER_URL) }],
    },
    2027: {
      incomeTax: [{ label: 'Colorado income tax',
        allowance: { single: 5500, joint: 11000, separate: 5500, head: 8500 },
        brackets: (() => {
          const b = [[0, 0.037], [25000, 0.042], [100000, 0.044], [500000, 0.074], [750000, 0.079], [1000000, 0.084]];
          return { single: b, joint: b };
        })(),
        source: src('Colorado DR 1098 (2027)', 'https://tax.colorado.gov/sites/default/files/2026-11/DR_1098_2027.pdf', 'official',
          'A lawsuit against the new brackets was reported undecided in December 2026.') }],
      payroll: [{ label: 'Colorado FAMLI', rate: 0.0043, wageCap: 192300,
        source: src('Prudential 2027 update', 'https://www.prudential.com/legislative-monitor-issue/CO-2027', 'secondary') }],
      flat: [{ ...DENVER, source: src('City of Denver', DENVER_URL, 'carried', 'No 2027 change was found.') }],
    },
  },
  newyork: {
    name: 'New York, NY', county: 'New York County', state: 'NY',
    2026: {
      incomeTax: [
        { label: 'New York State income tax', perDependent: 1000,
          allowance: { single: 7400, joint: 7950, separate: 7400, head: 7400 },
          brackets: {
            single: table(NY_STARTS_SINGLE, [0.039, 0.044, 0.0515, 0.054, 0.059, 0.0703, 0.0753, 0.064, 0.1144, 0.0735],
              [0, 332, 472, 586, 4190, 5143, 5906, 9673, 13369, 19091]),
            joint: table(NY_STARTS_JOINT, [0.039, 0.044, 0.0515, 0.054, 0.059, 0.0657, 0.0707, 0.0801, 0.064, 0.1349, 0.0735, 0.0765],
              [0, 332, 472, 586, 4190, 5143, 5855, 9388, 13708, 20854, 27600, 79369]),
          },
          source: src('NYS-50-T-NYS (1/26)', 'https://www.tax.ny.gov/pdf/publications/withholding/nys50_t_nys.pdf') },
        nyc(src('NYS-50-T-NYC (1/26)', 'https://www.tax.ny.gov/pdf/publications/withholding/nys50_t_nyc.pdf')),
      ],
      payroll: [{ label: 'NY Paid Family Leave', rate: 0.00432, yearlyMax: 411.91,
        source: src('EY 2026 paid leave rates', 'https://taxnews.ey.com/news/2026-0131-2026-state-disability-paid-family-and-medical-leave-and-long-term-care-insurance-wage-base-and-rates', 'secondary') }],
      flat: [{ label: 'NY disability insurance', weekly: 0.60, payRate: 0.005,
        source: src('NY Workers\' Compensation Board', 'https://www.wcb.ny.gov/content/main/DisabilityBenefits/employee-disability-benefits.jsp', 'carried', 'Employers may charge this or pay it themselves; no change was found for 2027.') }],
    },
    2027: {
      incomeTax: [
        { label: 'New York State income tax', perDependent: 1000,
          allowance: { single: 7400, joint: 7950, separate: 7400, head: 7400 },
          brackets: {
            single: table(NY_STARTS_SINGLE, [0.038, 0.043, 0.0505, 0.053, 0.058, 0.0694, 0.0744, 0.063, 0.1187, 0.0735],
              [0, 323, 461, 572, 4109, 5046, 5799, 9517, 13155, 19091]),
            joint: table(NY_STARTS_JOINT, [0.038, 0.043, 0.0505, 0.053, 0.058, 0.0647, 0.0697, 0.0792, 0.063, 0.1414, 0.0735, 0.0765],
              [0, 323, 461, 572, 4109, 5046, 5748, 9231, 13497, 20531, 27599, 79369]),
          },
          source: src('NYS-50-T-NYS (1/27)', 'https://www.tax.ny.gov/forms/publications/2027/wt/nys50-t-nys-127.htm') },
        nyc(src('NYS-50-T-NYC (1/27)', 'https://www.tax.ny.gov/forms/publications/2027/wt/nys50-t-nyc-127.htm')),
      ],
      payroll: [{ label: 'NY Paid Family Leave', rate: 0.00452, yearlyMax: 451.81,
        source: src('NY Workers\' Compensation Board', 'https://www.wcb.ny.gov/content/main/PressRe/paid-family-leave-2027.jsp') }],
      flat: [{ label: 'NY disability insurance', weekly: 0.60, payRate: 0.005,
        source: src('NY Workers\' Compensation Board', 'https://www.wcb.ny.gov/content/main/DisabilityBenefits/employee-disability-benefits.jsp', 'carried', 'Employers may charge this or pay it themselves; no change was found for 2027.') }],
    },
  },
};
