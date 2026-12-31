// Whole-API test with fake Companies House, MiniMax, Stripe and Resend: bash tools/run.sh (starts mocks + server on :3920)
const fs = require('fs'), B = 'http://localhost:3920', MK = 'http://localhost:4701', D = '/tmp/tydocs/';
let ok = 0, nbad = 0; const t = (n, c, x) => { if (c) ok++; else { nbad++; console.log('FAIL', n, x === undefined ? '' : JSON.stringify(x).slice(0, 400)); } };
function client() { let ck = ''; const c = async (p, o = {}) => { const r = await fetch(B + p, { method: o.method || (o.body !== undefined || o.raw ? 'POST' : 'GET'), headers: { ...(ck ? { Cookie: ck } : {}), ...(o.raw ? { 'Content-Type': 'application/octet-stream' } : o.body !== undefined ? { 'Content-Type': 'application/json' } : {}) }, body: o.raw || (o.body !== undefined ? JSON.stringify(o.body) : undefined), redirect: 'manual' });
  const sc = r.headers.get('set-cookie'); if (sc) ck = sc.split(';')[0]; const txt = await r.text(); let j = null; try { j = JSON.parse(txt); } catch (_) {} return { s: r.status, j, txt, h: r.headers }; }; return c; }
const wait = ms => new Promise(r => setTimeout(r, ms));
const mock = async (p, b) => { if (p === '/mails') await wait(300); return mock0(p, b); };
const mock0 = (p, b) => fetch(MK + p, b ? { method: 'POST', body: JSON.stringify(b) } : {}).then(r => r.json());
const IMG = 'data:image/jpeg;base64,' + Buffer.from('fakejpegpage').toString('base64');
const doc = (f, image) => ({ name: f, file: fs.readFileSync(D + f).toString('base64'), image });
(async () => {
  const anon = client(), buyer = client(), sa = client(), sb = client(), sc = client(), sd = client(), adm = client();
  let r = await anon('/api/meta'); t('meta', r.j.ship === 500 && r.j.ch && r.j.payments && r.j.cats.length > 10, r.j);
  for (const [c, n, e] of [[buyer, 'Sam Buyer', 'sam@buyer.uk'], [sa, 'Amelia Penrose', 'amelia@harbour.uk'], [sb, 'Bob Smith', 'bob@northline.uk'], [sc, 'Iain MacLeod', 'iain@thistle.uk'], [sd, 'Copy Cat', 'copy@cat.uk'], [adm, 'Admin', 'admin@t.uk']]) { r = await c('/api/register', { body: { name: n, email: e, password: 'password123' } }); t('register ' + e, r.s === 200, r.j); }
  r = await anon('/api/register', { body: { name: 'X', email: 'sam@buyer.uk', password: 'password123' } }); t('duplicate e-mail refused', r.s === 400 || r.s === 409);
  r = await anon('/api/register', { body: { name: 'Shorty', email: 'x@y.uk', password: 'short' } }); t('short password refused', r.s === 400);
  r = await anon('/api/login', { body: { email: 'sam@buyer.uk', password: 'nope-nope' } }); t('wrong password', r.s === 401);

  // --- becoming a seller ---
  r = await anon('/api/seller/company', { body: { number: '12345678' } }); t('company check needs login', r.s === 401);
  r = await sa('/api/seller/search?q=harbour'); t('search Companies House by name', r.j.items.length === 1 && r.j.items[0].number === '12345678', r.j);
  r = await sa('/api/seller/company', { body: { number: '123' } }); t('short number padded but unknown -> 404', r.s === 404, r.j);
  r = await sa('/api/seller/company', { body: { number: 'ABC' } }); t('bad number format', r.s === 400, r.j);
  r = await sa('/api/seller/company', { body: { number: '11111111' } }); t('dissolved company refused', r.s === 400 && /dissolved/.test(r.j.error), r.j);
  r = await sa('/api/seller/company', { body: { number: '12345678', legalName: 'Amelia Penrose', storeName: 'Harbour Pottery' } });
  t('active company accepted, name matches director', r.s === 200 && r.j.personFound && r.j.seller.company.name === 'HARBOUR POTTERY LTD' && r.j.seller.status === 'document', r.j);
  t('resigned officers are not counted', !r.j.officers.includes('OLD, Person'), r.j.officers);
  r = await sa('/api/seller/products', { body: { sku: 'A', title: 'Test item', price: 5, quantity: 1, images: ['https://example.com/a.jpg'] } }); t('cannot list before verified', r.s === 403);
  r = await sa('/api/seller/document', { body: { name: 'x.txt', file: Buffer.from('hello world').toString('base64') } }); t('text file refused', r.s === 400, r.j);
  r = await sa('/api/seller/document', { body: doc('ai.png') }); t('AI-made picture rejected by its metadata', r.j.seller.status === 'rejected' && r.j.seller.verify.checks.some(c => c.k === 'metadata' && c.state === 'fail'), r.j.seller);
  await mock('/mock/vision', { companyNumber: '99999999', companyName: 'SOMEONE ELSE LTD', date: '1st January 2020' });
  r = await sa('/api/seller/document', { body: doc('wrong.pdf', IMG) }); t('certificate of another company rejected', r.j.seller.status === 'rejected' && r.j.seller.verify.checks.some(c => c.k === 'number' && c.state === 'fail'), r.j.seller);
  await mock('/mock/vision', { companyNumber: '12345678', companyName: 'HARBOUR POTTERY LTD', date: '3rd March 2019', aiGenerated: false, edited: false, genuine: true, confidence: 92, signs: [] });
  const vc0 = (await mock('/mock/visioncalls')).n;
  r = await sa('/api/seller/document', { body: doc('good.pdf', IMG) });
  { const lv = await mock('/mock/lastvision'), today = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' });
    t('AI gets room to think and answer (8000 + 2500 tokens)', lv && lv.max_tokens === 10500, lv && lv.max_tokens); t("AI is told today's date", lv && lv.prompt.includes("Today's date is " + today), lv && lv.prompt.slice(-160)); }
  t('genuine certificate: verified automatically', r.j.seller.status === 'verified' && r.j.seller.verify.result === 'approved', r.j.seller);
  t('every check passed', r.j.seller.verify.checks.every(c => c.state === 'ok') && ['number', 'name', 'date', 'wording', 'ai-look', 'person', 'metadata'].every(k => r.j.seller.verify.checks.some(c => c.k === k)), r.j.seller.verify.checks);
  t('the AI looked at the page image', (await mock('/mock/visioncalls')).n === vc0 + 1);
  let mails = await mock('/mails'); t('verified e-mail sent', mails.some(m => m.to === 'amelia@harbour.uk' && /verified/i.test(m.subject)));
  r = await sd('/api/seller/company', { body: { number: '12345678', legalName: 'Copy Cat' } }); t('same company cannot open a 2nd seller account', r.s === 409, r.j);
  // seller B: not an officer -> review -> admin approves
  r = await sb('/api/seller/company', { body: { number: '87654321', legalName: 'Bob Smith', storeName: 'Northline' } }); t('company found, name not an officer', r.s === 200 && !r.j.personFound, r.j);
  await mock('/mock/vision', { companyNumber: '87654321', companyName: 'NORTHLINE CLOTHING LIMITED', date: '10th June 2021', text: 'CERTIFICATE OF INCORPORATION OF A PRIVATE LIMITED COMPANY Company Number 87654321 The Registrar of Companies for England and Wales, hereby certifies that NORTHLINE CLOTHING LIMITED is this day incorporated under the Companies Act 2006 Given at Companies House, Cardiff, on 10th June 2021' });
  r = await sb('/api/seller/document', { body: doc('photo.png') }); t('not an officer -> a person reviews', r.j.seller.status === 'review' && r.j.seller.verify.checks.some(c => c.k === 'person' && c.state === 'warn'), r.j.seller);
  mails = await mock('/mails'); t('admin told about the review', mails.some(m => m.to === 'admin@t.uk' && /review/i.test(m.subject)));
  r = await sb('/api/admin/sellers'); t('admin list is admins only', r.s === 403);
  r = await sb('/api/admin/doc/' + encodeURIComponent('bob@northline.uk')); t('document download is admins only', r.s === 403);
  r = await adm('/api/admin/sellers'); t('admin sees sellers', r.s === 200 && r.j.sellers.length >= 2 && r.j.sellers.some(x => x.status === 'review'), r.j);
  r = await adm('/api/admin/doc/' + encodeURIComponent('bob@northline.uk')); t('admin can open the document', r.s === 200 && /image\/png/.test(r.h.get('content-type')));
  r = await adm('/api/admin/sellers/' + encodeURIComponent('bob@northline.uk'), { body: { action: 'approve' } }); t('admin approves', r.j.seller.status === 'verified', r.j);
  // seller C: AI says the page was made with AI
  await sc('/api/seller/company', { body: { number: 'SC123456', legalName: 'Iain MacLeod' } });
  await mock('/mock/vision', { companyNumber: 'SC123456', companyName: 'THISTLE TOOLS LTD', date: '21st September 2018', aiGenerated: true, genuine: false, confidence: 88, signs: ['letters melt into each other in the company name', 'seal is smudged'] });
  r = await sc('/api/seller/document', { body: doc('good.pdf', IMG) }); t('AI-looking page rejected', r.j.seller.status === 'rejected' && r.j.seller.verify.checks.some(c => c.k === 'ai-look' && c.state === 'fail' && /melt/.test(c.text)), r.j.seller.verify);
  await mock('/mock/vision', { aiGenerated: false, genuine: true, confidence: 90, signs: [] });
  r = await sa('/api/seller/document', { body: doc('good.pdf', IMG) }); t('verified sellers cannot re-upload', r.s === 400);

  // --- listings ---
  r = await sa('/api/seller/products', { body: { sku: 'MUG1', title: 'Blue mug', price: '8.50', quantity: 10 } }); t('photo needed', r.s === 400 && /photo/.test(r.j.error), r.j);
  r = await sa('/api/seller/images', { raw: fs.readFileSync(D + 'photo.png') }); t('photo upload', r.s === 200 && /^\/img\/[a-f0-9]+\.png$/.test(r.j.url), r.j); const im = r.j.url;
  r = await sa('/api/seller/images', { raw: fs.readFileSync(D + 'good.pdf') }); t('PDF is not a photo', r.s === 400);
  r = await anon(im); t('photo is served', r.s === 200);
  r = await sa('/api/seller/products', { body: { sku: 'MUG1', title: 'Blue stoneware mug', price: '£8.50', quantity: 10, category: 'Home & Garden', condition: 'new', images: [im], description: 'Glazed by hand.' } }); t('create listing', r.s === 200 && r.j.product.price === 850, r.j); const mug = r.j.product.id;
  r = await sa('/api/seller/products', { body: { sku: 'MUG1', title: 'Again', price: 1, quantity: 1, images: [im] } }); t('same SKU twice refused', r.s === 409);
  r = await sa('/api/seller/products', { body: { sku: 'BIG1', title: 'Large serving platter', price: 50, quantity: 2, category: 'Home & Garden', images: [im] } }); const platter = r.j.product.id;
  r = await sa('/api/seller/products', { body: { sku: 'CHEAP', title: 'Small coaster', price: 5, quantity: 100, category: 'Home & Garden', images: ['javascript:alert(1)', im] } }); t('only safe photo links kept', r.j.product.images.length === 1 && r.j.product.images[0] === im, r.j); const coaster = r.j.product.id;
  r = await sb('/api/seller/products/' + mug, { body: { price: 1 } }); t("cannot change another seller's listing", r.s === 404);
  r = await sb('/api/seller/products', { body: { id: mug, sku: 'X', title: 'Hijack', price: 1, quantity: 1 } }); t("cannot overwrite another seller's listing", r.s === 404);
  // bulk
  r = await sb('/api/seller/template.csv'); const tpl = r.txt; t('template download', /^\uFEFF?sku,title,description,price/.test(tpl));
  r = await sb('/api/seller/bulk?dry=1', { raw: tpl }); t('template rows pass the check', r.j.add === 2 && r.j.errors === 0 && r.j.dry, r.j);
  t('nothing saved on a dry run', (await sb('/api/seller/products')).j.items.length === 0);
  const bad = 'sku,title,price,quantity,image1\nOK1,Good row,3.00,5,https://example.com/a.jpg\nNOPRICE,No price,,5,https://example.com/a.jpg\nOK1,Duplicate,2,1,https://example.com/a.jpg\n,No sku,2,1,https://example.com/a.jpg\nNOIMG,No image,2,1,\n';
  r = await sb('/api/seller/bulk?dry=1', { raw: bad }); t('bad rows reported with row numbers', r.j.add === 1 && r.j.errors === 4 && r.j.rows.find(x => x.sku === 'NOPRICE').row === 3, r.j);
  const amz = 'TemplateType=fptcustom\tVersion=2024\nSKU\tProduct Name\tPrice\tQuantity\nitem_sku\titem_name\tstandard_price\tquantity\tmain_image_url\tbrand_name\tproduct_description\tcondition_type\nTEE-M\tOrganic T-shirt black M\t18.00\t25\thttps://example.com/tee.jpg\tNorthline\tHeavy organic cotton\tNew\nTEE-L\tOrganic T-shirt black L\t18.00\t0\thttps://example.com/tee.jpg\tNorthline\tHeavy organic cotton\tNew\n';
  r = await sb('/api/seller/bulk', { raw: amz }); t('Amazon flat file (tab-delimited, 3 header rows) imports', r.j.add === 2 && r.j.errors === 0, r.j);
  r = await sb('/api/seller/bulk', { raw: tpl }); t('template imports', r.j.add === 2, r.j);
  r = await sb('/api/seller/bulk', { raw: 'sku,title,price,quantity,status\nTEE-L,Organic T-shirt black L,19.50,4,\nMUG-BLUE-01,x,1,1,delete\n' }); t('same SKU updates, status=delete removes', r.j.update === 1 && r.j.delete === 1, r.j);
  r = await sb('/api/seller/products'); const items = r.j.items; t('bulk results saved', items.length === 3 && items.find(x => x.sku === 'TEE-L').price === 1950 && items.find(x => x.sku === 'TEE-L').qty === 4 && items.find(x => x.sku === 'TEE-L').brand === 'Northline', items.map(x => [x.sku, x.price, x.qty]));
  const tee = items.find(x => x.sku === 'TEE-M').id;
  r = await sb('/api/seller/export.csv'); t('export CSV', r.s === 200 && /TEE-M/.test(r.txt) && r.txt.split('\n').length >= 4);
  // shop
  r = await anon('/api/products?q=mug'); t('search finds the mug', r.j.items.some(x => x.id === mug) && r.j.items[0].store === 'Harbour Pottery', r.j);
  r = await anon('/api/products?cat=Clothing'); t('category filter', r.j.items.length >= 1 && r.j.items.every(x => x.store === 'Northline'), r.j);
  r = await anon('/api/products?min=40&max=60'); t('price filter', r.j.items.length === 1 && r.j.items[0].id === platter, r.j);
  r = await anon('/api/products/' + mug); t('product page shows verified company', r.j.product.store.company === 'HARBOUR POTTERY LTD' && r.j.product.store.number === '12345678' && r.j.more.length === 2, r.j);
  await sa('/api/seller/products/' + coaster, { body: { status: 'paused' } }); r = await anon('/api/products?q=coaster'); t('paused listing hidden', !r.j.items.length);
  r = await anon('/api/products/' + coaster); t('paused listing page 404', r.s === 404);
  await sa('/api/seller/products/' + coaster, { body: { status: 'active' } });
  r = await anon('/api/stores/harbour-pottery'); t('store page', r.j.store.name === 'Harbour Pottery' && r.j.store.products === 3, r.j);
  r = await anon('/api/products?store=harbour-pottery'); t('store listings', r.j.total === 3);

  // --- basket: £5 per seller, however much ---
  r = await anon('/api/basket', { body: { items: [{ id: coaster, qty: 1 }] } }); t('£5 of items from one seller: £5 shipping', r.j.items === 500 && r.j.shipping === 500 && r.j.total === 1000, r.j);
  r = await anon('/api/basket', { body: { items: [{ id: coaster, qty: 10 }] } }); t('£50 of items from one seller: still £5 shipping', r.j.items === 5000 && r.j.shipping === 500, r.j);
  r = await anon('/api/basket', { body: { items: [{ id: mug, qty: 3 }, { id: platter, qty: 1 }, { id: tee, qty: 2 }] } });
  t('two sellers: £5 each', r.j.groups.length === 2 && r.j.shipping === 1000 && r.j.items === 850 * 3 + 5000 + 3600 && r.j.total === 2550 + 5000 + 3600 + 1000, r.j);
  r = await anon('/api/basket', { body: { items: [{ id: platter, qty: 5 }] } }); t('more than in stock is flagged', r.j.probs[0].problem === 'stock' && r.j.probs[0].left === 2 && r.j.lines[0].qty === 2, r.j);
  r = await anon('/api/checkout', { body: { items: [{ id: mug, qty: 1 }] } }); t('checkout needs an account', r.s === 401);
  r = await buyer('/api/checkout', { body: { items: [{ id: platter, qty: 5 }] } }); t('checkout stops when stock changed', r.s === 409 && r.j.probs.length === 1, r.j);
  r = await buyer('/api/checkout', { body: { items: [{ id: mug, qty: 3 }, { id: platter, qty: 1 }, { id: tee, qty: 2 }] } }); t('checkout opens Stripe', r.s === 200 && /checkout\.example/.test(r.j.url), r.j); const oid = r.j.id;
  const sess = Object.values(await mock('/mock/sessions')).pop();
  t('Stripe: one shipping line per seller at £5', sess.lines.filter(l => /^Shipping from/.test(l.name)).length === 2 && sess.lines.filter(l => /^Shipping/.test(l.name)).every(l => l.a === 500 && l.q === 1), sess.lines);
  t('Stripe: total matches', sess.amount_total === 2550 + 5000 + 3600 + 1000 && sess.ship === 'GB', sess);
  r = await sa('/api/orders/' + oid); t("cannot see another person's order", r.s === 404);
  r = await buyer('/api/orders/' + oid); t('order confirmed after payment', r.j.order.status === 'paid' && r.j.order.parcels.length === 2 && r.j.order.address.lines.includes('SW1A 2AA'), r.j);
  r = await anon('/api/products/' + platter); t('stock goes down', r.j.product.qty === 1 && r.j.product.sold === 1, r.j.product);
  mails = await mock('/mails'); t('e-mails: buyer + each seller', mails.some(m => m.to === 'sam@buyer.uk' && m.subject.includes(oid)) && mails.some(m => m.to === 'amelia@harbour.uk' && m.subject.includes('New order')) && mails.some(m => m.to === 'bob@northline.uk' && m.subject.includes('New order')));
  r = await buyer('/api/orders'); t('order list', r.j.orders[0].id === oid && r.j.orders[0].n === 6, r.j);
  // seller sends, gets paid
  r = await sa('/api/seller/orders'); const so = r.j.orders[0]; t('seller sees only their part', so.lines.length === 2 && so.items === 7550 && so.shipping === 500 && so.address.name === 'Sam Buyer', so);
  r = await sa('/api/seller/hub'); t('money waits until the order is sent', r.j.balance.available === 0 && r.j.balance.pending === 8050 && r.j.toSend === 1, r.j);
  r = await sa('/api/seller/payout', { body: {} }); t('no payout with nothing available', r.s === 400);
  r = await sa(`/api/seller/orders/${oid}/dispatch`, { body: { carrier: 'Royal Mail', tracking: 'AB123456789GB' } }); t('mark as sent', r.s === 200);
  mails = await mock('/mails'); t('buyer told with tracking', mails.some(m => m.to === 'sam@buyer.uk' && /on its way/.test(m.subject) && m.html.includes('AB123456789GB')));
  r = await buyer('/api/orders/' + oid); t('buyer sees tracking', r.j.order.parcels.find(p => p.store === 'Harbour Pottery').tracking === 'AB123456789GB');
  r = await sa('/api/seller/hub'); t('available after sending (items + £5 shipping)', r.j.balance.available === 8050, r.j.balance);
  r = await sa('/api/seller/payout', { body: {} }); t('payout requested', r.j.payout.amount === 8050);
  r = await sa('/api/seller/payout', { body: {} }); t('only one open payout', r.s === 400);
  r = await adm('/api/admin/sellers'); const po = r.j.payouts[0]; t('admin sees the payout', po && po.amount === 8050);
  await adm('/api/admin/payouts/' + po.id, { body: { action: 'paid' } }); r = await sa('/api/seller/hub'); t('paid out', r.j.balance.available === 0 && r.j.balance.paidOut === 8050, r.j.balance);
  r = await buyer(`/api/seller/orders/${oid}/dispatch`, { body: {} }); t('buyers cannot dispatch', r.s === 403);
  // feedback: only after the parcel is sent; the shop shows the average
  r = await buyer(`/api/orders/${oid}/feedback`, { body: { store: 'northline', stars: 5 } }); t('no feedback before the parcel is sent', r.s === 409 || r.s === 404, r.j);
  const hslug = (await buyer('/api/orders/' + oid)).j.order.parcels.find(p => p.store === 'Harbour Pottery').slug;
  r = await buyer(`/api/orders/${oid}/feedback`, { body: { store: hslug, stars: 9 } }); t('stars must be 1 to 5', r.s === 400);
  r = await buyer(`/api/orders/${oid}/feedback`, { body: { store: hslug, stars: 4, text: 'Lovely mugs, well packed' } }); t('buyer rates the shop', r.s === 200 && r.j.rating.stars === 4 && r.j.rating.count === 1, r.j);
  r = await buyer(`/api/orders/${oid}/feedback`, { body: { store: hslug, stars: 5, text: 'Even better' } }); t('feedback can be updated, not doubled', r.j.rating.stars === 5 && r.j.rating.count === 1, r.j);
  r = await anon('/api/stores/' + hslug + '/feedback'); t('shop page lists feedback', r.j.feedback.length === 1 && r.j.feedback[0].text === 'Even better' && r.j.feedback[0].by === 'Sam', r.j);
  r = await anon('/api/products/' + mug); t('product shows the shop rating', r.j.product.store.rating.stars === 5, r.j.product.store);
  r = await sa(`/api/orders/${oid}/feedback`, { body: { store: hslug, stars: 1 } }); t('others cannot rate this order', r.s === 404);
  // watchlist and price drops
  r = await buyer('/api/watch', { body: { id: mug } }); t('watch an item', r.j.watching === true);
  r = await buyer('/api/products/' + mug); t('product knows I watch it', r.j.watching === true && r.j.watchers === 1, r.j);
  r = await buyer('/api/watch'); t('watchlist lists it', r.j.items.some(x => x.id === mug), r.j);
  r = await sa('/api/seller/products/' + mug, { body: { price: 5 } }); mails = await mock('/mails'); t('watchers told about a price drop', mails.some(m => m.to === 'sam@buyer.uk' && /Price drop/.test(m.subject)), mails.slice(-2));
  await sa('/api/seller/products/' + mug, { body: { price: 8.5 } }); r = await buyer('/api/watch', { body: { id: mug, on: false } }); r = await buyer('/api/watch'); t('unwatch', !r.j.items.some(x => x.id === mug));

  // admin suspends -> listings disappear
  await adm('/api/admin/sellers/' + encodeURIComponent('bob@northline.uk'), { body: { action: 'suspend', reason: 'test' } }); r = await anon('/api/products?cat=Clothing'); t('suspended seller hidden', !r.j.items.some(x => x.id === tee), r.j);
  await adm('/api/admin/sellers/' + encodeURIComponent('bob@northline.uk'), { body: { action: 'approve' } });
  // pages for Google
  r = await anon('/p/' + mug); t('product page title for Google', /<title>Blue stoneware mug \| £8\.50 \| Tradeyard<\/title>/.test(r.txt) && /og:image/.test(r.txt), r.txt.slice(0, 600));
  r = await anon('/store/harbour-pottery'); t('store page title', /<title>Harbour Pottery \| Tradeyard<\/title>/.test(r.txt) && /12345678/.test(r.txt));
  r = await anon('/sitemap.xml'); t('sitemap lists products and shops', r.txt.includes('/p/' + mug) && r.txt.includes('/store/harbour-pottery'));
  r = await anon('/robots.txt'); t('robots', /Sitemap:/.test(r.txt) && /Disallow: \/api\//.test(r.txt));
  r = await anon('/vendor/pdf.min.mjs'); t('pdf.js served', r.s === 200);
  r = await anon('/api/../server.js'); t('no path tricks', r.s === 404 || !/createServer/.test(r.txt));
  // password reset
  await anon('/api/forgot', { body: { email: 'sam@buyer.uk' } }); mails = await mock('/mails'); const rm = mails.filter(m => m.to === 'sam@buyer.uk' && /Reset/.test(m.subject)).pop(); const tok = rm && rm.html.match(/reset\?t=([\w-]+)/)[1];
  r = await anon('/api/reset', { body: { token: tok, password: 'newpassword1' } }); t('reset password', r.s === 200);
  r = await anon('/api/login', { body: { email: 'sam@buyer.uk', password: 'newpassword1' } }); t('log in with the new password', r.s === 200);
  r = await anon('/api/reset', { body: { token: tok, password: 'again12345' } }); t('reset link works once', r.s === 400);
  console.log('ok', ok, 'bad', nbad); process.exit(nbad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
