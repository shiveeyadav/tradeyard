// Companies House public data API (free key from https://developer.company-information.service.gov.uk/).
// Looks up a company by number, searches by name, and lists its officers (directors, secretaries)
// and people with significant control, so a seller can be matched to a real person at the company.
const KEY = process.env.CH_API_KEY || '', BASE = (process.env.CH_API || 'https://api.company-information.service.gov.uk').replace(/\/$/, '');
const cache = new Map();
const on = () => !!KEY;
async function get(p) {
  const hit = cache.get(p); if (hit && Date.now() - hit.at < 6 * 36e5) return hit.v;
  const r = await fetch(BASE + p, { headers: { Authorization: 'Basic ' + Buffer.from(KEY + ':').toString('base64') }, signal: AbortSignal.timeout(15000) });
  if (r.status === 404) return null;
  if (r.status === 429) throw Object.assign(new Error('Companies House is busy. Please try again in a minute.'), { code: 503 });
  if (!r.ok) throw Object.assign(new Error('Could not reach Companies House. Please try again.'), { code: 502 });
  const v = await r.json(); cache.set(p, { at: Date.now(), v }); if (cache.size > 2000) cache.delete(cache.keys().next().value); return v;
}
// Company numbers are 8 characters: 8 digits, or 2 letters + 6 digits (SC, NI, OC...). "1234567" becomes "01234567".
const normNo = s => { const x = String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return /^\d{1,8}$/.test(x) ? x.padStart(8, '0') : x; };
const validNo = n => /^([A-Z]{2}\d{6}|\d{8})$/.test(n);
async function company(no) {
  no = normNo(no); if (!validNo(no)) throw Object.assign(new Error('A UK company number has 8 characters, like 01234567 or SC123456.'), { code: 400 });
  const c = await get('/company/' + no); if (!c) return null;
  const a = c.registered_office_address || {};
  return { number: c.company_number || no, name: c.company_name, status: c.company_status, type: c.type, created: c.date_of_creation || null, ceased: c.date_of_cessation || null,
    jurisdiction: c.jurisdiction || '', address: [a.address_line_1, a.address_line_2, a.locality, a.region, a.postal_code, a.country].filter(Boolean).join(', '), postcode: a.postal_code || '',
    sic: c.sic_codes || [], insolvency: !!c.has_insolvency_history, liquidation: !!c.has_been_liquidated, overdue: !!(c.accounts && c.accounts.overdue) || !!(c.confirmation_statement && c.confirmation_statement.overdue) };
}
async function people(no) {
  no = normNo(no);
  const [o, p] = await Promise.all([get(`/company/${no}/officers?items_per_page=100`).catch(() => null), get(`/company/${no}/persons-with-significant-control?items_per_page=100`).catch(() => null)]);
  const off = ((o && o.items) || []).filter(x => !x.resigned_on).map(x => ({ name: x.name, role: x.officer_role }));
  const psc = ((p && p.items) || []).filter(x => !x.ceased_on && x.name).map(x => ({ name: x.name, role: 'person with significant control' }));
  return off.concat(psc);
}
async function search(q) {
  const j = await get('/search/companies?items_per_page=8&q=' + encodeURIComponent(String(q).slice(0, 80))); return ((j && j.items) || []).map(x => ({ number: x.company_number, name: x.title, status: x.company_status, address: x.address_snippet || '', created: x.date_of_creation || null }));
}
// Companies House writes officer names as "SURNAME, First Middle". Match the seller's own name to one of them.
const words = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/\b(mr|mrs|ms|miss|dr|sir|dame|lord|lady)\b/g, ' ').replace(/[^a-z ]/g, ' ').split(/\s+/).filter(w => w.length > 1);
function matchPerson(name, list) {
  const me = words(name); if (me.length < 2) return null;
  for (const p of list) {
    const raw = String(p.name), [sur, given] = raw.includes(',') ? raw.split(',') : [raw.split(' ').slice(-1)[0], raw.split(' ').slice(0, -1).join(' ')];
    const S = words(sur), G = words(given); if (!S.length || !G.length) continue;
    if (S.every(w => me.includes(w)) && me.includes(G[0])) return p;
  }
  return null;
}
const normName = s => String(s || '').toUpperCase().replace(/&/g, ' AND ').replace(/\b(LIMITED|LTD|PLC|LLP|L\.L\.P|COMPANY|CO)\b\.?/g, ' ').replace(/[^A-Z0-9]/g, '');
module.exports = { on, company, people, search, normNo, validNo, matchPerson, normName };
