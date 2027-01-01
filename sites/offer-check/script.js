// Draws the page. The rules are in offer-state.js, letter.js and checks.js.
import { CHECKS, CITIES, HOUSEHOLDS, OfferState } from './offer-state.js';
import { checkBudget, checkEmployer, checkPay, findCompanies, findJobs, whatIsSent } from './checks.js';
import { EXAMPLE_LETTER } from './example-letter.js';
import { askConsent, PartnerVisit } from './partner-call.js';
import { PARTNERS } from './partners.js';

const $ = (id) => document.getElementById(id);
const usd = (n) => `$${Math.round(n).toLocaleString('en-US')}`;
/** Builds an element. Text always goes in as text, never as HTML. */
function h(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes)) {
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (value !== null && value !== undefined && value !== false) node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}
const FIELDS = ['employer', 'jobTitle', 'pay', 'city', 'household', 'children', 'bonus', 'signOn', 'relocation'];

export class App {
  static page = new OfferState();
  static #live = {}; // what a running check shows: {text} or {question, choices}
  static #run = {}; // the newest run of each check, so an old answer can't replace a new one

  static start() {
    const { page } = App;
    const options = (select, entries) => select.append(...entries.map(([value, label]) => h('option', { value }, label)));
    options($('city'), Object.entries(CITIES).map(([id, c]) => [id, c.name]));
    options($('household'), Object.entries(HOUSEHOLDS));
    options($('children'), [0, 1, 2, 3].map((n) => [n, String(n)]));
    for (const id of FIELDS) {
      const control = $(id);
      control.addEventListener(control.tagName === 'SELECT' ? 'change' : 'input', () => {
        const result = page.update({ [id]: control.value });
        control.toggleAttribute('aria-invalid', false);
        if (!result.ok) control.setAttribute('aria-invalid', 'true');
        $('form-error').textContent = result.ok ? '' : result.reason;
      });
      control.addEventListener('blur', () => { control.removeAttribute('aria-invalid'); $('form-error').textContent = ''; App.sync(true); });
    }
    $('offer-form').addEventListener('submit', (event) => event.preventDefault());
    $('read-letter').addEventListener('click', () => App.readLetter($('letter').value));
    $('try-example').addEventListener('click', () => { $('letter').value = EXAMPLE_LETTER; App.readLetter(EXAMPLE_LETTER); });
    $('check-all').addEventListener('click', () => App.ask(Object.keys(CHECKS)));
    page.onChange(App.render);
    App.render();
  }
  static sync(force = false) {
    const { offer } = App.page;
    for (const id of FIELDS) {
      const control = $(id);
      if (!force && control === document.activeElement && control.tagName === 'INPUT') continue;
      const value = offer[id];
      control.value = typeof value === 'number' && id !== 'children' ? value.toLocaleString('en-US') : value ?? '';
    }
  }
  static readLetter(text) {
    const result = App.page.useLetter(text);
    $('letter-error').textContent = result.ok ? '' : result.reason;
    if (!result.ok) return;
    const { facts } = App.page.letter;
    const missing = [['employer', 'the employer'], ['jobTitle', 'the job title'], ['pay', 'the yearly pay'], ['city', 'one of our five cities']].filter(([k]) => !facts[k]).map(([, label]) => label);
    const notes = [];
    if (missing.length) notes.push(`We couldn't find ${missing.join(', ')}. Please check those boxes.`);
    else notes.push('Filled in from your letter. Please check it.');
    if (facts.pay?.hourly) notes.push('Your pay is by the hour. We counted 40 hours a week, all year.');
    if (facts.city?.others.length) notes.push('The letter names more than one city, so check that we picked the right one.');
    $('letter-note').textContent = notes.join(' ');
  }

  static getState() {
    return { ...App.page.getState(), partners: Object.values(PARTNERS).map(({ name, page }) => ({ name, link: page })) };
  }

  /** Runs checks after one consent dialog that lists everything they would send. */
  static async ask(checks) {
    const { page } = App;
    $('checks-error').textContent = '';
    for (const check of checks) {
      const missing = page.missingFor(check);
      if (missing) { $('checks-error').textContent = missing.reason; $(missing.field).focus(); return; }
    }
    const offer = page.offer;
    const agreed = await askConsent(checks.map((check) => ({ partner: PARTNERS[check], why: PARTNERS[check].why, sends: whatIsSent(check, offer) })));
    if (!agreed) { $('checks-error').textContent = 'Nothing was sent.'; return; }
    await Promise.all(checks.map((check) => App.runCheck(check, offer)));
  }

