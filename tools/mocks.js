// Fake Companies House, MiniMax, Stripe and Resend for tests: node tools/mocks.js PORT
let lastVision = null;
// POST /mock/vision with a JSON body sets what the fake AI answers next about a document.
const http = require('http'), port = +process.argv[2] || 4701; const mails = [], sessions = {};
let vision = { docType: 'certificate of incorporation', companyName: 'HARBOUR POTTERY LTD', companyNumber: '12345678', date: '3rd March 2019', text: '', aiGenerated: false, edited: false, genuine: true, confidence: 90, signs: [] }, visionCalls = 0;
const CO = {
  '12345678': { company_number: '12345678', company_name: 'HARBOUR POTTERY LTD', company_status: 'active', type: 'ltd', date_of_creation: '2019-03-03', registered_office_address: { address_line_1: '4 Quay Street', locality: 'Falmouth', postal_code: 'TR11 3HH', country: 'England' }, sic_codes: ['23410'] },
  '87654321': { company_number: '87654321', company_name: 'NORTHLINE CLOTHING LIMITED', company_status: 'active', type: 'ltd', date_of_creation: '2021-06-10', registered_office_address: { address_line_1: '1 Mill Road', locality: 'Leeds', postal_code: 'LS1 1AA' } },
  '11111111': { company_number: '11111111', company_name: 'GONE AWAY LTD', company_status: 'dissolved', type: 'ltd', date_of_creation: '2015-01-01', registered_office_address: {} },
  'SC123456': { company_number: 'SC123456', company_name: 'THISTLE TOOLS LTD', company_status: 'active', type: 'ltd', date_of_creation: '2018-09-21', registered_office_address: { address_line_1: '9 High St', locality: 'Perth', postal_code: 'PH1 5AA', country: 'Scotland' } } };
const OFF = { '12345678': [{ name: 'PENROSE, Amelia Jane', officer_role: 'director' }, { name: 'OLD, Person', officer_role: 'director', resigned_on: '2020-01-01' }], '87654321': [{ name: 'OKAFOR, Daniel', officer_role: 'director' }], 'SC123456': [{ name: 'MACLEOD, Iain', officer_role: 'director' }] };
http.createServer((req, res) => { let b = ''; req.on('data', c => b += c); req.on('end', () => { const j = (o, c = 200) => { res.writeHead(c, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); }, u = req.url;
  if (u === '/emails') { const x = JSON.parse(b); mails.push({ to: x.to[0], subject: x.subject, html: x.html }); return j({ id: 'm' + mails.length }); }
  if (u === '/mails') return j(mails);
  if (u === '/mock/vision') { vision = { ...vision, ...JSON.parse(b) }; return j({ ok: true }); }
  if (u === '/mock/visioncalls') return j({ n: visionCalls });
  if (u === '/mock/lastvision') return j(lastVision);
  if (u === '/chat/completions') { const x = JSON.parse(b), c = x.messages[0].content; visionCalls++; if (Array.isArray(c)) lastVision = { max_tokens: x.max_tokens, prompt: (c.find(p => p.type === 'text') || {}).text || '' }; const img = Array.isArray(c) && c.find(p => p.type === 'image_url');
    if (!img || !/^data:image\/(png|jpeg|webp);base64,/.test(img.image_url.url)) return j({ error: 'no image' }, 400);
    return j({ choices: [{ message: { content: '<think>looking</think>' + JSON.stringify(vision) } }] }); }
  // Companies House
  if (!req.headers.authorization && u.startsWith('/ch/')) return j({ error: 'auth' }, 401);
  let m;
  if ((m = u.match(/^\/ch\/company\/([A-Z0-9]+)\/officers/))) return j({ items: OFF[m[1]] || [] });
  if ((m = u.match(/^\/ch\/company\/([A-Z0-9]+)\/persons-with-significant-control/))) return j({ items: m[1] === '87654321' ? [{ name: 'Mrs Grace Okafor' }] : [] });
  if ((m = u.match(/^\/ch\/company\/([A-Z0-9]+)$/))) return CO[m[1]] ? j(CO[m[1]]) : j({ errors: [{ error: 'company-profile-not-found' }] }, 404);
  if (u.startsWith('/ch/search/companies')) { const q = decodeURIComponent(u.split('q=')[1] || '').toLowerCase(); return j({ items: Object.values(CO).filter(c => c.company_name.toLowerCase().includes(q.split(' ')[0])).map(c => ({ company_number: c.company_number, title: c.company_name, company_status: c.company_status, address_snippet: Object.values(c.registered_office_address).join(', '), date_of_creation: c.date_of_creation })) }); }
  // Stripe
  if (u === '/v1/checkout/sessions' && req.method === 'POST') { const f = new URLSearchParams(b), id = 'cs_test_' + Object.keys(sessions).length; let total = 0, lines = [];
    for (let i = 0; f.get(`line_items[${i}][quantity]`); i++) { const q = +f.get(`line_items[${i}][quantity]`), a = +f.get(`line_items[${i}][price_data][unit_amount]`); total += q * a; lines.push({ name: f.get(`line_items[${i}][price_data][product_data][name]`), q, a }); }
    sessions[id] = { id, url: 'https://checkout.example/' + id, metadata: { order: f.get('metadata[order]') }, payment_status: 'paid', status: 'complete', amount_total: total, lines, ship: f.get('shipping_address_collection[allowed_countries][0]'), payment_intent: 'pi_' + id, customer_details: { name: 'Sam Buyer' }, shipping_details: { name: 'Sam Buyer', address: { line1: '10 Downing Street', city: 'London', postal_code: 'SW1A 2AA', country: 'GB' } } };
    return j(sessions[id]); }
  if ((m = u.match(/^\/v1\/checkout\/sessions\/(.+)$/))) return j(sessions[decodeURIComponent(m[1])] || {}, sessions[decodeURIComponent(m[1])] ? 200 : 404);
  if (u === '/mock/sessions') return j(sessions);
  res.writeHead(404); res.end('{}'); }); }).listen(port, () => console.log('mocks on', port));
