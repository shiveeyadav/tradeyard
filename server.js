// Tradeyard — an online marketplace like eBay where anyone can buy, but only verified UK businesses can sell.
// A seller gives their company number; Tradeyard checks it with Companies House (it must exist and be active, and the
// seller's name must be one of its officers), then checks the company registration document they upload
// (lib/verify.js: file, metadata, text vs the Companies House record, and MiniMax looking for AI or editing).
// Shipping is a flat £5 per seller per order, however much the buyer buys from that seller. Products are listed one by
// one or in bulk from a CSV / tab-delimited file (Amazon and eBay column names work too). Payments through Stripe Checkout.
//
//   PUBLIC_URL, DATA_DIR (persistent disk), PORT
//   CH_API_KEY          Companies House API key (free) — needed for sellers to sign up
//   MINIMAX_API_KEY     looks at uploaded documents; MINIMAX_MODEL (default MiniMax-M3.1-Flash), MINIMAX_BASE_URL
//   STRIPE_SECRET_KEY   payments; RESEND_API_KEY + MAIL_FROM e-mail; ADMIN_EMAILS (comma list) see the review queue
//   SHIPPING_GBP        flat shipping per seller per order (default 5); PLATFORM_FEE share kept from each sale (default 0)
const http = require('http'), crypto = require('crypto'), fs = require('fs'), path = require('path');
const CH = require('./lib/ch'), V = require('./lib/verify'), CSV = require('./lib/csv');
const PORT = process.env.PORT || 3000, DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data'), PUB = path.join(__dirname, 'public');
const FILES = path.join(DATA_DIR, 'files'), IMG = path.join(DATA_DIR, 'img'); for (const d of [DATA_DIR, FILES, IMG]) fs.mkdirSync(d, { recursive: true });
const PUBLIC_URL = (process.env.PUBLIC_URL || '').replace(/\/$/, ''), STRIPE = process.env.STRIPE_SECRET_KEY || '';
const MM_KEY = process.env.MINIMAX_API_KEY || '', MM_BASE = (process.env.MINIMAX_BASE_URL || 'https://api.minimax.io/v1').replace(/\/$/, ''), MM_MODEL = process.env.MINIMAX_MODEL || 'MiniMax-M3.1-Flash';
const SHIP = Math.round((+process.env.SHIPPING_GBP || 5) * 100), FEE = Math.min(0.5, Math.max(0, +process.env.PLATFORM_FEE || 0));
const ADMINS = (process.env.ADMIN_EMAILS || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
const CATS = ['Home & Garden', 'Clothing', 'Electronics', 'Health & Beauty', 'Food & Drink', 'Toys & Games', 'Sports & Outdoors', 'Books & Stationery', 'Office & Business', 'Laboratory & Industrial', 'Motors', 'Pets', 'Art & Crafts', 'Jewellery & Watches', 'Other'];
const CONDS = ['new', 'used', 'refurbished'];
const money = p => '£' + (p / 100).toFixed(2);

// ---------- e-mail ----------
const RESEND = process.env.RESEND_API_KEY || '', MAIL_FROM = process.env.MAIL_FROM || 'Tradeyard <onboarding@resend.dev>';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const outbox = [];
async function mail(to, subject, title, text, btn) {
  outbox.push({ to, subject, link: btn && btn[1], at: Date.now() }); if (outbox.length > 200) outbox.shift(); if (!RESEND || !to) return false;
  const html = `<div style="background:#eef0ea;padding:28px 12px;font-family:Helvetica,Arial,sans-serif"><div style="max-width:520px;margin:0 auto;background:#fff;border-radius:6px;padding:30px 28px;color:#13261d;border-top:6px solid #1d5c3f">
<div style="font-weight:800;font-size:19px;margin-bottom:20px">Tradeyard</div><h2 style="margin:0 0 12px;font-size:21px">${esc(title)}</h2>
<p style="line-height:1.6;color:#3c4a42;white-space:pre-line">${esc(text)}</p>${btn ? `<p style="margin:24px 0 8px"><a href="${btn[1]}" style="background:#1d5c3f;color:#fff;padding:12px 20px;border-radius:4px;text-decoration:none;font-weight:700;display:inline-block">${esc(btn[0])}</a></p>` : ''}
</div><p style="text-align:center;font-size:11px;color:#7d877f;margin-top:14px">Tradeyard: a UK marketplace where every seller is a verified UK company.</p></div>`;
  try { const r = await fetch(process.env.RESEND_API || 'https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + RESEND, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: MAIL_FROM, to: [to], subject, html }), signal: AbortSignal.timeout(15000) }); return r.ok; } catch (e) { return false; } }

// ---------- storage ----------
const DB_FILE = path.join(DATA_DIR, 'db.json');
let db = { users: {}, sessions: {}, resets: {}, products: {}, orders: {}, payouts: [], feedback: [] };
try { db = { ...db, ...JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) }; } catch (_) {}
let saveT; const save = () => { clearTimeout(saveT); saveT = setTimeout(flush, 150); };
const flush = () => { fs.writeFileSync(DB_FILE + '.tmp', JSON.stringify(db)); fs.renameSync(DB_FILE + '.tmp', DB_FILE); };
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { try { clearTimeout(saveT); flush(); } catch (_) {} process.exit(0); });
const hashPw = (pw, salt = crypto.randomBytes(16).toString('hex')) => salt + ':' + crypto.scryptSync(pw, salt, 32).toString('hex');
const checkPw = (pw, h) => { const [salt, x] = String(h).split(':'); if (!salt || !x) return false; return crypto.timingSafeEqual(Buffer.from(x, 'hex'), Buffer.from(crypto.scryptSync(pw, salt, 32).toString('hex'), 'hex')); };
const rid = (n = 9) => crypto.randomBytes(n).toString('base64url'), pid = () => crypto.randomBytes(5).toString('hex');
const clean = (s, n = 200) => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, n);
const okEmail = e => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
const slugify = s => String(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'store';
const E = (code, msg) => Object.assign(new Error(msg), { code });

// ---------- http helpers ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml', '.csv': 'text/csv; charset=utf-8' };
const HEAD = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'SAMEORIGIN' };
function send(res, code, obj, extra = {}) { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...HEAD, ...extra }); res.end(JSON.stringify(obj)); }
function body(req, max = 1e6) { return new Promise((ok, no) => { const ch = []; let n = 0; req.on('data', c => { n += c.length; if (n > max) { no(E(413, 'That file is too big.')); req.destroy(); } else ch.push(c); }); req.on('end', () => ok(Buffer.concat(ch))); req.on('error', no); }); }
const json = async (req, max) => { const b = await body(req, max); try { return b.length ? JSON.parse(b) : {}; } catch (_) { throw E(400, 'bad json'); } };
const cookies = req => Object.fromEntries((req.headers.cookie || '').split(';').map(s => s.trim().split('=')).filter(x => x[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));
const ipOf = req => String(req.headers['cf-connecting-ip'] || (req.headers['x-forwarded-for'] || '').split(',')[0] || req.socket.remoteAddress || '').trim();
const base = req => PUBLIC_URL || ((req.headers['x-forwarded-proto'] || 'http') + '://' + req.headers.host);
const hits = new Map(); const limited = (key, max, ms) => { const now = Date.now(), a = (hits.get(key) || []).filter(t => now - t < ms); a.push(now); hits.set(key, a); return a.length > max; };
setInterval(() => { const now = Date.now(); for (const [k, a] of hits) if (!a.some(t => now - t < 36e5)) hits.delete(k); for (const [t, s] of Object.entries(db.sessions)) if (now - s.at > 60 * 864e5) delete db.sessions[t]; }, 6e5).unref();

// ---------- users ----------
function me(req) { const t = cookies(req).ty, s = t && db.sessions[t]; if (!s) return null; const u = db.users[s.email]; if (u) s.at = Date.now(); return u || null; }
function login(u) { const t = rid(24); db.sessions[t] = { email: u.email, at: Date.now() }; save(); return `ty=${t}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 86400}${PUBLIC_URL.startsWith('https') ? '; Secure' : ''}`; }
const isAdmin = u => !!u && ADMINS.includes(u.email);
const verified = u => !!(u && u.seller && u.seller.status === 'verified');
const pubSeller = s => s && ({ status: s.status, company: s.company, legalName: s.legalName, storeName: s.storeName, slug: s.slug, about: s.about || '', verify: s.verify ? { result: s.verify.result, checks: s.verify.checks } : null, reason: s.reason || '', submitted: s.submitted || 0, person: s.person || null, docName: s.doc ? s.doc.name : '' });
const pubUser = u => ({ email: u.email, name: u.name, admin: isAdmin(u), seller: pubSeller(u.seller) });

// ---------- products ----------
// seller feedback (like eBay): buyers rate each shop after their parcel is sent
const rating = email => { const f = (db.feedback || []).filter(x => x.seller === email); return f.length ? { stars: Math.round(f.reduce((a, x) => a + x.stars, 0) / f.length * 10) / 10, count: f.length } : null; };
const store = email => { const u = db.users[email]; return u && u.seller ? { rating: rating(email), name: u.seller.storeName, slug: u.seller.slug, company: u.seller.company.name, number: u.seller.company.number, since: u.seller.verifiedAt || 0, town: (u.seller.company.address.split(', ').slice(-3, -2)[0] || '') } : null; };
const live = p => p.status === 'active' && verified(db.users[p.seller]);
const pubProduct = p => ({ id: p.id, title: p.title, description: p.description, price: p.price, qty: p.qty, category: p.category, condition: p.condition, brand: p.brand || '', images: p.images, sku: p.sku, store: store(p.seller), created: p.created, sold: p.sold || 0 });
// people who watch an item hear when its price drops
function priceDrop(req, x, was) { if (!(x.price < was) || !live(x)) return; for (const w of Object.values(db.users)) if ((w.watch || []).includes(x.id)) mail(w.email, `Price drop: ${x.title}`, 'An item you watch is cheaper', `"${x.title}" is now ${(x.price / 100).toFixed(2)} GBP (was ${(was / 100).toFixed(2)} GBP).`, ['See the item', base(req) + '/p/' + x.id]); }
const card = p => ({ id: p.id, title: p.title, price: p.price, img: p.images[0] || '', condition: p.condition, store: (store(p.seller) || {}).name, slug: (store(p.seller) || {}).slug, qty: p.qty });
const okImg = u => /^\/img\/[a-z0-9]+\.(jpg|png|webp)$/.test(u) || /^https:\/\/[^\s"'<>]{4,500}$/.test(u);
function fixProduct(x, old = {}) {
  const errs = [], price = Math.round(parseFloat(String(x.price ?? '').replace(/[£,\s]/g, '')) * 100), qty = parseInt(x.quantity ?? x.qty, 10);
  const o = { sku: clean(x.sku, 60), title: clean(x.title, 140), description: clean(x.description, 5000), brand: clean(x.brand, 60), category: CATS.find(c => c.toLowerCase() === String(x.category || '').trim().toLowerCase()) || (x.category ? 'Other' : old.category || 'Other'),
    condition: CONDS.find(c => String(x.condition || 'new').toLowerCase().startsWith(c)) || (/^(1000|new)/i.test(x.condition || '') ? 'new' : 'used'), price, qty,
    images: (Array.isArray(x.images) ? x.images : [x.image1, x.image2, x.image3, x.image4]).map(s => clean(s, 500)).filter(Boolean).filter(okImg).slice(0, 8) };
  if (!o.sku) errs.push('SKU is missing'); if (!o.title || o.title.length < 3) errs.push('title is missing');
  if (!(price >= 1 && price <= 10000000)) errs.push('price must be between £0.01 and £100,000'); if (!(qty >= 0 && qty <= 1e6)) errs.push('quantity must be 0 or more');
  if (!o.images.length && !(old.images || []).length) errs.push('add at least one photo (an https:// link in bulk files)');
  if (!o.images.length) o.images = old.images || [];
  return { o, errs };
}
function upsert(u, o, id) {
  const ex = id ? db.products[id] : Object.values(db.products).find(p => p.seller === u.email && p.sku === o.sku);
  if (ex && ex.seller !== u.email) throw E(403, 'Not your listing');
  if (!ex && Object.values(db.products).some(p => p.seller === u.email && p.sku === o.sku)) throw E(409, `You already have a listing with SKU ${o.sku}`);
  const p = ex || { id: pid(), seller: u.email, created: Date.now(), status: 'active', sold: 0 }; Object.assign(p, o, { updated: Date.now() }); db.products[p.id] = p; return { p, added: !ex };
}

// ---------- AI (MiniMax, can read images) ----------
// up to 4 minutes: with 10,500 tokens the model can think for a long time before it answers
async function ai(messages, max = 1400) {
  if (!MM_KEY) throw E(503, 'AI is off');
  const r = await fetch(MM_BASE + '/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + MM_KEY }, signal: AbortSignal.timeout(240000), body: JSON.stringify({ model: MM_MODEL, messages, max_tokens: max + 2500, temperature: 0.1 }) });
  const j = await r.json().catch(() => ({})); const t = String(((j.choices || [])[0] || {}).message?.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').replace(/^[\s\S]*<\/think>/, '').trim();
  if (!r.ok || !t) { console.error('MiniMax', r.status, JSON.stringify(j).slice(0, 500)); throw E(502, 'AI busy'); } return t; }

// ---------- Stripe ----------
async function stripe(p, form) { const r = await fetch((process.env.STRIPE_API || 'https://api.stripe.com/v1/') + p, { method: form ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + STRIPE, ...(form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) }, body: form ? new URLSearchParams(form) : undefined, signal: AbortSignal.timeout(20000) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw E(502, (j.error && j.error.message) || 'Stripe error'); return j; }
// basket -> one group per seller, each with its own flat shipping
function priceBasket(items) {
  const lines = [], groups = {}, probs = [];
  for (const it of (Array.isArray(items) ? items : []).slice(0, 100)) {
    const p = db.products[it.id], q = Math.max(1, Math.min(999, parseInt(it.qty, 10) || 1)); if (!p || !live(p)) { probs.push({ id: it.id, problem: 'gone' }); continue; }
    if (p.qty < q) { probs.push({ id: p.id, problem: 'stock', left: p.qty }); if (!p.qty) continue; }
    const n = Math.min(q, p.qty); lines.push({ pid: p.id, title: p.title, sku: p.sku, price: p.price, qty: n, seller: p.seller, img: p.images[0] || '' });
    const g = groups[p.seller] = groups[p.seller] || { store: store(p.seller).name, slug: store(p.seller).slug, items: 0, shipping: SHIP }; g.items += p.price * n;
  }
  const items_ = Object.values(groups).reduce((n, g) => n + g.items, 0), ship = Object.keys(groups).length * SHIP;
  return { lines, groups, probs, items: items_, shipping: ship, total: items_ + ship };
}
async function confirmOrder(o) {
  if (o.status !== 'pending' || !o.session || !STRIPE) return o;
  const s = await stripe('checkout/sessions/' + encodeURIComponent(o.session)).catch(() => null);
  if (!s || s.payment_status !== 'paid' || (s.metadata && s.metadata.order !== o.id)) { if (s && s.status === 'expired') { o.status = 'cancelled'; save(); } return o; }
  o.status = 'paid'; o.paidAt = Date.now(); o.paid = s.amount_total; o.payment = s.payment_intent || '';
  const sd = s.shipping_details || (s.collected_information && s.collected_information.shipping_details) || {}, a = sd.address || {};
  o.address = { name: sd.name || (s.customer_details || {}).name || '', lines: [a.line1, a.line2, a.city, a.state, a.postal_code, a.country].filter(Boolean).join(', ') };
  for (const l of o.lines) { const p = db.products[l.pid]; if (p) { p.qty = Math.max(0, p.qty - l.qty); p.sold = (p.sold || 0) + l.qty; } }
  for (const g of Object.values(o.groups)) g.status = 'paid';
  save();
  const link = (PUBLIC_URL || '') + '/orders/' + o.id;
  mail(o.buyer, `Order ${o.id} confirmed`, 'Thanks for your order', `We've sent your order to ${Object.keys(o.groups).length > 1 ? 'the sellers' : 'the seller'}.\n\n` + o.lines.map(l => `${l.qty} × ${l.title}: ${money(l.price * l.qty)}`).join('\n') + `\nShipping: ${money(o.shipping)}\nTotal: ${money(o.total)}`, ['See your order', link]);
  for (const [email, g] of Object.entries(o.groups)) mail(email, `New order ${o.id}`, 'You have a new order', o.lines.filter(l => l.seller === email).map(l => `${l.qty} × ${l.title} (SKU ${l.sku})`).join('\n') + `\n\nSend to: ${o.address.name}, ${o.address.lines}\nItems ${money(g.items)} + shipping ${money(g.shipping)}`, ['Open the order', (PUBLIC_URL || '') + '/sell/orders']);
  return o;
}
setInterval(() => { const now = Date.now(); for (const o of Object.values(db.orders)) if (o.status === 'pending' && now - o.created < 2 * 864e5) confirmOrder(o).catch(() => {}); }, 6e5).unref();
function balance(email) {
  let earned = 0, pending = 0;
  for (const o of Object.values(db.orders)) { const g = o.groups[email]; if (!g || o.status !== 'paid') continue; const net = Math.round((g.items + g.shipping) * (1 - FEE)); if (g.status === 'dispatched' || g.status === 'delivered') earned += net; else pending += net; }
  const out = db.payouts.filter(p => p.seller === email && p.status !== 'rejected').reduce((n, p) => n + p.amount, 0);
  return { available: Math.max(0, earned - out), pending, paidOut: db.payouts.filter(p => p.seller === email && p.status === 'paid').reduce((n, p) => n + p.amount, 0), fee: FEE };
}

// ---------- seller verification ----------
async function runCheck(u) {
  const s = u.seller, buf = fs.readFileSync(path.join(FILES, s.doc.file)), image = s.doc.image ? fs.readFileSync(path.join(FILES, s.doc.image), 'utf8') : (s.doc.kind !== 'pdf' ? `data:image/${s.doc.kind === 'jpg' ? 'jpeg' : s.doc.kind};base64,` + buf.toString('base64') : null);
  let rec; try { rec = await CH.company(s.company.number); } catch (e) { rec = s.company; }
  if (!rec || rec.status !== 'active') { s.status = 'rejected'; s.reason = `Companies House says this company is ${rec ? rec.status : 'not found'}.`; s.verify = { result: 'rejected', checks: [{ k: 'company', state: 'fail', text: s.reason }], at: Date.now() }; save(); return; }
  s.company = rec;
  const r = await V.check({ buf, name: s.doc.name, image, record: rec, person: s.person || false, ai: MM_KEY ? ai : null });
  if (rec.insolvency || rec.liquidation) r.checks.push({ k: 'insolvency', state: 'warn', text: 'The company has insolvency or liquidation history.' });
  if (r.result === 'approved' && r.checks.some(c => c.state === 'warn')) r.result = 'review';
  s.verify = r; s.decidedAt = Date.now();
  if (r.result === 'approved') { s.status = 'verified'; s.verifiedAt = Date.now(); s.reason = ''; mail(u.email, 'Your business is verified', 'You can start selling', `${rec.name} (${rec.number}) is verified. Add your first products one by one, or upload them all at once from a spreadsheet.`, ['Open Seller Hub', (PUBLIC_URL || '') + '/sell']); }
  else if (r.result === 'rejected') { s.status = 'rejected'; s.reason = r.checks.filter(c => c.state === 'fail').map(c => c.text).join(' '); mail(u.email, 'We could not verify your business', 'Your document was not accepted', s.reason + '\n\nYou can upload a different document: the Certificate of Incorporation PDF you can download for free from Companies House works best.', ['Try again', (PUBLIC_URL || '') + '/sell']); }
  else { s.status = 'review'; for (const a of ADMINS) mail(a, `Seller to review: ${rec.name}`, 'A seller needs a quick check', `${u.name} <${u.email}> for ${rec.name} (${rec.number}).\n\n` + r.checks.filter(c => c.state !== 'ok').map(c => '• ' + c.text).join('\n'), ['Review', (PUBLIC_URL || '') + '/admin']); }
  save();
}

// ---------- pages with their own title (for Google and link previews) ----------
let INDEX = ''; const index = () => INDEX || (INDEX = fs.readFileSync(path.join(PUB, 'index.html'), 'utf8'));
function page(res, req, title, desc, img) {
  const u = base(req) + req.url.split('?')[0], h = index().replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`).replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${esc(desc)}">`)
    .replace('</head>', `<link rel="canonical" href="${esc(u)}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">${img ? `<meta property="og:image" content="${esc(img.startsWith('/') ? base(req) + img : img)}">` : ''}</head>`);
  res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache', ...HEAD }); res.end(h);
}
function staticFile(req, res, p) {
  if (p === '/robots.txt') { res.writeHead(200, { 'Content-Type': MIME['.txt'] }); return res.end(`User-agent: *\nDisallow: /api/\nDisallow: /sell\nDisallow: /admin\nSitemap: ${base(req)}/sitemap.xml\n`), true; }
  if (p === '/sitemap.xml') { const b = base(req), u = [b + '/', b + '/search', b + '/sell/start'].concat(Object.values(db.users).filter(verified).map(x => b + '/store/' + x.seller.slug), Object.values(db.products).filter(live).slice(0, 40000).map(x => b + '/p/' + x.id));
    res.writeHead(200, { 'Content-Type': MIME['.xml'] }); return res.end(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${u.map(x => `<url><loc>${esc(x)}</loc></url>`).join('')}</urlset>\n`), true; }
  if (p.startsWith('/img/')) { const f = path.join(IMG, path.basename(p)); if (/^[a-z0-9]+\.(jpg|png|webp)$/.test(path.basename(p)) && fs.existsSync(f)) { res.writeHead(200, { 'Content-Type': MIME[path.extname(f)], 'Cache-Control': 'public, max-age=31536000, immutable', ...HEAD }); return fs.createReadStream(f).pipe(res), true; } }
  if (p.startsWith('/vendor/')) { const f = path.join(__dirname, 'node_modules/pdfjs-dist/build', path.basename(p)); if (/^pdf(\.worker)?\.min\.mjs$/.test(path.basename(p)) && fs.existsSync(f)) { res.writeHead(200, { 'Content-Type': MIME['.mjs'], 'Cache-Control': 'public, max-age=604800', ...HEAD }); return fs.createReadStream(f).pipe(res), true; } }
  const f = path.join(PUB, path.normalize(p).replace(/^(\.\.[/\\])+/, '')); if (p !== '/' && f.startsWith(PUB) && fs.existsSync(f) && fs.statSync(f).isFile()) { res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': /\.(js|css)$/.test(f) ? 'no-cache' : 'public, max-age=86400', ...HEAD }); return fs.createReadStream(f).pipe(res), true; }
  return false;
}

// ---------- API ----------
async function api(req, res, p, q) {
  const M = (m, r) => req.method === m && (typeof r === 'string' ? p === r : r.test(p)), u = me(req), ip = ipOf(req);
  const need = () => { if (!u) throw E(401, 'Please log in first.'); return u; };
  const needSeller = () => { need(); if (!verified(u)) throw E(403, 'Your business needs to be verified first.'); return u; };
  const needAdmin = () => { if (!isAdmin(u)) throw E(403, 'Admins only'); return u; };

  if (M('GET', '/api/meta')) return send(res, 200, { cats: CATS, conds: CONDS, ship: SHIP, fee: FEE, payments: !!STRIPE, ch: CH.on(), ai: !!MM_KEY, mail: !!RESEND });
  if (M('GET', '/api/me')) return send(res, 200, { me: u ? pubUser(u) : null });
  if (M('POST', '/api/register')) { if (limited('reg' + ip, 20, 36e5)) throw E(429, 'Too many sign-ups. Try again later.'); const b = await json(req), email = clean(b.email, 120).toLowerCase(), name = clean(b.name, 60);
    if (!okEmail(email)) throw E(400, 'Please enter a valid e-mail.'); if (name.length < 2) throw E(400, 'Please enter your name.'); if (String(b.password || '').length < 8) throw E(400, 'Use at least 8 characters for your password.');
    if (db.users[email]) throw E(409, 'There is already an account with this e-mail. Log in instead.');
    const nu = db.users[email] = { email, name, pw: hashPw(String(b.password)), created: Date.now() }; save(); return send(res, 200, { me: pubUser(nu) }, { 'Set-Cookie': login(nu) }); }
  if (M('POST', '/api/login')) { const b = await json(req), email = clean(b.email, 120).toLowerCase(); if (limited('login' + ip, 30, 9e5)) throw E(429, 'Too many tries. Wait a few minutes.');
    const x = db.users[email]; if (!x || !checkPw(String(b.password || ''), x.pw)) throw E(401, 'Wrong e-mail or password.'); return send(res, 200, { me: pubUser(x) }, { 'Set-Cookie': login(x) }); }
  if (M('POST', '/api/logout')) { const t = cookies(req).ty; if (t) delete db.sessions[t]; save(); return send(res, 200, { ok: true }, { 'Set-Cookie': 'ty=; Path=/; Max-Age=0' }); }
  if (M('POST', '/api/forgot')) { const b = await json(req), email = clean(b.email, 120).toLowerCase(), x = db.users[email];
    if (x && !limited('fg' + email, 3, 36e5)) { const t = rid(24); db.resets[t] = { email, at: Date.now() }; save(); await mail(email, 'Reset your Tradeyard password', 'Reset your password', 'Use the button below within one hour to choose a new password. If you did not ask for this, you can ignore this e-mail.', ['Choose a new password', base(req) + '/reset?t=' + t]); }
    return send(res, 200, { ok: true }); }
  if (M('POST', '/api/reset')) { const b = await json(req), r = db.resets[b.token]; if (!r || Date.now() - r.at > 36e5) throw E(400, 'This link has expired. Ask for a new one.');
    if (String(b.password || '').length < 8) throw E(400, 'Use at least 8 characters.'); const x = db.users[r.email]; x.pw = hashPw(String(b.password)); delete db.resets[b.token]; for (const [t, s] of Object.entries(db.sessions)) if (s.email === x.email) delete db.sessions[t]; save(); return send(res, 200, { me: pubUser(x) }, { 'Set-Cookie': login(x) }); }

  // shop
  if (M('GET', '/api/products')) {
    const qq = clean(q.get('q'), 100).toLowerCase(), words = qq.split(/\s+/).filter(Boolean), cat = q.get('cat'), cond = q.get('cond'), min = +q.get('min') * 100 || 0, max = +q.get('max') * 100 || 0, sl = q.get('store');
    let list = Object.values(db.products).filter(live).filter(x => (!cat || x.category === cat) && (!cond || x.condition === cond) && (!min || x.price >= min) && (!max || x.price <= max) && (!sl || (store(x.seller) || {}).slug === sl));
    if (words.length) list = list.map(x => { const h = (x.title + ' ' + x.brand + ' ' + x.category).toLowerCase(), d = x.description.toLowerCase(); let s = 0; for (const w of words) { if (h.includes(w)) s += 3; else if (d.includes(w)) s += 1; else return null; } return [x, s]; }).filter(Boolean).sort((a, b) => b[1] - a[1]).map(a => a[0]);
    const sort = q.get('sort'); if (sort === 'low') list.sort((a, b) => a.price - b.price); else if (sort === 'high') list.sort((a, b) => b.price - a.price); else if (sort === 'new' || (!words.length && !sort)) list.sort((a, b) => b.created - a.created);
    list.sort((a, b) => (b.qty > 0) - (a.qty > 0));
    const pg = Math.max(1, parseInt(q.get('page'), 10) || 1), per = 48;
    return send(res, 200, { total: list.length, page: pg, pages: Math.max(1, Math.ceil(list.length / per)), items: list.slice((pg - 1) * per, pg * per).map(card) }); }
  let m;
  if ((m = req.method === 'GET' && p.match(/^\/api\/products\/([a-f0-9]{10})$/))) { const x = db.products[m[1]]; if (!x || (!live(x) && !(u && x.seller === u.email))) throw E(404, 'This item is no longer for sale.');
    const more = Object.values(db.products).filter(y => y.seller === x.seller && y.id !== x.id && live(y)).slice(0, 8).map(card); return send(res, 200, { product: pubProduct(x), more, watching: !!(u && (u.watch || []).includes(x.id)), watchers: Object.values(db.users).filter(w => (w.watch || []).includes(x.id)).length }); }
  if ((m = req.method === 'GET' && p.match(/^\/api\/stores\/([a-z0-9-]{1,40})$/))) { const s = Object.values(db.users).find(x => verified(x) && x.seller.slug === m[1]); if (!s) throw E(404, 'Store not found');
    return send(res, 200, { store: { ...store(s.email), about: s.seller.about || '', products: Object.values(db.products).filter(x => x.seller === s.email && live(x)).length } }); }
  if (M('GET', '/api/watch')) { need(); const ids = (u.watch || []).filter(i => db.products[i]); return send(res, 200, { items: ids.map(i => db.products[i]).filter(live).map(card) }); }
  if (M('POST', '/api/watch')) { need(); const b = await json(req), id = clean(b.id, 12); if (!db.products[id]) throw E(404, 'Item not found'); u.watch = (u.watch || []).filter(x => x !== id); if (b.on !== false) u.watch.unshift(id); u.watch = u.watch.slice(0, 500); save(); return send(res, 200, { watching: u.watch.includes(id) }); }
  if ((m = req.method === 'GET' && p.match(/^\/api\/stores\/([a-z0-9-]{1,40})\/feedback$/))) { const s = Object.values(db.users).find(x => verified(x) && x.seller.slug === m[1]); if (!s) throw E(404, 'Store not found');
    return send(res, 200, { feedback: (db.feedback || []).filter(f => f.seller === s.email).sort((a, b) => b.at - a.at).slice(0, 100).map(f => ({ stars: f.stars, text: f.text, by: f.byName, at: f.at, item: f.item })) }); }
  if ((m = req.method === 'POST' && p.match(/^\/api\/orders\/(TY[0-9A-F]{8})\/feedback$/))) { need(); const o = db.orders[m[1]]; if (!o || o.buyer !== u.email) throw E(404, 'Order not found'); const b = await json(req);
    const e = Object.keys(o.groups).find(k => (store(k) || {}).slug === b.store); const g = e && o.groups[e]; if (!g) throw E(404, 'Shop not found in this order');
    if (g.status !== 'dispatched') throw E(409, 'You can leave feedback once the shop has sent your parcel.'); const stars = Math.round(+b.stars); if (!(stars >= 1 && stars <= 5)) throw E(400, 'Pick 1 to 5 stars.');
    db.feedback = (db.feedback || []).filter(f => !(f.order === o.id && f.seller === e)); db.feedback.push({ order: o.id, seller: e, buyer: u.email, byName: (u.name || 'Buyer').split(' ')[0], stars, text: clean(b.text, 500), item: (o.lines.find(l => l.seller === e) || {}).title || '', at: Date.now() }); g.feedback = stars; save();
    return send(res, 200, { ok: true, rating: rating(e) }); }
  if (M('POST', '/api/basket')) { const b = await json(req), r = priceBasket(b.items); return send(res, 200, { lines: r.lines.map(l => ({ ...l, seller: undefined, store: store(l.seller).name, slug: store(l.seller).slug })), groups: Object.values(r.groups), probs: r.probs, items: r.items, shipping: r.shipping, total: r.total }); }
  if (M('POST', '/api/checkout')) { need(); if (!STRIPE) throw E(503, 'Payments are not switched on yet.'); if (limited('co' + u.email, 20, 36e5)) throw E(429, 'Too many tries. Wait a little.');
    const b = await json(req), r = priceBasket(b.items); if (!r.lines.length) throw E(400, 'Your basket is empty.');
    if (r.probs.length) return send(res, 409, { error: 'Some items changed since you added them. Your basket is updated.', probs: r.probs });
    const id = 'TY' + crypto.randomBytes(4).toString('hex').toUpperCase(), groups = {}; for (const [e, g] of Object.entries(r.groups)) groups[e] = { ...g, status: 'pending' };
    const o = db.orders[id] = { id, buyer: u.email, buyerName: u.name, lines: r.lines, groups, items: r.items, shipping: r.shipping, total: r.total, status: 'pending', created: Date.now() };
    const f = { mode: 'payment', customer_email: u.email, success_url: base(req) + '/orders/' + id + '?paid=1', cancel_url: base(req) + '/basket', 'metadata[order]': id, 'payment_intent_data[metadata][order]': id, 'shipping_address_collection[allowed_countries][0]': 'GB', 'phone_number_collection[enabled]': 'true' };
    let i = 0; for (const l of r.lines) { Object.assign(f, { [`line_items[${i}][quantity]`]: l.qty, [`line_items[${i}][price_data][currency]`]: 'gbp', [`line_items[${i}][price_data][unit_amount]`]: l.price, [`line_items[${i}][price_data][product_data][name]`]: l.title.slice(0, 120), [`line_items[${i}][price_data][product_data][description]`]: 'Sold by ' + store(l.seller).name }); i++; }
    for (const g of Object.values(r.groups)) { Object.assign(f, { [`line_items[${i}][quantity]`]: 1, [`line_items[${i}][price_data][currency]`]: 'gbp', [`line_items[${i}][price_data][unit_amount]`]: g.shipping, [`line_items[${i}][price_data][product_data][name]`]: 'Shipping from ' + g.store }); i++; }
    const s = await stripe('checkout/sessions', f); o.session = s.id; save(); return send(res, 200, { url: s.url, id }); }
  if (M('GET', '/api/orders')) { need(); return send(res, 200, { orders: Object.values(db.orders).filter(o => o.buyer === u.email && o.status !== 'pending' || (o.buyer === u.email && Date.now() - o.created < 864e5)).sort((a, b) => b.created - a.created).slice(0, 200).map(o => ({ id: o.id, status: o.status, total: o.total, created: o.created, n: o.lines.reduce((n, l) => n + l.qty, 0), img: (o.lines[0] || {}).img })) }); }
  if ((m = req.method === 'GET' && p.match(/^\/api\/orders\/(TY[0-9A-F]{8})$/))) { need(); let o = db.orders[m[1]]; if (!o || o.buyer !== u.email) throw E(404, 'Order not found'); o = await confirmOrder(o);
    return send(res, 200, { order: { id: o.id, status: o.status, created: o.created, paidAt: o.paidAt, items: o.items, shipping: o.shipping, total: o.total, address: o.address || null, parcels: Object.entries(o.groups).map(([e, g]) => ({ store: g.store, slug: g.slug, items: g.items, shipping: g.shipping, status: g.status, feedback: g.feedback || 0, tracking: g.tracking || '', carrier: g.carrier || '', dispatchedAt: g.dispatchedAt || 0, lines: o.lines.filter(l => l.seller === e).map(l => ({ pid: l.pid, title: l.title, qty: l.qty, price: l.price, img: l.img })) })) } }); }

  // becoming a seller
  if (M('GET', '/api/seller/search')) { need(); if (!CH.on()) throw E(503, 'Company checks are not switched on yet.'); if (limited('chs' + u.email, 60, 36e5)) throw E(429, 'Too many searches. Wait a little.'); return send(res, 200, { items: await CH.search(q.get('q') || '') }); }
  if (M('POST', '/api/seller/company')) { need(); if (!CH.on()) throw E(503, 'Company checks are not switched on yet.'); if (limited('chc' + u.email, 40, 36e5)) throw E(429, 'Too many tries. Wait a little.');
    if (verified(u)) throw E(400, 'Your business is already verified.');
    const b = await json(req), c = await CH.company(b.number); if (!c) throw E(404, 'Companies House has no company with this number.');
    if (c.status !== 'active') throw E(400, `Companies House says ${c.name} is ${c.status}. Only active companies can sell.`);
    const taken = Object.values(db.users).find(x => x.email !== u.email && x.seller && x.seller.company.number === c.number && ['verified', 'review'].includes(x.seller.status)); if (taken) throw E(409, 'This company already has a seller account. Ask its owner to add you.');
    const legal = clean(b.legalName, 80) || u.name, list = await CH.people(c.number), person = CH.matchPerson(legal, list);
    const storeName = clean(b.storeName, 60) || c.name.replace(/\s+(LIMITED|LTD\.?)$/i, '').replace(/\w\S*/g, w => w[0] + w.slice(1).toLowerCase());
    let slug = slugify(storeName); while (Object.values(db.users).some(x => x.email !== u.email && x.seller && x.seller.slug === slug)) slug = slugify(storeName).slice(0, 34) + '-' + rid(2).toLowerCase().replace(/[^a-z0-9]/g, 'x');
    u.seller = { ...(u.seller || {}), status: 'document', company: c, legalName: legal, person: person || null, people: list.length, storeName, slug, about: clean(b.about, 600), verify: null, reason: '' }; save();
    return send(res, 200, { seller: pubSeller(u.seller), personFound: !!person, officers: list.slice(0, 12).map(x => x.name) }); }
  if (M('POST', '/api/seller/document')) { need(); const s = u.seller; if (!s || !['document', 'rejected', 'review'].includes(s.status)) throw E(400, 'Check your company first.'); if (limited('doc' + u.email, 8, 864e5)) throw E(429, 'Too many uploads today. Try again tomorrow.');
    const b = await json(req, 22e6), buf = Buffer.from(String(b.file || ''), 'base64'), k = V.kind(buf); if (!k) throw E(400, 'Please upload a PDF, JPG, PNG or WebP file.'); if (buf.length > 12e6) throw E(413, 'The file is too big (12 MB at most).');
    const img = String(b.image || ''); if (img && !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(img)) throw E(400, 'bad page image');
    const f = 'doc-' + rid(12) + '.' + k; fs.writeFileSync(path.join(FILES, f), buf); let fi = null; if (img) { fi = f + '.page.txt'; fs.writeFileSync(path.join(FILES, fi), img.slice(0, 8e6)); }
    s.doc = { file: f, image: fi, kind: k, name: clean(b.name, 120) || 'document.' + k, size: buf.length, at: Date.now() }; s.status = 'checking'; s.submitted = Date.now(); save();
    await runCheck(u).catch(e => { s.status = 'review'; s.verify = { result: 'review', checks: [{ k: 'error', state: 'warn', text: 'The automatic check stopped part way, so a person will check it.' }], at: Date.now() }; save(); });
    return send(res, 200, { seller: pubSeller(u.seller) }); }
  if (M('POST', '/api/seller/profile')) { needSeller(); const b = await json(req); u.seller.storeName = clean(b.storeName, 60) || u.seller.storeName; u.seller.about = clean(b.about, 600); save(); return send(res, 200, { seller: pubSeller(u.seller) }); }

  // seller hub
  if (M('GET', '/api/seller/hub')) { needSeller(); const mine = Object.values(db.products).filter(x => x.seller === u.email), os = Object.values(db.orders).filter(o => o.groups[u.email] && o.status === 'paid');
    return send(res, 200, { balance: balance(u.email), listings: mine.length, active: mine.filter(x => x.status === 'active' && x.qty > 0).length, outOfStock: mine.filter(x => !x.qty).length, toSend: os.filter(o => o.groups[u.email].status === 'paid').length, sales: os.reduce((n, o) => n + o.groups[u.email].items, 0), orders: os.length, payouts: db.payouts.filter(x => x.seller === u.email).slice(-20).reverse() }); }
  if (M('GET', '/api/seller/products')) { needSeller(); return send(res, 200, { items: Object.values(db.products).filter(x => x.seller === u.email).sort((a, b) => b.updated - a.updated).map(x => ({ ...pubProduct(x), status: x.status, store: undefined })) }); }
  if (M('POST', '/api/seller/products')) { needSeller(); const b = await json(req, 2e5), old = b.id ? db.products[b.id] : null; if (b.id && (!old || old.seller !== u.email)) throw E(404, 'Listing not found');
    const { o, errs } = fixProduct(b, old || {}); if (errs.length) throw E(400, errs[0][0].toUpperCase() + errs[0].slice(1) + '.');
    if (Object.values(db.products).some(x => x.seller === u.email && x.sku === o.sku && x.id !== b.id)) throw E(409, `You already have a listing with SKU ${o.sku}. Use another SKU.`); const was = old ? old.price : 0; const r = upsert(u, o, b.id); if (b.status === 'paused' || b.status === 'active') r.p.status = b.status; save(); if (old) priceDrop(req, r.p, was); return send(res, 200, { product: pubProduct(r.p) }); }
  if ((m = p.match(/^\/api\/seller\/products\/([a-f0-9]{10})$/)) && ['DELETE', 'POST'].includes(req.method)) { needSeller(); const x = db.products[m[1]]; if (!x || x.seller !== u.email) throw E(404, 'Listing not found');
    if (req.method === 'DELETE') delete db.products[x.id]; else { const b = await json(req); if (b.status) x.status = b.status === 'paused' ? 'paused' : 'active'; if (b.qty != null) x.qty = Math.max(0, parseInt(b.qty, 10) || 0); if (b.price != null) { const pr = Math.round(+b.price * 100), was = x.price; if (pr >= 1) x.price = pr; priceDrop(req, x, was); } x.updated = Date.now(); } save(); return send(res, 200, { ok: true }); }
  if (M('POST', '/api/seller/images')) { needSeller(); if (limited('img' + u.email, 400, 36e5)) throw E(429, 'Too many photos at once. Wait a little.'); const buf = await body(req, 6e6), k = V.kind(buf); if (!k || k === 'pdf') throw E(400, 'Photos must be JPG, PNG or WebP.');
    const f = crypto.randomBytes(9).toString('hex') + '.' + k; fs.writeFileSync(path.join(IMG, f), buf); return send(res, 200, { url: '/img/' + f }); }
  if (M('GET', '/api/seller/template.csv')) { res.writeHead(200, { 'Content-Type': MIME['.csv'], 'Content-Disposition': 'attachment; filename="tradeyard-products-template.csv"' }); return res.end('\uFEFF' + CSV.TEMPLATE); }
  if (M('GET', '/api/seller/export.csv')) { needSeller(); const c = s => /[",\n]/.test(String(s)) ? '"' + String(s).replace(/"/g, '""') + '"' : String(s ?? '');
    const rows = Object.values(db.products).filter(x => x.seller === u.email).map(x => [x.sku, x.title, x.description, (x.price / 100).toFixed(2), x.qty, x.category, x.condition, x.brand, ...[0, 1, 2, 3].map(i => (x.images[i] || '').startsWith('/') ? base(req) + x.images[i] : (x.images[i] || ''))].map(c).join(','));
    res.writeHead(200, { 'Content-Type': MIME['.csv'], 'Content-Disposition': 'attachment; filename="my-tradeyard-products.csv"' }); return res.end('\uFEFF' + CSV.TEMPLATE.split('\r\n')[0] + '\r\n' + rows.join('\r\n') + '\r\n'); }
  if (M('POST', '/api/seller/bulk')) { needSeller(); const dry = q.get('dry') === '1', text = (await body(req, 8e6)).toString('utf8'), { cols, items } = CSV.records(text);
    if (!cols.includes('sku') || !cols.includes('title') || !cols.includes('price')) throw E(400, 'The file needs at least the columns sku, title and price. Download the template to see all columns.');
    if (items.length > 5000) throw E(400, 'Up to 5,000 products per file. Split the file in parts.');
    const rows = [], seen = new Set(); let add = 0, upd = 0, del = 0, bad = 0;
    for (const it of items) { const old = Object.values(db.products).find(x => x.seller === u.email && x.sku === it.sku);
      if (/^(d|delete)$/i.test(it.status || '')) { if (old) { del++; if (!dry) delete db.products[old.id]; rows.push({ row: it._row, sku: it.sku, action: 'delete' }); } continue; }
      const src = old ? { sku: old.sku, title: old.title, description: old.description, price: (old.price / 100).toFixed(2), quantity: old.qty, category: old.category, condition: old.condition, brand: old.brand, images: old.images, ...it } : it;
      if (old && ['image1', 'image2', 'image3', 'image4'].some(k => it[k])) src.images = undefined;
      const { o, errs } = fixProduct(src, old || {}); if (seen.has(o.sku)) errs.push('this SKU is twice in the file'); seen.add(o.sku);
      if (errs.length) { bad++; rows.push({ row: it._row, sku: it.sku || '', title: it.title || '', errors: errs }); continue; }
      if (old) upd++; else add++; rows.push({ row: it._row, sku: o.sku, title: o.title, price: o.price, qty: o.qty, action: old ? 'update' : 'add' });
      if (!dry) upsert(u, o, old && old.id); }
    if (!dry) save(); return send(res, 200, { dry, cols, add, update: upd, delete: del, errors: bad, rows: rows.slice(0, 1000) }); }
  if (M('GET', '/api/seller/orders')) { needSeller(); return send(res, 200, { orders: Object.values(db.orders).filter(o => o.groups[u.email] && o.status === 'paid').sort((a, b) => b.created - a.created).slice(0, 500).map(o => { const g = o.groups[u.email];
    return { id: o.id, created: o.created, paidAt: o.paidAt, buyer: o.buyerName, address: o.address, status: g.status, tracking: g.tracking || '', carrier: g.carrier || '', items: g.items, shipping: g.shipping, lines: o.lines.filter(l => l.seller === u.email).map(l => ({ title: l.title, sku: l.sku, qty: l.qty, price: l.price, img: l.img })) }; }) }); }
  if ((m = req.method === 'POST' && p.match(/^\/api\/seller\/orders\/(TY[0-9A-F]{8})\/dispatch$/))) { needSeller(); const o = db.orders[m[1]], g = o && o.groups[u.email]; if (!g || o.status !== 'paid') throw E(404, 'Order not found');
    const b = await json(req); g.status = 'dispatched'; g.tracking = clean(b.tracking, 60); g.carrier = clean(b.carrier, 40); g.dispatchedAt = Date.now(); save();
    mail(o.buyer, `Your order from ${g.store} is on its way`, 'Your parcel is on its way', `${g.store} has sent your items from order ${o.id}.` + (g.tracking ? `\n\n${g.carrier || 'Tracking'}: ${g.tracking}` : ''), ['See your order', base(req) + '/orders/' + o.id]); return send(res, 200, { ok: true }); }
  if (M('POST', '/api/seller/payout')) { needSeller(); const bl = balance(u.email); if (bl.available < 100) throw E(400, 'You need at least £1.00 available. Money becomes available when you mark an order as sent.');
    if (db.payouts.some(x => x.seller === u.email && x.status === 'requested')) throw E(400, 'You already asked for a payout. We will send it soon.');
    const x = { id: rid(6), seller: u.email, store: u.seller.storeName, amount: bl.available, status: 'requested', at: Date.now() }; db.payouts.push(x); save();
    for (const a of ADMINS) mail(a, `Payout request: ${u.seller.storeName} ${money(x.amount)}`, 'A seller asked for a payout', `${u.seller.company.name} (${u.seller.company.number}) asked for ${money(x.amount)}.`, ['Open admin', base(req) + '/admin']); return send(res, 200, { payout: x }); }

  // admin
  if (M('GET', '/api/admin/sellers')) { needAdmin(); return send(res, 200, { sellers: Object.values(db.users).filter(x => x.seller && x.seller.status !== 'document').sort((a, b) => (b.seller.submitted || 0) - (a.seller.submitted || 0)).map(x => ({ email: x.email, name: x.name, ...pubSeller(x.seller) })), payouts: db.payouts.filter(x => x.status === 'requested'),
    stats: { users: Object.keys(db.users).length, sellers: Object.values(db.users).filter(verified).length, products: Object.values(db.products).filter(live).length, orders: Object.values(db.orders).filter(o => o.status === 'paid').length, sales: Object.values(db.orders).filter(o => o.status === 'paid').reduce((n, o) => n + o.total, 0) } }); }
  if ((m = req.method === 'GET' && p.match(/^\/api\/admin\/doc\/(.+)$/))) { needAdmin(); const x = db.users[decodeURIComponent(m[1])]; if (!x || !x.seller || !x.seller.doc) throw E(404, 'No document');
    const f = path.join(FILES, x.seller.doc.file); res.writeHead(200, { 'Content-Type': { pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }[x.seller.doc.kind], 'Cache-Control': 'private, no-store', 'Content-Disposition': 'inline', ...HEAD }); return fs.createReadStream(f).pipe(res); }
  if ((m = req.method === 'POST' && p.match(/^\/api\/admin\/sellers\/(.+)$/))) { needAdmin(); const x = db.users[decodeURIComponent(m[1])], b = await json(req); if (!x || !x.seller) throw E(404, 'Seller not found');
    if (b.action === 'approve') { x.seller.status = 'verified'; x.seller.verifiedAt = Date.now(); x.seller.reason = ''; x.seller.by = u.email; mail(x.email, 'Your business is verified', 'You can start selling', `${x.seller.company.name} is verified. Add your products now.`, ['Open Seller Hub', base(req) + '/sell']); }
    else if (b.action === 'reject') { x.seller.status = 'rejected'; x.seller.reason = clean(b.reason, 300) || 'Your document could not be verified.'; x.seller.by = u.email; mail(x.email, 'We could not verify your business', 'Your document was not accepted', x.seller.reason + '\n\nYou can upload a different document.', ['Try again', base(req) + '/sell']); }
    else if (b.action === 'suspend') { x.seller.status = 'suspended'; x.seller.reason = clean(b.reason, 300) || 'Your seller account is suspended.'; }
    else if (b.action === 'recheck') { await runCheck(x); }
    else throw E(400, 'unknown action'); save(); return send(res, 200, { seller: pubSeller(x.seller) }); }
  if ((m = req.method === 'POST' && p.match(/^\/api\/admin\/payouts\/([\w-]+)$/))) { needAdmin(); const x = db.payouts.find(y => y.id === m[1]), b = await json(req); if (!x) throw E(404, 'Payout not found'); x.status = b.action === 'reject' ? 'rejected' : 'paid'; x.doneAt = Date.now(); save(); return send(res, 200, { payout: x }); }
  if (M('GET', '/api/test/outbox') && process.env.TEST_MODE) return send(res, 200, outbox);
  throw E(404, 'Not found');
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'), p = url.pathname;
  try {
    if (p.startsWith('/api/')) return await api(req, res, p, url.searchParams);
    if (req.method === 'GET' && staticFile(req, res, p)) return;
    let m;
    if ((m = p.match(/^\/p\/([a-f0-9]{10})/))) { const x = db.products[m[1]]; if (x && live(x)) return page(res, req, `${x.title} | ${money(x.price)} | Tradeyard`, `${x.title} from ${store(x.seller).name}, a verified UK business. ${money(x.price)} plus ${money(SHIP)} shipping however many you buy from this seller.`, x.images[0]); }
    if ((m = p.match(/^\/store\/([a-z0-9-]{1,40})/))) { const s = Object.values(db.users).find(x => verified(x) && x.seller.slug === m[1]); if (s) return page(res, req, `${s.seller.storeName} | Tradeyard`, `Shop ${s.seller.storeName} (${s.seller.company.name}, company no. ${s.seller.company.number}), a verified UK business on Tradeyard. Flat ${money(SHIP)} shipping per order.`); }
    if (p === '/sell/start') return page(res, req, 'Sell on Tradeyard | for UK registered businesses', 'Sell to UK buyers on a marketplace where every seller is a verified UK company. List one by one or upload a spreadsheet. Flat £5 shipping per order.');
    res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache', ...HEAD }); res.end(index());
  } catch (e) { if (!res.headersSent) send(res, e.code >= 400 && e.code < 600 ? e.code : 500, { error: e.code ? e.message : 'Something went wrong. Please try again.' }); if (!e.code) console.error(e); }
}).listen(PORT, () => console.log('Tradeyard on', PORT));
