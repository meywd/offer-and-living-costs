# Offer Check and Living Costs

Two linked open agentic websites for the
[Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com/).
Together they answer one question: **can I live on this job offer?**

> Status: in development. The Living Costs page works. Its assistant and the Offer Check
> site are next. Neither site is published yet.

| Site | What it will do |
| --- | --- |
| **Offer Check** (`sites/offer-check`) | Reviews a US job offer. After the visitor agrees, it asks Wage Floor about the pay, Counterparty Check about the employer's public records, and Living Costs about the monthly budget. |
| **Living Costs** (`sites/living-costs`) | Estimates take-home pay and a monthly budget: paycheck calculator, deductions, federal tax brackets, 2026 and 2027 tax changes, rent, typical living costs, a five-city comparison, and job offers in different cities compared with relocation money. After the visitor agrees, it will ask [Ask the House](https://ask-the-house.vercel.app/) about noise, air, heat, flooding and night-time safety at an address. |

## Folders

- `sites/`: the two websites, each published on its own origin
- `sites/living-costs/calculator/`: paycheck and budget calculators, with 2026 and 2027
  taxes, 2027 rents and typical living costs, each with its source
- `sites/living-costs/page-state.js`: the page's rules, shared by the form and the assistant
- `tests/`: automated tests

## Principles

- Ordinary tested code does the calculations. The AI only explains them.
- Every rate shows its source and date.
- Anything that could not be checked says "not checked" or "not estimated".
- Results are estimates, not tax, legal or immigration advice.

## Tests

Node 22 or later, nothing to install: `npm test`

## Data credits

Rents are HUD Fair Market Rents, copied from
[StartBusinessByState.com](https://startbusinessbystate.com/fair-market-rent-2027-by-state/)
(CC BY 4.0). `rents.js` says how they were checked. Tax sources are listed in `tax-data.js`.

Typical living costs: living wage data sourced from the Living Wage Institute via
https://livingwage.mit.edu, accessed on 2026-12-29. **These figures (`living-costs.js`) are
not covered by this repository's licence.** MIT allows up to 10 locations with credit; for
more, ask the Living Wage Institute.

The eating-out guide is from the US Bureau of Labor Statistics Consumer Expenditure Surveys,
2023-2024.

## Design credits

The Living Costs look started from a design made with Juice. Fonts: Tinos, Roboto and Roboto
Mono, under the SIL Open Font License (`sites/living-costs/fonts/OFL.txt`).

## Licence

[Apache License 2.0](LICENSE)
