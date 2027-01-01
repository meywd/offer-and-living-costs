// Draws the page from PageState. All the rules are in page-state.js and calculator/.
import { COSTS, DEDUCTIONS, FILING, HOUSEHOLDS, MAX_OTHER_OFFERS, PageState, PAY_PERIODS, PLACES } from './page-state.js';
import { EATING_OUT_SOURCE, LIVING_COST_SOURCE } from './calculator/living-costs.js';
import { RELOCATION_SOURCE } from './calculator/offers.js';
import { FEDERAL } from './calculator/tax-data.js';
import { askConsent, PartnerVisit } from './partner-call.js';
import { PARTNERS } from './partners.js';
import { checkPlace, findAddress } from './address-check.js';

const $ = (id) => document.getElementById(id);
const usd = (n, digits = 0) => `${n < 0 && Math.abs(n) >= 0.5 / 10 ** digits ? '-' : ''}$${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
const plainNumber = (n) => (n === null || n === undefined ? '' : n.toLocaleString('en-US', { maximumFractionDigits: 2 }));
const percent = (n, digits = 0) => `${(n * 100).toFixed(digits)}%`;
const share = (amount, whole) => `${Number(((amount / whole) * 100).toFixed(2))}%`;
const cityOf = (place) => PLACES[place].name.split(',')[0];
const FREQUENCY = { weekly: 'Every week', biweekly: 'Every two weeks', semimonthly: 'Twice a month', monthly: 'Every month' };

/** Builds an element. Text always goes in as text, never as HTML. */
function h(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes)) {
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key === 'style') node.style.cssText = value;
    else if (value !== null && value !== undefined && value !== false) node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

const SEGMENTS = [
  ['Rent', 'rent', ['rent']], ['Groceries', 'groceries', ['groceries']], ['Eating out', 'eating', ['eatingOut']],
  ['Childcare', 'childcare', ['childcare']], ['Transport', 'transport', ['transport']],
  ['Other costs', 'other', ['medical', 'phone', 'leisure', 'household', 'extra']],
];
const segmentsFor = (amounts) => SEGMENTS.map(([label, color, keys]) => ({ label, color, amount: keys.reduce((a, k) => a + (amounts[k] ?? 0), 0) })).filter((s) => s.amount > 0);
function drawBar(track, amounts, takeHome, scale) {
  const segments = segmentsFor(amounts);
  const total = segments.reduce((a, s) => a + s.amount, 0);
  if (takeHome > total) segments.push({ color: 'left', amount: takeHome - total });
  const width = scale ?? Math.max(total, takeHome);
  track.replaceChildren(...segments.map((s) => h('span', { class: `bar-seg seg-${s.color}`, style: `width:${(s.amount / width) * 100}%` })));
  // When costs are more than the pay, mark where the pay runs out.
  if (total > takeHome) track.append(h('span', { class: 'bar-limit', style: `left:${(takeHome / width) * 100}%` }));
}
const swatch = (color) => h('span', { class: `legend-swatch seg-${color}`, 'aria-hidden': 'true' });
const table = (caption, head, rows) => h('table', {}, h('caption', {}, caption),
  h('thead', {}, h('tr', {}, ...head.map((c) => h('th', { scope: 'col' }, c)))),
  h('tbody', {}, ...rows.map(({ cells, strong }) => h('tr', { class: strong ? 'is-total' : null }, h('th', { scope: 'row' }, cells[0]), ...cells.slice(1).map((c) => h('td', {}, c))))));

export class App {
  static page = new PageState();
  static #bindings = []; // [element, how to read its value from the state]
  static #cardIds = '';
  static #addressCheck = null;

  static start() {
    const { page } = App;
    const options = (select, entries) => select.append(...entries.map(([value, label]) => h('option', { value }, label)));
    options($('place'), Object.entries(PLACES).map(([id, p]) => [id, p.name]));
    options($('household'), Object.entries(HOUSEHOLDS));
    options($('children'), Array.from({ length: 7 }, (_, n) => [n, String(n)]));
    options($('bedrooms'), [['', 'Typical'], [0, 'Studio'], [1, '1'], [2, '2'], [3, '3'], [4, '4']]);
    options($('filing'), Object.entries(FILING));
    options($('frequency'), Object.keys(PAY_PERIODS).map((key) => [key, FREQUENCY[key]]));

    for (const id of ['base', 'place', 'household', 'children', 'bedrooms', 'filing', 'age', 'nonresident', 'temporaryVisa', 'familyHsa', 'frequency']) {
      const isMoney = id === 'base';
      App.bind($(id), () => (isMoney ? plainNumber(page.input.base) : page.input[id]), (value) => page.update({ [id]: value }), $(id === 'familyHsa' ? 'deductions-error' : 'form-error'));
    }
    for (const button of document.querySelectorAll('.year-chip')) button.addEventListener('click', () => page.update({ year: Number(button.dataset.year) }));
    $('offer-form').addEventListener('submit', (event) => event.preventDefault());
    $('add-offer').addEventListener('click', () => {
      const result = page.addOffer();
      $('offers-error').textContent = result.ok ? '' : result.reason;
      if (result.ok) $(`${result.id}-place`).focus();
    });
    App.buildLedger();
    App.buildDeductions();
    $('address-form').addEventListener('submit', (event) => { event.preventDefault(); App.checkAddress($('address-input').value); });
    page.onChange(App.render);
    App.render();
  }

  /** What the assistant reads: the page's numbers, the last address check and partner links. */
  static getState() {
    return { ...App.page.getState(), addressCheck: App.#addressCheck, partners: Object.values(PARTNERS).map(({ name, page }) => ({ name, link: page })) };
  }

  /** Asks Ask the House about an address, after the visitor agrees. */
  static async checkAddress(address) {
    const status = $('address-status');
    const box = $('address-result');
    const query = address.trim();
    if (query.length < 3) { status.textContent = 'Enter a street and city first.'; $('address-input').focus(); return; }
    const { house } = PARTNERS;
    if (!await askConsent([{ partner: house, why: 'It looks up the address and measures what is around it, using public map and weather services.', sends: [`The address: ${query}`] }])) {
      status.textContent = 'Nothing was sent.';
      return;
    }
    $('address-go').disabled = true;
    box.replaceChildren();
    const visit = new PartnerVisit(house);
    const finish = () => { visit.close(); $('address-go').disabled = false; };
    status.textContent = 'Looking up the address…';
    const found = await findAddress(visit, query);
    if (!found.ok) { status.textContent = found.reason; finish(); return; }
    const measure = async (place) => {
      status.textContent = 'Checking noise, night-time, flooding, air and heat…';
      box.replaceChildren();
      App.#addressCheck = await checkPlace(visit, place);
      App.renderAddress();
      finish();
    };
    if (found.places.length === 1) { await measure(found.places[0]); return; }
    status.textContent = 'Which one do you mean?';
    box.replaceChildren(h('ul', { class: 'choices' }, ...found.places.map((p) => h('li', {}, h('button', { type: 'button', class: 'choice', onclick: () => measure(p) }, p.label)))));
    $('address-go').disabled = false;
  }
  static renderAddress() {
    const { place, senses } = App.#addressCheck;
    $('address-status').textContent = senses.every((s) => s.level === 'unknown') ? 'Ask the House could not check this address just now.' : `What Ask the House found around ${place}`;
    $('address-result').replaceChildren(h('ul', { class: 'sense-list' }, ...senses.map((s) => h('li', { class: `sense is-${s.level}` },
      h('h3', {}, s.label), h('p', { class: 'sense-verdict' }, s.verdict),
      ...s.facts.map((f) => h('p', {}, f)),
      s.ask.length ? h('p', { class: 'sense-ask' }, h('b', {}, 'Ask the landlord: '), s.ask.join(' ')) : null,
      s.limits.length ? h('p', { class: 'hint' }, s.limits.join(' ')) : null))),
    h('p', { class: 'hint' }, 'From ', h('a', { href: PARTNERS.house.page }, 'Ask the House'), `. Sources: ${[...new Set(senses.flatMap((s) => s.sources))].join('; ')}.`));
  }

  /** Connects a control to the state. A refusal shows its reason and keeps the last good answer. */
  static bind(control, read, write, errorBox) {
    App.#bindings.push([control, read]);
    const isCheck = control.type === 'checkbox';
    control.addEventListener(control.tagName === 'SELECT' || isCheck ? 'change' : 'input', () => {
      const result = write(isCheck ? control.checked : control.value);
      control.toggleAttribute('aria-invalid', false);
      if (!result.ok) control.setAttribute('aria-invalid', 'true');
      errorBox.textContent = result.ok ? '' : `${result.reason} The answer below still uses your last number.`;
    });
    control.addEventListener('blur', () => {
      // Put back the number in use, so the page never shows one the answer ignores.
      if (control.getAttribute('aria-invalid') === 'true') { control.removeAttribute('aria-invalid'); errorBox.textContent = ''; }
      App.sync(control, read, true);
    });
  }
  static sync(control, read, force = false) {
    if (!force && control === document.activeElement && control.tagName === 'INPUT' && control.type !== 'checkbox') return;
    const value = read();
    if (control.type === 'checkbox') control.checked = Boolean(value);
    else control.value = value ?? '';
  }

  static buildLedger() {
    const { page } = App;
    for (const [key, label] of Object.entries(COSTS)) {
      const input = h('input', { id: `cost-${key}`, class: 'ledger-input', inputmode: 'decimal', autocomplete: 'off', 'aria-describedby': `hint-${key} badge-${key}` });
      const undo = h('button', { type: 'button', class: 'ledger-reset', id: `reset-${key}`, 'aria-label': `Undo my number for ${label}`, onclick: () => { page.setCost(key, null); input.focus(); } }, 'Undo');
      $('ledger').append(h('div', { class: 'ledger-row', id: `row-${key}` },
        h('div', {}, h('label', { class: 'ledger-name', for: input.id }, label), h('div', { class: 'ledger-hint', id: `hint-${key}` })),
        h('div', { class: 'ledger-input-wrap' }, h('span', { class: 'ledger-dollar', 'aria-hidden': 'true' }, '$'), input),
        h('div', { class: 'ledger-badge-col' }, h('span', { class: 'badge', id: `badge-${key}` })), undo));
      App.bind(input, () => {
        const amount = page.results().budget?.lines.find((l) => l.key === key).amount;
        return amount === null || amount === undefined ? '' : plainNumber(page.input.costs[key] ?? Math.round(amount));
      }, (value) => page.setCost(key, value), $('costs-error'));
    }
    $('ledger').append(h('div', { class: 'ledger-row src-total' }, h('div', { class: 'ledger-name' }, 'Total each month'), h('div', { class: 'ledger-static-val', id: 'costs-total' })));
  }

  static buildDeductions() {
    const { page } = App;
    for (const [key, { label }] of Object.entries(DEDUCTIONS)) {
      const input = h('input', { id: `ded-${key}`, class: 'ded-input', inputmode: 'decimal', autocomplete: 'off', placeholder: '0' });
      $(['retirement', 'health', 'hsa'].includes(key) ? 'deductions' : 'more-deductions')
        .append(h('div', { class: 'pay-row' }, h('label', { for: input.id }, label), h('span', { class: 'ded-wrap' }, h('span', { 'aria-hidden': 'true' }, '$'), input)));
      App.bind(input, () => plainNumber(page.input.deductions[key]), (value) => page.setDeduction(key, value), $('deductions-error'));
    }
  }

  static offerCard(id, number) {
    const { page } = App;
    const read = () => { const { place, base, main, others } = page.input; return id === 'main' ? { ...main, place, base } : others.find((o) => o.id === id) ?? {}; };
    const field = (key, label, hint) => {
      const input = h('input', { id: `${id}-${key}`, class: 'mono-input', inputmode: 'decimal', autocomplete: 'off', placeholder: '0', 'aria-describedby': hint ? `${id}-${key}-hint` : null });
      App.bind(input, () => plainNumber(read()[key]), (value) => page.updateOffer(id, { [key]: value }), $('offers-error'));
      return h('div', { class: 'card-field' }, h('label', { for: input.id }, label), h('div', { class: 'field-wrap' }, h('span', { class: 'field-prefix', 'aria-hidden': 'true' }, '$'), input), hint && h('p', { class: 'hint', id: `${id}-${key}-hint` }, hint));
    };
    const place = h('select', { id: `${id}-place` }, ...Object.entries(PLACES).map(([value, p]) => h('option', { value }, p.name)));
    App.bind(place, () => read().place, (value) => page.updateOffer(id, { place: value }), $('offers-error'));
    const taxPaid = h('input', { type: 'checkbox', id: `${id}-tax` });
    App.bind(taxPaid, () => read().relocationTaxPaid, (value) => page.updateOffer(id, { relocationTaxPaid: value }), $('offers-error'));
    const title = `Offer ${number}`;
    return h('fieldset', { class: 'offer-card' }, h('legend', {}, title),
      id !== 'main' && h('button', { type: 'button', class: 'card-remove', 'aria-label': `Remove ${title}`, onclick: () => { page.removeOffer(id); $('add-offer').focus(); } }, 'Remove'),
      h('div', { class: 'card-field' }, h('label', { for: place.id }, 'City'), h('div', { class: 'field-wrap' }, place)),
      field('base', 'Yearly pay, before tax'), field('bonus', 'Bonus each year'), field('signOn', 'Sign-on bonus, paid once'),
      field('relocation', 'Money to help you move'),
      h('label', { class: 'check' }, taxPaid, h('span', {}, 'The employer also pays the tax on it')),
      field('movingCosts', 'What moving will cost you', 'Movers, travel and deposits. Enter 0 if you are not moving.'));
  }

  static render() {
    const { page } = App;
    const { input } = page;
    const result = page.results();
    const estimated = result.status === 'estimated';

    const ids = ['main', ...input.others.map((o) => o.id)];
    if (ids.join() !== App.#cardIds) {
      App.#cardIds = ids.join();
      App.#bindings = App.#bindings.filter(([control]) => !$('offer-cards').contains(control));
      $('offer-cards').replaceChildren(...ids.map((id, i) => App.offerCard(id, i + 1)));
    }
    $('add-offer').hidden = input.others.length >= MAX_OTHER_OFFERS;
    for (const [control, read] of App.#bindings) App.sync(control, read);
    for (const button of document.querySelectorAll('.year-chip')) {
      const active = Number(button.dataset.year) === input.year;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', active);
    }
    for (const id of ['answer-detail', 'offers', 'cities', 'costs', 'paycheck']) $(id).hidden = !estimated;
    if (!estimated) {
      $('answer').replaceChildren("We can't estimate this one.");
      $('answer-missing').textContent = result.reason;
      return;
    }
    App.renderAnswer(input, result);
    App.renderOffers(input, result);
    App.renderCities(input, result);
    App.renderCosts(input, result);
    App.renderPaycheck(input, result);
    App.renderSources(result);
  }

  static renderAnswer(input, { budget, filing, cities }) {
    const short = Math.round(budget.left) < 0;
    const amount = h('span', { class: `answer-amount${short ? ' is-negative' : ''}` }, usd(Math.abs(budget.left)));
    $('answer').replaceChildren(`In ${cityOf(input.place)}, you'd ${short ? 'be about ' : 'have about '}`, amount, short ? ' short each month' : ' left each month',
      budget.missing.some((m) => m !== COSTS.eatingOut) ? ', before the costs listed below that we have no figures for.' : '.');
    $('answer-missing').textContent = budget.missing.length ? `Not included yet: ${budget.missing.map((m) => m.toLowerCase()).join(', ')}.` : '';
    const cover = cities.find((c) => c.place === input.place).payToCover;
    $('answer-sub').replaceChildren('Your pay after tax is ', h('b', {}, usd(budget.takeHome)), ' a month. Your costs are ', h('b', {}, usd(budget.total)), '.', cover ? ` You'd need about ${usd(cover)} a year to cover them.` : '');
    const amounts = Object.fromEntries(budget.lines.map((l) => [l.key, l.amount]));
    drawBar($('answer-bar'), amounts, budget.takeHome);
    const items = segmentsFor(amounts);
    items.push(short ? null : { label: 'Left over', color: 'left', amount: budget.left });
    $('answer-legend').replaceChildren(...items.filter(Boolean).map((s) => h('li', { class: 'legend-item' }, swatch(s.color), `${s.label} `, h('span', { class: 'legend-val' }, usd(s.amount)))));
    $('filing-used').textContent = input.filing === 'auto' ? `We're using: ${FILING[filing].toLowerCase()}.` : '';
  }

  static renderOffers(input, { offers }) {
    const box = $('offers-result');
    if (!offers) {
      box.replaceChildren(input.others.length ? h('p', { class: 'notice' }, 'Enter the yearly pay for the new offer to see the comparison.') : '');
      return;
    }
    const list = offers.offers;
    const names = list.map((o) => `Offer ${ids(o) + 1}: ${o.city.split(',')[0]}`);
    function ids(o) { return ['main', ...input.others.map((x) => x.id)].indexOf(o.id); }
    const [first, later] = [offers.bestFirstYear, offers.bestLaterYears];
    const lead = list[first].firstYear < 0 && list[later].everyYear < 0
      ? `None of these offers covers the costs below. ${names[first]} comes closest: about ${usd(-list[first].firstYear)} short in the first year.`
      : first === later
      ? `${names[first]} leaves you the most: ${usd(list[first].firstYear)} in the first year, and ${usd(list[first].everyYear)} each year after that.`
      : `${names[first]} leaves you the most in the first year. ${names[later]} is better after that, and catches up in about ${offers.catchUpMonths} months.`;
    const row = (label, pick, strong) => ({ strong, cells: [label, ...list.map((o) => pick(o))] });
    const some = (pick) => list.some((o) => pick(o));
    const rows = [
      row('Take-home pay each month', (o) => usd(o.budget.takeHome)),
      row('Living costs each month', (o) => usd(o.budget.total)),
      row('Left each month', (o) => usd(o.monthlyLeft), true),
      some((o) => o.bonusKept) && row('Yearly bonus, after tax', (o) => usd(o.bonusKept)),
      some((o) => o.signOnKept) && row('Sign-on bonus, after tax', (o) => usd(o.signOnKept)),
      some((o) => o.relocation.offered) && row('Moving help, after tax', (o) => (o.relocation.offered ? `${usd(o.relocation.kept)} of ${usd(o.relocation.offered)}` : usd(0))),
      row('What moving costs you', (o) => (o.movingCosts === null ? 'Not entered' : usd(o.movingCosts))),
      row('Left after the first year', (o) => usd(o.firstYear), true),
      row('Left each year after that', (o) => usd(o.everyYear), true),
    ].filter(Boolean);
    const notes = [...new Set(list.flatMap((o) => o.notes))].filter((n) => !n.startsWith('Moving costs'));
    const ownCosts = Object.keys(input.costs).some((k) => !['eatingOut', 'extra'].includes(k));
    if (ownCosts) notes.unshift(`Offer 1 uses the costs you entered. The others use typical costs for their city, plus your own eating out and "anything else".`);
    box.replaceChildren(h('p', { class: 'offers-lead', 'aria-live': 'polite' }, lead),
      h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': 'Offers side by side' }, table('Offers side by side', ['', ...names], rows)),
      h('ul', { class: 'notes' }, ...notes.map((n) => h('li', {}, n))));
  }

  static renderCities(input, { cities, budget }) {
    const here = cityOf(input.place);
    $('cities-sub').textContent = `What ${usd(input.base)} a year leaves you each month. ${Object.keys(input.costs).length ? `Your own numbers are used for ${here}. Other cities use typical costs, plus your eating out and "anything else".` : 'These use typical costs in each city.'}`;
    const scale = Math.max(...cities.map((c) => Math.max(c.takeHome, c.total)));
    const used = SEGMENTS.filter(([, , keys]) => cities.some((c) => keys.some((k) => c.amounts[k])));
    $('cities-legend').replaceChildren(...[...used, ['Left over', 'left']].map(([label, color]) => h('li', { class: 'legend-item' }, swatch(color), label)));
    $('city-list').replaceChildren(...cities.map((c) => {
      const name = cityOf(c.place);
      const track = h('div', { class: 'bar-track', 'aria-hidden': 'true' });
      drawBar(track, c.amounts, c.takeHome, scale);
      const short = Math.round(c.left) < 0;
      let why = 'This is the city you chose above.';
      if (c.gap) {
        const { difference, reason } = c.gap;
        why = difference === 0 ? `About the same as ${here}.`
          : `${usd(Math.abs(difference))} ${difference < 0 ? 'less' : 'more'} than ${here}, mostly because ${reason.label} ${/costs$|items$/.test(reason.label) ? 'are' : 'is'} ${usd(Math.abs(reason.change))} ${reason.change > 0 ? 'higher' : 'lower'}.`;
        if (c.payToMatch && !c.payToCover) why += ` To have the same left as in ${here}, you'd need about ${usd(c.payToMatch)} a year.`;
      }
      if (c.payToCover) why += ` To cover these costs, you'd need about ${usd(c.payToCover)} a year.`;
      return h('li', { class: `city-row${c.gap ? '' : ' is-active'}` },
        h('div', { class: 'city-top' }, h('h3', { class: 'city-name' }, name), h('p', { class: `city-amount${short ? ' is-negative' : ''}` }, usd(Math.abs(c.left)), h('span', { class: 'city-note' }, short ? ' short each month' : ' left each month'))),
        track,
        h('div', { class: 'city-bottom' }, h('p', { class: 'city-why' }, why), c.gap && h('button', { type: 'button', class: 'btn-quiet', onclick: () => { App.page.update({ place: c.place }); $('answer').scrollIntoView({ block: 'center' }); } }, `Use ${name}`)));
    }));
    const cell = (n) => (n === null ? 'Not entered' : usd(n));
    $('cities-table').replaceChildren(table('Each month, in dollars', ['', ...cities.map((c) => cityOf(c.place))], [
      { cells: ['Take-home pay', ...cities.map((c) => usd(c.takeHome))] },
      ...budget.lines.map((l) => ({ cells: [l.label, ...cities.map((c) => cell(c.amounts[l.key]))] })),
      { strong: true, cells: ['Left each month', ...cities.map((c) => usd(c.left))] },
    ]));
  }

  static renderCosts(input, { budget }) {
    const rooms = budget.rentEstimate.bedrooms;
    const guide = budget.eatingOutGuide;
    const hints = {
      rent: `${rooms === 0 ? 'Studio' : `${rooms} bedroom${rooms > 1 ? 's' : ''}`}. The official estimate is ${usd(budget.rentEstimate.monthly)}. Homes near the center often cost much more.`,
      groceries: 'Cooking at home.', eatingOut: `Households in ${guide.area.replace(/ \(.*/, '')} spend about ${usd(guide.monthly)} a month on average.`,
      childcare: input.household === 'twoOneWorking' ? 'Counted as $0 when one adult is at home.' : input.children ? '' : 'No children entered.',
      medical: 'Insurance through work, plus visits and medicine.', transport: '', phone: '', leisure: 'Hobbies, tickets, pets and courses.', household: '', extra: '',
    };
    for (const line of budget.lines) {
      const [style, badge] = { entered: ['src-user', 'Your number'], 'official estimate': ['src-est', 'Official estimate'], 'typical cost': ['src-typ', 'Typical cost'], 'not entered': ['src-empty', 'Not included'] }[line.basis];
      $(`row-${line.key}`).className = `ledger-row ${style}`;
      $(`badge-${line.key}`).textContent = badge;
      $(`hint-${line.key}`).textContent = hints[line.key];
      $(`reset-${line.key}`).hidden = line.basis !== 'entered';
    }
    $('costs-total').textContent = usd(budget.total);
    $('cost-notes').replaceChildren(...budget.notes.map((n) => h('li', {}, n)));
  }

  static renderPaycheck(input, { budget: { pay }, years, brackets, deductionEffect }) {
    const change = years.takeHomeChange;
    $('year-note').textContent = Math.abs(change) < 0.5 ? 'Your take-home pay is about the same in both years.' : `You keep ${usd(Math.abs(change))} ${change > 0 ? 'more' : 'less'} a year in 2027.`;
    $('years-table').replaceChildren(table('Tax for the whole year', ['', '2026', '2027', 'Change'], [
      ...years.lines.map((l) => ({ cells: [l.label, usd(l.before), usd(l.after), `${l.change > 0.5 ? '+' : ''}${usd(l.change)}`] })),
      { strong: true, cells: ['You take home', usd(years.before.annual.takeHome), usd(years.after.annual.takeHome), `${change > 0 ? '+' : ''}${usd(change)}`] },
    ]));

    $('pay-title').textContent = `Each paycheck (${FREQUENCY[input.frequency].toLowerCase()})`;
    const line = (label, amount, strong, note) => h('div', { class: `pay-row tax-row${strong ? ' tax-total' : ''}` }, h('span', {}, label), h('span', { class: 'tax-rate' }, note ?? ''), h('span', { class: 'tax-amt' }, usd(amount, 2)));
    const check = pay.paycheck;
    $('pay-lines').replaceChildren(line('Pay before tax', check.gross, true),
      ...check.lines.map((l) => line(l.label, -l.amount, false, share(l.amount, check.gross))),
      ...(check.lines.some((l) => /income tax/i.test(l.label) && !/federal/i.test(l.label)) ? [] : [line(`${PLACES[input.place].state === 'TX' ? 'Texas' : 'Washington'} income tax`, 0, false, 'None')]),
      ...(check.deductions ? [line('Your deductions', -check.deductions, false, share(check.deductions, check.gross))] : []),
      line('You take home', check.takeHome, true, share(check.takeHome, check.gross)));

    $('deduction-effect').textContent = deductionEffect
      ? `You put aside ${usd(deductionEffect.putAside, 2)}, but your paycheck only falls by ${usd(deductionEffect.takeHomeFalls, 2)}, because your tax is ${usd(deductionEffect.taxSaved, 2)} lower.` : '';
    if (deductionEffect && deductionEffect.taxSaved < 0.01) $('deduction-effect').textContent = 'These deductions do not lower your tax.';

    const short = (n) => (n >= 1000 ? `$${Math.round(n / 1000)}k` : `$${n}`);
    $('brackets').replaceChildren(...brackets.map((b, i) => {
      const filled = b.to === null ? (b.amount > 0 ? 100 : 0) : (b.amount / (b.to - b.from)) * 100;
      return h('div', { class: 'bracket' }, h('span', { class: 'bracket-rate' }, percent(b.rate)), h('span', { class: 'bracket-box' }, h('span', { class: `bracket-fill br-${i}`, style: `width:${filled}%` })), h('span', { class: 'bracket-from' }, short(b.from)));
    }));
    const reached = brackets.filter((b) => b.amount > 0);
    const parts = reached.map((b) => `${percent(b.rate)} on ${reached.length > 1 && b === reached[0] ? 'the first ' : reached.length > 1 ? 'the next ' : ''}${usd(b.amount)}`);
    const taxable = pay.federalBrackets.taxable;
    $('brackets-explain').textContent = reached.length
      ? `Federal tax applies to ${usd(taxable)} of your pay, after the standard deduction${check.deductions ? ' and your own deductions' : ''}. You pay ${parts.join(', ')}. Reaching a higher bracket never lowers your take-home pay: only the part above the line is taxed more.${pay.annual.childTaxCredit ? ` The child tax credit then takes off ${usd(pay.annual.childTaxCredit)}.` : ''}`
      : 'The standard deduction covers all of this pay, so no federal income tax is due.';
    $('pay-notes').replaceChildren(...pay.notes.map((n) => h('li', {}, n)));
  }

  static renderSources({ budget }) {
    const { pay, rentEstimate, livingCostEstimate, eatingOutGuide } = budget;
    const seen = new Map();
    const add = (what, source) => { if (source?.url && !seen.has(source.url)) seen.set(source.url, [what, source]); };
    add('Federal tax', FEDERAL[pay.year].source);
    for (const l of pay.annual.lines) add(l.label, l.source);
    add('Rent', rentEstimate.source);
    if (rentEstimate.source.copyUrl) add('Rent figures copied from', { name: rentEstimate.source.copiedFrom, url: rentEstimate.source.copyUrl });
    add('Typical costs', { name: LIVING_COST_SOURCE.credit, url: livingCostEstimate.source.url });
    add('Eating out guide', { name: EATING_OUT_SOURCE, url: eatingOutGuide.source.url });
    add('Tax on moving help', RELOCATION_SOURCE);
    $('sources').replaceChildren(...[...seen.values()].map(([what, s]) => h('li', {}, `${what}: `, h('a', { href: s.url }, s.name))));
  }
}

App.start();
