// The sites this page can ask, one for each check.
export const PARTNERS = {
  pay: {
    name: 'Wage Floor', page: 'https://wagefloor.delvir.co/', bridge: 'https://wagefloor.delvir.co/bridge/action-bridge.html',
    why: 'It finds the official US wage levels for this job in this place.',
  },
  employer: {
    name: 'Counterparty Check', page: 'https://foxapis.com/agentic/', bridge: 'https://foxapis.com/agentic/bridge/action-bridge.html',
    why: 'It finds public company filings and state layoff notices. Most searches use one of your free daily checks there.',
  },
  budget: {
    name: 'Living Costs', page: 'https://us-living-costs.pages.dev/', bridge: 'https://us-living-costs.pages.dev/bridge/action-bridge.html',
    why: 'It works out your tax and typical living costs, and what is left each month.',
  },
};
