// Asks Ask the House about one address. No page code here, so tests can run it with a
// stand-in partner.
export const SENSES = { noise: 'Noise', safety: 'At night', water: 'Flooding', air: 'Air', heat: 'Heat and cold' };
export const LEVELS = { warn: 'Look closely', watch: 'Worth asking about', calm: 'Nothing stood out', unknown: 'Not checked' };
const text = (value, max = 300) => String(value ?? '').slice(0, max);
const texts = (list, max) => (Array.isArray(list) ? list : []).slice(0, max).map((t) => text(t));

/** The places that match an address: {ok, places: [{label, lat, lon}]}. */
export async function findAddress(visit, address) {
  const query = String(address ?? '').trim();
  if (query.length < 3) return { ok: false, reason: 'Enter a street and city, such as "600 Congress Avenue, Austin".' };
  const found = await visit.ask('find_place', { query: query.slice(0, 200) });
  if (!found?.ok || !Array.isArray(found.places)) return { ok: false, reason: text(found?.reason) || 'The address could not be looked up.' };
  const places = found.places.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon)).slice(0, 3)
    .map((p) => ({ label: text(p.label, 200), lat: p.lat, lon: p.lon }));
  return places.length ? { ok: true, places } : { ok: false, reason: 'No place matched that address.' };
}

/** What the partner measured around one place. A sense that fails says "Not checked". */
export async function checkPlace(visit, place) {
  const senses = [];
  for (const key of Object.keys(SENSES)) {
    const r = await visit.ask(`sense_${key}`, { lat: place.lat, lon: place.lon });
    const level = Object.hasOwn(LEVELS, r?.level) ? r.level : 'unknown';
    const order = { warn: 0, watch: 1, calm: 2 };
    const facts = (Array.isArray(r?.findings) ? [...r.findings] : []).sort((a, b) => (order[a.level] ?? 3) - (order[b.level] ?? 3)).map((f) => text(f.fact));
    senses.push({
      key, label: SENSES[key], level, verdict: LEVELS[level], facts: facts.slice(0, 3),
      ask: texts(r?.ask, 2), limits: texts(r?.limits ?? [r?.reason], 2), sources: texts(r?.sources, 4),
    });
  }
  return { place: place.label, senses };
}
