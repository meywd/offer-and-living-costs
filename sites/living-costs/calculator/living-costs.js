// Typical household costs from MIT's Living Wage Calculator, dollars per YEAR.
//
// Not covered by this repository's licence. MIT allows up to 10 locations to be used
// directly from its site with credit, and asks people not to scrape it. We use five.
// Do not add more than 10 locations: ask the Living Wage Institute for a licence first.
//
// Copied from the five county pages on 2026-12-29. Each household's costs were added up
// and match MIT's own "required annual income after taxes" to within $2 (rounding).
// MIT's housing figure is only used for that check: the site uses the 2027 HUD rents.
export const LIVING_COST_SOURCE = {
  name: 'Living Wage Calculator, Massachusetts Institute of Technology',
  credit: 'Living wage data sourced from the Living Wage Institute via https://livingwage.mit.edu.',
  url: 'https://livingwage.mit.edu',
  termsUrl: 'https://livingwage.mit.edu/pages/faqs',
  updated: '2026-02-15',
  checkedOn: '2026-12-29',
};

export const LIVING_COST_NOTE = 'These are modest costs in December 2025 prices, for people who cook at home. Eating out, savings, debt payments and holidays are not included. Your own costs may be higher.';

// Lists are for 0, 1, 2 and 3 children. `one` is one adult, `two` is two adults.
// Childcare is for homes where every adult works; MIT counts $0 when one adult is at home.
export const LIVING_COSTS = {
  austin: {
    county: 'Travis County, Texas', url: 'https://livingwage.mit.edu/counties/48453',
    childcare: [0, 12786, 25274, 34455],
    one: {
      groceries: [4159, 6102, 9142, 12168], medical: [3075, 8955, 9103, 9264], transport: [8465, 9796, 12340, 14199],
      phone: [1479, 1479, 1479, 1479], leisure: [2583, 4360, 5749, 6547], household: [4067, 7395, 8083, 8801],
    },
    two: {
      groceries: [7626, 9464, 12173, 14852], medical: [7350, 9882, 10182, 10518], transport: [9796, 12340, 14199, 15896],
      phone: [2053, 2053, 2053, 2053], leisure: [4360, 5749, 6547, 7330], household: [7395, 8279, 8801, 9854],
    },
  },
  seattle: {
    county: 'King County, Washington', url: 'https://livingwage.mit.edu/counties/53033',
    childcare: [0, 23284, 46569, 60031],
    one: {
      groceries: [5234, 7679, 11505, 15312], medical: [3032, 9477, 9629, 9795], transport: [8441, 9769, 12306, 14159],
      phone: [2397, 2397, 2397, 2397], leisure: [3876, 6543, 8629, 9827], household: [4992, 9077, 9923, 10804],
    },
    two: {
      groceries: [9596, 11910, 15319, 18691], medical: [6684, 10434, 10743, 11090], transport: [9769, 12306, 14159, 15852],
      phone: [3020, 3020, 3020, 3020], leisure: [6543, 8629, 9827, 11002], household: [9077, 10163, 10804, 12096],
    },
  },
  raleigh: {
    county: 'Wake County, North Carolina', url: 'https://livingwage.mit.edu/counties/37183',
    childcare: [0, 15007, 26278, 30913],
    one: {
      groceries: [4744, 6959, 10426, 13877], medical: [3354, 9988, 10136, 10297], transport: [8986, 10399, 13099, 15073],
      phone: [1650, 1650, 1650, 1650], leisure: [2583, 4360, 5749, 6547], household: [4067, 7395, 8083, 8801],
    },
    two: {
      groceries: [8697, 10793, 13883, 16938], medical: [8034, 10915, 11215, 11551], transport: [10399, 13099, 15073, 16875],
      phone: [2223, 2223, 2223, 2223], leisure: [4360, 5749, 6547, 7330], household: [7395, 8279, 8801, 9854],
    },
  },
  denver: {
    county: 'Denver County, Colorado', url: 'https://livingwage.mit.edu/counties/08031',
    childcare: [0, 22370, 42207, 49664],
    one: {
      groceries: [4779, 7010, 10503, 13979], medical: [3199, 8272, 8424, 8590], transport: [7116, 8235, 10373, 11936],
      phone: [2281, 2281, 2281, 2281], leisure: [3876, 6543, 8629, 9827], household: [4992, 9077, 9923, 10804],
    },
    two: {
      groceries: [8761, 10873, 13985, 17063], medical: [6731, 9229, 9538, 9885], transport: [8235, 10373, 11936, 13363],
      phone: [2904, 2904, 2904, 2904], leisure: [6543, 8629, 9827, 11002], household: [9077, 10163, 10804, 12096],
    },
  },
  newyork: {
    county: 'New York County (Manhattan), New York', url: 'https://livingwage.mit.edu/counties/36061',
    childcare: [0, 16551, 32026, 42512],
    one: {
      groceries: [7116, 10438, 15640, 20815], medical: [4695, 11168, 11357, 11564], transport: [4710, 5451, 6866, 7901],
      phone: [1627, 1627, 1627, 1627], leisure: [3456, 5834, 7694, 8762], household: [4715, 8573, 9371, 10204],
    },
    two: {
      groceries: [13045, 16190, 20824, 25407], medical: [10176, 12357, 12742, 13173], transport: [5451, 6866, 7901, 8845],
      phone: [2203, 2203, 2203, 2203], leisure: [5834, 7694, 8762, 9810], household: [8573, 9598, 10204, 11424],
    },
  },
};

// Guide only, never added to a budget: average spending on "food away from home" per
// household, dollars per YEAR, all incomes, 2023-2024. Read from the BLS workbooks on
// 2026-12-29. BLS publishes no figure for Austin or Raleigh, so they show the South.
const BLS = 'https://www.bls.gov/cex/tables/geographic/mean/cu-msa-';
const south = { area: 'the South (no city figure is published)', yearly: 3483, people: 2.4, url: `${BLS}south-2-year-average-2023-2024.xlsx` };
export const EATING_OUT_GUIDE = {
  austin: south,
  seattle: { area: 'the Seattle area', yearly: 6041, people: 2.4, url: `${BLS}west-2-year-average-2023-2024.xlsx` },
  raleigh: south,
  denver: { area: 'the Denver area', yearly: 4903, people: 2.5, url: `${BLS}west-2-year-average-2023-2024.xlsx` },
  newyork: { area: 'the New York area', yearly: 4679, people: 2.5, url: `${BLS}northeast-2-year-average-2023-2024.xlsx` },
};
export const EATING_OUT_SOURCE = 'US Bureau of Labor Statistics, Consumer Expenditure Surveys, 2023-2024';
