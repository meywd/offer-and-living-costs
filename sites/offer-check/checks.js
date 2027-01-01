// The three partner checks. Each asks a partner's own look-ups through a PartnerVisit and
// turns the answer into plain words. Anything that fails is "not checked", never a pass.
import { CITIES, HOUSEHOLDS } from './offer-state.js';

const text = (v, max = 300) => String(v ?? '').slice(0, max);
const usd = (n) => `$${Math.round(Math.abs(n)).toLocaleString('en-US')}`;
const link = (v) => (/^https?:\/\//.test(String(v)) ? String(v) : null);
const failed = (r, fallback) => ({ status: 'not checked', headline: 'Not checked', detail: text(r?.reason ?? r?.message) || fallback });

/** What each check sends, in words, for the consent dialog. */
export function whatIsSent(check, offer) {
  const city = CITIES[offer.city];
  if (check === 'pay') return [`The job title: ${offer.jobTitle.trim()}`, `The place: ${city.county}, ${city.state}`];
  if (check === 'employer') return [`The employer's name: ${offer.employer.trim()}`];
  return [`The yearly pay: ${usd(offer.pay)}`, `The city: ${city.name}`, `Your home: ${HOUSEHOLDS[offer.household].toLowerCase()}, ${offer.children} ${offer.children === 1 ? 'child' : 'children'}`];
}

/* ---- Pay: Wage Floor ---- */
export async function findJobs(visit, offer) {
  const r = await visit.ask('find_occupation', { query: offer.jobTitle.trim().slice(0, 80) });
  if (!r?.ok || !Array.isArray(r.matches)) return { ok: false, result: failed(r, 'Wage Floor did not recognise this job title.') };
  const choices = r.matches.slice(0, 8).filter((m) => m.socCode).map((m) => ({ id: text(m.socCode, 12), label: text(m.title, 120) }));
  return choices.length ? { ok: true, choices } : { ok: false, result: failed(null, 'Wage Floor has no official job like this title. Try a more common title.') };
}
export async function checkPay(visit, offer, socCode) {
  const { state, county } = CITIES[offer.city];
  const r = await visit.ask('get_prevailing_wage', { socCode, state, place: county });
  const levels = (Array.isArray(r?.levels) ? r.levels : []).filter((l) => Number.isFinite(l.yearlyCents)).map((l) => ({ level: text(l.level, 4), yearly: l.yearlyCents / 100 }));
  if (!r?.ok || !levels.length) return failed(r, 'Wage Floor has no yearly wage for this job and place.');
  const met = levels.filter((l) => offer.pay >= l.yearly);
  const next = levels[met.length];
  const headline = !met.length ? `${usd(next.yearly - offer.pay)} below the lowest official level`
    : next ? `At or above Level ${met.at(-1).level}, ${usd(next.yearly - offer.pay)} below Level ${next.level}` : `At or above Level ${met.at(-1).level}, the highest`;
  return {
    status: 'checked', tone: met.length ? (met.length >= 2 ? 'good' : 'fair') : 'low', headline,
    detail: `Official wage levels for ${text(r.title, 120)} in the ${text(r.area?.name, 120)} area. Level I is for beginners and Level IV for the most experienced.`,
    levels, offered: offer.pay,
    note: 'If the employer sponsors an H-1B visa, it must pay at least the level that fits the job, or what it pays similar workers if that is more. For everyone else, this is a comparison, not a rule.',
    source: text(r.citation, 400),
  };
}

/* ---- Employer: Counterparty Check ---- */
export async function findCompanies(visit, offer) {
  const r = await visit.ask('check_company', { name: offer.employer.trim().slice(0, 120) });
  if (!r?.ok || !Array.isArray(r.choices) || r.status === 'not_checked') return { ok: false, result: failed(r, 'Counterparty Check could not search for this name.') };
  const choices = r.choices.slice(0, 8).map((c) => ({ id: text(c.id, 130), name: text(c.name, 160), label: text(c.title ?? c.name, 160), hint: text(c.descriptor, 240) }));
  return choices.length ? { ok: true, choices } : { ok: false, result: failed(r, 'No company was found under this name.') };
}
export async function checkEmployer(visit, choice) {
  const r = await visit.ask('check_chosen_company', { id: choice.id, name: choice.name });
  if (!r?.ok || !Array.isArray(r.findings)) return failed(r, 'Counterparty Check could not read the records.');
  const findings = r.findings.map((f) => ({
    key: text(f.source, 30), label: text(f.label, 80), summary: text(f.summary, 300), found: f.status === 'found', checked: f.status !== 'not_checked',
    records: (Array.isArray(f.records) ? f.records : []).slice(0, 3).map((x) => ({ name: text(x.name, 120), date: text(x.date, 10), state: text(x.state, 20), link: link(x.link) })),
  }));
  const layoffs = findings.find((f) => f.key === 'layoffs');
  const headline = !layoffs?.checked ? 'Layoff notices were not checked'
    : layoffs.found ? `Layoff notices on record, the latest from ${layoffs.records[0]?.date || 'an unknown date'}` : 'No state layoff notices found under this name';
  return {
    status: 'checked', tone: layoffs?.found ? 'fair' : null, headline, // finding nothing is not good news, so it is never green
    detail: `Public records for ${choice.name}${r.saved ? `, saved on ${text(r.capturedOn, 10)}` : ''}. Records can be missing, and finding none doesn't mean a company is sound.`,
    findings,
  };
}

/* ---- Budget: Living Costs ---- */
export async function checkBudget(visit, offer) {
  const r = await visit.ask('get_monthly_budget', { city: offer.city, yearlyPay: offer.pay, household: offer.household, children: offer.children });
  if (!r?.ok || !Number.isFinite(r.leftMonthly)) return failed(r, 'Living Costs could not work out a budget.');
  const short = Math.round(r.leftMonthly) < 0;
  return {
    status: 'checked', tone: short ? 'low' : r.leftMonthly < r.takeHomeMonthly * 0.1 ? 'fair' : 'good',
    headline: short ? `${usd(r.leftMonthly)} short each month` : `${usd(r.leftMonthly)} left each month`,
    detail: `${usd(r.takeHomeMonthly)} after tax, minus ${usd(r.totalMonthly)} for typical living costs.${r.yearlyPayToCoverCosts ? ` You'd need about ${usd(r.yearlyPayToCoverCosts)} a year to cover them.` : ''}`,
    costs: (r.costs ?? []).filter((c) => c.monthly).map((c) => ({ label: text(c.label, 80), monthly: c.monthly })),
    note: `Not included: ${(r.notIncluded ?? []).map((n) => text(n, 60).toLowerCase()).join(', ') || 'nothing'}. Bonuses and moving money are not counted here.`,
    source: (r.sources ?? []).map((s) => text(s, 200)).join(' '),
  };
}
