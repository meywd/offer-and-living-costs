// HUD Fair Market Rents for fiscal year 2027 (October 2026 to September 2027).
// Dollars per month, for studio, 1, 2, 3 and 4 bedrooms.
//
// How these were checked on 2026-12-29: HUD's own site refuses automated downloads, so
// the figures come from StartBusinessByState.com's county file (CC BY 4.0). That file's
// 2026 columns match HUD's own published 2026 data for all five areas. Its 2027
// two-bedroom figures also match PropMetrics for all five counties.
export const RENT_SOURCE = {
  name: 'HUD Fair Market Rents, fiscal year 2027',
  url: 'https://www.huduser.gov/portal/datasets/fmr.html',
  copiedFrom: 'StartBusinessByState.com (CC BY 4.0)',
  copyUrl: 'https://startbusinessbystate.com/fair-market-rent-2027-by-state/',
  status: 'secondary',
  checkedOn: '2026-12-29',
};

export const RENT_NOTE = 'This is a modest rent with basic utilities, averaged over the whole metro area: about 40% of recently rented homes cost less. Central areas often cost much more, so check real listings.';

export const RENTS = {
  austin: { area: 'Austin-Round Rock-San Marcos, TX', monthly: [1447, 1530, 1817, 2292, 2689] },
  seattle: { area: 'Seattle-Bellevue, WA', monthly: [2091, 2180, 2549, 3324, 3954] },
  raleigh: { area: 'Raleigh-Cary, NC', monthly: [1489, 1552, 1689, 2103, 2823] },
  denver: { area: 'Denver-Aurora-Centennial, CO', monthly: [1751, 1831, 2169, 2846, 3183] },
  newyork: { area: 'New York, NY', monthly: [2593, 2729, 2971, 3760, 4121] },
};