  static async runCheck(check, offer) {
    const run = Symbol(check);
    App.#run[check] = run;
    const current = () => App.#run[check] === run;
    const show = (live) => { if (current()) { App.#live[check] = live; App.renderChecks(); } };
    const visit = new PartnerVisit(PARTNERS[check]);
    const choose = (question, choices) => new Promise((resolve) => show({ question, choices, pick: resolve }));
    const finish = (result) => {
      visit.close();
      if (!current()) return;
      delete App.#live[check];
      // The offer may have changed while the visitor was choosing: don't show a stale answer.
      const same = JSON.stringify(whatIsSent(check, App.page.offer)) === JSON.stringify(whatIsSent(check, offer)) && (check !== 'pay' || App.page.offer.pay === offer.pay);
      if (same) App.page.saveCheck(check, result); else App.renderChecks();
    };
    show({ text: `Asking ${PARTNERS[check].name}…` });
    if (check === 'budget') { finish(await checkBudget(visit, offer)); return; }
    const found = check === 'pay' ? await findJobs(visit, offer) : await findCompanies(visit, offer);
    if (!found.ok) { finish(found.result); return; }
    const choice = await choose(check === 'pay' ? 'Which official job is closest to yours?' : 'Which company is it?', found.choices);
    show({ text: `Asking ${PARTNERS[check].name}…` });
    finish(check === 'pay' ? await checkPay(visit, offer, choice.id) : await checkEmployer(visit, choice));
  }

  static render() {
    App.sync();
    App.renderChecks();
    App.renderLetter();
  }

  static renderChecks() {
    const { checks } = App.page;
    const focused = document.activeElement?.id;
    $('check-grid').replaceChildren(...Object.entries(CHECKS).map(([key, label]) => {
      const partner = PARTNERS[key];
      const live = App.#live[key];
      const result = checks[key];
      const body = live?.choices ? [h('p', { class: 'check-headline', role: 'status' }, live.question),
        h('ul', { class: 'choices' }, live.choices.map((c) => h('li', {}, h('button', { type: 'button', class: 'choice', onclick: () => live.pick(c) }, c.label, c.hint && h('small', {}, c.hint)))))]
        : live ? [h('p', { class: 'check-headline', role: 'status' }, live.text)]
        : result ? App.resultOf(key, result)
        : [h('p', { class: 'check-headline' }, 'Not checked yet'), h('p', {}, partner.why)];
      return h('article', { class: `check-card${!live && result?.tone ? ` is-${result.tone}` : ''}` }, h('h3', {}, label), ...body,
        !live && h('button', { type: 'button', class: 'btn-check', id: `check-${key}`, onclick: () => App.ask([key]) }, `${result ? 'Ask again' : `Ask ${partner.name}`}`),
        h('p', { class: 'hint' }, result || live ? 'From ' : 'Uses ', h('a', { href: partner.page }, partner.name)));
    }));
    if (focused?.startsWith('check-')) $(focused)?.focus();
    $('check-all').disabled = Object.keys(App.#live).length > 0;
  }

  static resultOf(key, result) {
    if (result.status === 'answered') return [h('p', { class: 'check-headline' }, 'The assistant asked'), h('p', { class: 'assistant-answer' }, result.detail), h('p', { class: 'hint' }, 'Summarized by AI. Use the button below for the original figures.')];
    const extra = [];
    if (result.levels) {
      const rows = [...result.levels.map((l) => ({ label: `Level ${l.level}`, yearly: l.yearly })), { label: 'Your offer', yearly: result.offered, mine: true }].sort((a, b) => b.yearly - a.yearly);
      extra.push(h('ul', { class: 'levels' }, rows.map((r) => h('li', { class: r.mine ? 'is-offer' : null }, h('span', {}, r.label), h('span', {}, usd(r.yearly))))));
    }
    if (result.findings) extra.push(h('ul', {}, result.findings.map((f) => h('li', { class: 'finding' }, h('b', {}, f.label), f.summary,
      f.records.map((r) => h('div', {}, r.link ? h('a', { href: r.link, rel: 'noopener' }, `${r.name}${r.date ? `, ${r.date}` : ''}`) : `${r.name}${r.date ? `, ${r.date}` : ''}`))))));
    if (result.costs) extra.push(h('details', { class: 'more' }, h('summary', {}, 'See the costs'), h('ul', { class: 'levels' }, result.costs.map((c) => h('li', {}, h('span', {}, c.label), h('span', {}, usd(c.monthly)))))));
    return [h('p', { class: 'check-headline', role: 'status' }, result.headline), h('p', {}, result.detail), ...extra,
      result.note && h('p', { class: 'hint' }, result.note), result.source && h('p', { class: 'hint' }, `Source: ${result.source}`)];
  }

  static renderLetter() {
    const { letter } = App.page;
    $('letter-result').hidden = !letter;
    if (!letter) return;
    const missing = letter.topics.filter((t) => !t.quote);
    const found = letter.topics.filter((t) => t.quote);
    $('letter-summary').textContent = missing.length ? `We found nothing about ${missing.length} of ${letter.topics.length} things worth knowing. Ask about these before you sign:` : 'The letter mentions everything on our list. Read those parts closely.';
    $('letter-missing').replaceChildren(h('ul', { class: 'ask-list' }, missing.map((t) => h('li', {}, h('b', {}, t.label), t.ask))));
    $('found-summary').textContent = `What the letter does mention (${found.length})`;
    $('letter-found').replaceChildren(...[...found].sort((a, b) => (b.key === 'repay') - (a.key === 'repay')).flatMap((t) => [h('dt', {}, t.label), h('dd', {}, `“${t.quote}”`)]));
  }
}

App.start();
