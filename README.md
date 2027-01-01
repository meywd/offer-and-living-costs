# Offer Check and Living Costs

Two linked open agentic websites for the
[Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com/).
Together they answer one question: **can I live on this job offer?**

> Status: both sites work locally and pass the organiser's Stage 1 check. They are not published yet,
> so the `pages.dev` addresses below do not open.

| Site | What it does |
| --- | --- |
| **Offer Check** (`sites/offer-check`) | Reads a US offer letter, shows what it leaves out, and asks three other sites: [Wage Floor](https://wagefloor.delvir.co/) about the pay, [Counterparty Check](https://foxapis.com/agentic/) about the employer's public records, and Living Costs about the monthly budget. |
| **Living Costs** (`sites/living-costs`) | Works out take-home pay and a monthly budget in five cities, compares up to four offers with moving money, and asks [Ask the House](https://ask-the-house.vercel.app/) about an address. |

## Two ways to ask a partner

1. **Buttons, with no AI key.** After a dialog lists everything that would be sent, the page calls the look-ups the partner shares through its action bridge (`partner-call.js`).
2. **The assistant, with the visitor's own AI key.** It asks the partner's agent network, after the visitor agrees on a card for each partner.

Nothing is loaded from a partner, or sent to one, before the visitor agrees. If a partner does not
answer, the page says "Not checked".

## Call our sites

Any site may use these. They are read-only and see nothing a visitor typed on our pages.

| Network URL | Shared look-ups |
| --- | --- |
| `https://us-living-costs.pages.dev/living_costs` | `get_take_home_pay`, `get_monthly_living_costs`, `get_monthly_budget` |
| `https://us-offer-check.pages.dev/offer_check` | `check_letter_text` |

## Run it

Node 22 or later, nothing to install. `npm start` serves Offer Check at http://127.0.0.1:8137/ and
Living Costs at http://localhost:8138/, each on its own origin. Offer Check then asks the local
Living Costs. `npm test` runs the tests.

## Folders

- `sites/`: the two websites, each published on its own origin
- `sites/living-costs/calculator/`: paycheck and budget calculators, with each figure's source
- `sites/living-costs/page-state.js`, `sites/offer-check/offer-state.js`: each page's rules,
  shared by the form, the assistant and the tests
- `sites/offer-check/letter.js`: reads an offer letter with fixed rules, no AI
- `sites/*/runtime/`: the browser agent runtime from
  [agentic-web](https://github.com/cognizant-ai-labs/agentic-web) (Apache 2.0), unchanged
- `sites/*/*.hocon`: the agent networks
- `scripts/serve.mjs`: the local server

## Rebuild the agent files

After changing a `.hocon` file or a manifest, run this from a clone of agentic-web. It writes the
`.network.json`, `agent-mcp.json`, `.well-known/` and `bridge/` files.

```shell
node skills/agentify-website/scripts/build_network.mjs <site>/<network>.hocon --manifest <site>/agent-manifest.json
```

## Principles

- Ordinary tested code does the calculations. The AI only explains them.
- Every rate shows its source and date.
- Anything that could not be checked says "not checked" or "not estimated".
- Results are estimates, not tax, legal or immigration advice.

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

The look of both sites started from a design made with Juice. Fonts: Tinos, Roboto and Roboto
Mono, under the SIL Open Font License (`sites/living-costs/fonts/OFL.txt`).

## Licence

[Apache License 2.0](LICENSE)
