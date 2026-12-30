// Tradeyard seller side: "Sell on Tradeyard" page, business verification (Companies House + registration document),
// Seller Hub (listings, add/edit, bulk upload from CSV or tab-delimited files, orders, payouts, shop details) and admin.
const hubTabs = on => `<nav class="tabs" aria-label="Seller Hub">${[['/sell', 'Overview'], ['/sell/listings', 'Listings'], ['/sell/new', 'Add a listing'], ['/sell/bulk', 'Bulk upload'], ['/sell/orders', 'Orders'], ['/sell/shop', 'Shop details']].map(([h, t]) => `<a href="${h}" data-nav class="${on === h ? 'on' : ''}">${t}</a>`).join('')}</nav>`;
const sellerOk = () => ME && ME.seller && ME.seller.status === 'verified';
const needSeller = () => { if (need()) return true; if (!sellerOk()) { go('/sell', true); return true; } return false; };
const fileB64 = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = no; r.readAsDataURL(f); });

function sellStart() {
  title('Sell on Tradeyard');
  $('#view').innerHTML = `<section class="sellhero"><div><h1>Sell to UK buyers who know you're a real business.</h1><p style="font-size:1.1rem">Tradeyard only lets UK registered companies sell, so buyers trust every shop. List your products one by one, or upload your whole range from a spreadsheet, the same way you would on Amazon.</p>
      <div class="row" style="margin-top:18px"><a class="btn vis" href="/sell" data-nav>Verify my business</a><a class="btn" style="background:transparent;color:#fff;border-color:#6f9480" href="/help#verify" data-nav>How we check</a></div></div>
    <ul class="need" aria-label="What you need"><li><b>Your company number</b><br>from Companies House, like 01234567</li><li><b>Your name on the company</b><br>as a director, secretary or owner</li><li><b>Your Certificate of Incorporation</b><br>the PDF from Companies House</li><li><b>About 5 minutes</b><br>most shops are checked straight away</li></ul></section>
    <div class="facts" style="margin-top:30px"><div><b>Flat ${money(META.ship)} shipping, paid to you</b><span>Buyers pay ${money(META.ship)} per order from your shop, however much they buy. You keep it.</span></div><div><b>Bulk upload</b><span>CSV or tab-delimited files. Amazon and eBay column names work too.</span></div><div><b>${META.fee ? Math.round(META.fee * 100) + '% fee per sale' : 'No listing fees'}</b><span>${META.fee ? 'Nothing to pay until you sell.' : 'Free to list and free to sell while we launch.'}</span></div></div>
    <section class="sec"><h2>How it works</h2><div class="grid2"><div class="panel"><h3>1. Verify your business</h3><p class="dim" style="margin:0">Enter your company number. We check it with Companies House and match your name to the company's officers. Then upload your registration document.</p></div>
      <div class="panel"><h3>2. List your products</h3><p class="dim" style="margin:0">Add photos, price and stock. Or download our template, fill it in, and upload hundreds of products at once.</p></div>
      <div class="panel"><h3>3. Send your orders</h3><p class="dim" style="margin:0">We e-mail you each order with the buyer's address. Mark it as sent with a tracking number and the buyer is told.</p></div>
      <div class="panel"><h3>4. Get paid</h3><p class="dim" style="margin:0">Your balance grows as you send orders. Ask for a payout from Seller Hub.</p></div></div></section>`;
}

async function sell() {
  if (need()) return; title('Seller Hub');
  try { ME = (await api('me')).me; header(); } catch (_) {}
  const s = ME.seller;
  if (!s || s.status === 'document' && !s.company) return onboardCompany();
  if (s.status === 'document' || s.status === 'rejected') return onboardDoc();
  if (['checking', 'review', 'suspended'].includes(s.status)) return onboardStatus();
  return hub();
}
const steps = n => `<div class="steps">${['Your company', 'Registration document', 'Checked'].map((t, i) => `<span class="${i + 1 === n ? 'on' : i + 1 < n ? 'done' : ''}">${i + 1}. ${t}</span>`).join('')}</div>`;
function onboardCompany() {
  if (!META.ch) { $('#view').innerHTML = `<div class="panel narrow"><h1 style="font-size:1.8rem">Selling opens soon</h1><p>Business checks with Companies House are being switched on. Please come back shortly.</p></div>`; return; }
  $('#view').innerHTML = `<div class="panel" style="max-width:720px;margin:0 auto">${steps(1)}<h1 style="font-size:1.9rem">Which company are you selling for?</h1><p class="dim">Only companies registered at Companies House and still active can sell on Tradeyard.</p>
    <label for="cq">Company number or name</label><div class="row" style="flex-wrap:nowrap"><input id="cq" type="text" placeholder="e.g. 01234567 or Harbour Pottery Ltd" autocomplete="organization"><button class="btn" id="cfind" type="button">Find</button></div><ul class="results" id="cres" hidden></ul>
    <div id="cpick"></div></div>`;
  const pick = async no => { $('#cres').hidden = true; $('#cpick').innerHTML = `<p class="dim">Checking ${esc(no)} with Companies House…</p>`;
    $('#cpick').innerHTML = `<form id="cf"><input type="hidden" id="cno" value="${esc(no)}"><label for="ln">Your full name <small>as it appears at Companies House</small></label><input id="ln" type="text" value="${esc(ME.name)}" autocomplete="name" required>
      <label for="sn">Shop name <small>shown to buyers; leave empty to use your company name</small></label><input id="sn" type="text" maxlength="60"><label for="ab">About your shop <small>optional</small></label><textarea id="ab" maxlength="600" style="min-height:80px"></textarea>
      <button class="btn go" style="margin-top:16px">Check my company</button><p class="err" id="cerr"></p></form>`;
    $('#cf').onsubmit = async e => { e.preventDefault(); const b = $('#cf button'); b.disabled = true; b.textContent = 'Checking with Companies House…';
      try { const j = await api('seller/company', { body: { number: $('#cno').value, legalName: $('#ln').value, storeName: $('#sn').value, about: $('#ab').value } }); ME.seller = j.seller;
        if (!j.personFound) toast("We couldn't match your name to the company's officers. A person will check your shop."); onboardDoc(j); } catch (er) { $('#cerr').textContent = er.message; b.disabled = false; b.textContent = 'Check my company'; } }; };
  const find = async () => { const v = $('#cq').value.trim(); if (!v) return; const asNo = v.toUpperCase().replace(/\s/g, '');
    if (/^([A-Z]{2}\d{6}|\d{6,8})$/.test(asNo)) return pick(asNo);
    try { const r = await api('seller/search?q=' + encodeURIComponent(v)); $('#cres').hidden = false; $('#cres').innerHTML = r.items.length ? r.items.map(c => `<li><button type="button" data-no="${esc(c.number)}" ${c.status !== 'active' ? 'disabled' : ''}><b>${esc(c.name)}</b> · ${esc(c.number)} ${c.status !== 'active' ? `<span class="pill bad">${esc(c.status)}</span>` : ''}<br><small class="dim">${esc(c.address)}</small></button></li>`).join('') : '<li style="padding:10px 12px">No companies found. Try the company number.</li>';
      $$('#cres button[data-no]').forEach(b => b.onclick = () => pick(b.dataset.no)); } catch (e) { toast(e.message); } };
  $('#cfind').onclick = find; $('#cq').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); find(); } };
}
async function pageImage(file) { // page 1 of a PDF as a picture, so the AI can look at it
  const pdfjs = await import('/vendor/pdf.min.mjs'); pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.mjs';
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise, pg = await doc.getPage(1), v0 = pg.getViewport({ scale: 1 }), sc = Math.min(2.5, 1600 / v0.width), v = pg.getViewport({ scale: sc });
  const c = document.createElement('canvas'); c.width = v.width; c.height = v.height; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); await pg.render({ canvasContext: x, viewport: v, canvas: c }).promise; return c.toDataURL('image/jpeg', 0.88);
}
async function photoImage(file) { // a photo or scan as a JPEG of at most 1800px, so the AI can read it quickly
  const b = await createImageBitmap(file), sc = Math.min(1, 1800 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.round(b.width * sc); c.height = Math.round(b.height * sc);
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.88);
}
function onboardDoc(j) {
  const s = ME.seller, c = s.company;
  $('#view').innerHTML = `<div class="panel" style="max-width:720px;margin:0 auto">${steps(2)}${s.status === 'rejected' ? `<div class="co-card" style="border-left-color:var(--red)"><b class="bad-t">Your last document was not accepted.</b><p style="margin:6px 0 0">${esc(s.reason)}</p></div>` : ''}
    <div class="co-card"><b>${esc(c.name)}</b> · ${esc(c.number)} <span class="pill ok">Active</span><div class="dim" style="font-size:.9rem">${esc(c.address)}${c.created ? ' · incorporated ' + new Date(c.created).toLocaleDateString('en-GB') : ''}</div>
      <div style="font-size:.9rem;margin-top:6px">${s.person ? `<span class="ok-t">✓ ${esc(s.person.name)} is listed as ${esc(s.person.role)}.</span>` : `<span class="bad-t">Your name (${esc(s.legalName)}) is not on the company's list of officers, so a person will check your shop.</span>`} <a href="#" id="chg">Change company</a></div></div>
    <h1 style="font-size:1.7rem;margin-top:18px">Upload your company registration document</h1><p class="dim">The best document is your <b>Certificate of Incorporation</b>. You can download it free from Companies House: search your company on <a href="https://find-and-update.company-information.service.gov.uk/company/${esc(c.number)}/filing-history" target="_blank" rel="noopener">Find and update company information</a>, open Filing history and download the incorporation document. Upload the PDF as it is, or a clear photo or scan.</p>
    <div class="drop" id="drop" tabindex="0" role="button" aria-label="Choose your document"><b>Choose a file</b> or drop it here<br><span class="dim">PDF, JPG, PNG or WebP, up to 12 MB</span></div><input type="file" id="df" accept="application/pdf,image/jpeg,image/png,image/webp" hidden>
    <p id="dname" class="dim"></p><button class="btn go" id="dgo" type="button" disabled>Check my document</button><p class="err" id="derr"></p></div>`;
  $('#chg').onclick = e => { e.preventDefault(); ME.seller = null; onboardCompany(); };
  let file = null; const take = f => { if (!f) return; if (f.size > 12e6) return toast('That file is over 12 MB.'); file = f; $('#dname').textContent = 'Selected: ' + f.name + ' (' + Math.round(f.size / 1024) + ' KB)'; $('#dgo').disabled = false; };
  $('#drop').onclick = () => $('#df').click(); $('#drop').onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#df').click(); } }; $('#df').onchange = () => take($('#df').files[0]);
  $('#drop').ondragover = e => { e.preventDefault(); $('#drop').classList.add('over'); }; $('#drop').ondragleave = () => $('#drop').classList.remove('over'); $('#drop').ondrop = e => { e.preventDefault(); $('#drop').classList.remove('over'); take(e.dataTransfer.files[0]); };
  $('#dgo').onclick = async () => { $('#dgo').disabled = true; $('#dgo').textContent = 'Checking your document… this takes up to a minute'; $('#derr').textContent = '';
    try { let image = ''; if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) image = await pageImage(file).catch(() => ''); else image = await photoImage(file).catch(() => '');
      const r = await api('seller/document', { body: { name: file.name, file: await fileB64(file), image } }); ME.seller = r.seller; header(); onboardStatus(true); }
    catch (e) { $('#derr').textContent = e.message; $('#dgo').disabled = false; $('#dgo').textContent = 'Check my document'; } };
}
const checksList = v => v && v.checks ? `<ul class="checks">${v.checks.map(c => `<li class="${c.state}"><i aria-hidden="true">${c.state === 'ok' ? '✓' : c.state === 'warn' ? '!' : '✕'}</i><span>${esc(c.text)}</span></li>`).join('')}</ul>` : '';
function onboardStatus(fresh) {
  const s = ME.seller;
  if (s.status === 'verified') { $('#view').innerHTML = `<div class="panel" style="max-width:720px;margin:0 auto">${steps(3)}<h1 style="font-size:1.9rem">You're verified. Welcome to Tradeyard!</h1><p>${esc(s.company.name)} can now sell. Buyers will see the ✓ Verified UK business badge on your shop.</p>${checksList(s.verify)}<div class="row"><a class="btn go" href="/sell/new" data-nav>Add your first listing</a><a class="btn" href="/sell/bulk" data-nav>Upload a spreadsheet</a></div></div>`; return; }
  if (s.status === 'rejected') return onboardDoc();
  $('#view').innerHTML = `<div class="panel" style="max-width:720px;margin:0 auto">${steps(3)}<h1 style="font-size:1.9rem">${s.status === 'suspended' ? 'Your seller account is suspended' : 'A person is checking your business'}</h1>
    <p>${s.status === 'suspended' ? esc(s.reason) : `Most of the checks passed, but a few need a person to look. We'll e-mail you at <b>${esc(ME.email)}</b>, usually within one working day.`}</p>${checksList(s.verify)}
    ${s.status === 'review' ? '<p class="dim">Something wrong? You can upload a clearer document.</p><button class="btn" id="again" type="button">Upload a different document</button>' : ''}</div>`;
  if ($('#again')) $('#again').onclick = () => onboardDoc();
}

async function hub() {
  const h = await api('seller/hub'), s = ME.seller, b = h.balance;
  $('#view').innerHTML = `<div class="row between"><div><h1 style="margin:0">Seller Hub</h1><div class="ps" style="font-size:.95rem;margin-top:4px"><span class="vtick">✓</span>${esc(s.storeName)} · ${esc(s.company.name)} · ${esc(s.company.number)}</div></div><a class="btn" href="/store/${esc(s.slug)}" data-nav>View my shop</a></div>
    ${hubTabs('/sell')}<div class="stats"><div><b>${money(h.sales)}</b><span>sales (items)</span></div><div><b>${h.toSend}</b><span>orders to send</span></div><div><b>${h.active}</b><span>live listings${h.outOfStock ? ` · ${h.outOfStock} out of stock` : ''}</span></div><div><b>${money(b.available)}</b><span>available to pay out${b.pending ? ` · ${money(b.pending)} after you send orders` : ''}</span></div></div>
    ${h.listings ? '' : `<div class="panel" style="margin-bottom:18px"><h2>Add your products</h2><p class="dim">List one product at a time, or download the template and upload everything at once.</p><div class="row"><a class="btn go" href="/sell/new" data-nav>Add a listing</a><a class="btn" href="/sell/bulk" data-nav>Bulk upload</a></div></div>`}
    <div class="grid2"><div class="panel"><h2>Payouts</h2><p class="dim">Money from an order becomes available when you mark it as sent${b.fee ? `, after the ${Math.round(b.fee * 100)}% Tradeyard fee` : ''}.</p><button class="btn go" id="po" type="button" ${b.available >= 100 ? '' : 'disabled'}>Ask for a payout of ${money(b.available)}</button><p class="err" id="poerr"></p>
      ${h.payouts.length ? `<table class="tbl" style="margin-top:10px"><tbody>${h.payouts.map(x => `<tr><td>${new Date(x.at).toLocaleDateString('en-GB')}</td><td>${money(x.amount)}</td><td>${pill(x.status === 'requested' ? 'pending' : x.status === 'paid' ? 'paid' : 'rejected')}</td></tr>`).join('')}</tbody></table>` : ''}</div>
      <div class="panel"><h2>Shipping</h2><p>Buyers pay you <b>${money(META.ship)}</b> per order, however many of your items they buy. Pack everything from one order in one parcel.</p><a href="/sell/orders" data-nav>See orders to send</a></div></div>`;
  $('#po').onclick = async () => { try { await api('seller/payout', { body: {} }); toast('Payout requested'); hub(); } catch (e) { $('#poerr').textContent = e.message; } };
}
async function listings() {
  if (needSeller()) return; title('Listings'); const r = await api('seller/products');
  $('#view').innerHTML = `<h1>Listings</h1>${hubTabs('/sell/listings')}<div class="row between" style="margin-bottom:12px"><label class="sr" for="lf">Search your listings</label><input id="lf" type="search" placeholder="Search by title or SKU" style="max-width:320px"><div class="row"><a class="btn sm" href="/api/seller/export.csv">Download all as CSV</a><a class="btn sm go" href="/sell/new" data-nav>Add a listing</a></div></div>
    ${r.items.length ? `<div class="tblwrap"><table class="tbl"><thead><tr><th></th><th>Title</th><th>SKU</th><th>Price £</th><th>Stock</th><th>Sold</th><th>Status</th><th></th></tr></thead><tbody>${r.items.map(p => `<tr data-id="${p.id}" data-s="${esc((p.title + ' ' + p.sku).toLowerCase())}"><td><img src="${esc(p.images[0] || '')}" alt=""></td><td><a href="/p/${p.id}" data-nav>${esc(p.title)}</a></td><td>${esc(p.sku)}</td>
      <td><label class="sr" for="pr${p.id}">Price</label><input id="pr${p.id}" class="ip" type="number" step="0.01" min="0.01" value="${(p.price / 100).toFixed(2)}"></td><td><label class="sr" for="qt${p.id}">Stock</label><input id="qt${p.id}" class="iq" type="number" min="0" value="${p.qty}"></td><td>${p.sold}</td>
      <td><button class="btn sm tog" type="button">${p.status === 'active' ? 'Live' : 'Paused'}</button></td><td class="row" style="flex-wrap:nowrap"><a class="btn sm" href="/sell/edit/${p.id}" data-nav>Edit</a><button class="btn sm danger del" type="button" aria-label="Delete">Delete</button></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No listings yet.</div>'}`;
  $('#lf') && ($('#lf').oninput = () => { const v = $('#lf').value.toLowerCase(); $$('tr[data-id]').forEach(tr => tr.hidden = v && !tr.dataset.s.includes(v)); });
  $$('tr[data-id]').forEach(tr => { const id = tr.dataset.id, up = async b => { try { await api('seller/products/' + id, { body: b }); toast('Saved'); } catch (e) { toast(e.message); } };
    tr.querySelector('.ip').onchange = e => up({ price: e.target.value }); tr.querySelector('.iq').onchange = e => up({ qty: e.target.value });
    tr.querySelector('.tog').onclick = async e => { const live = e.target.textContent === 'Live'; await up({ status: live ? 'paused' : 'active' }); e.target.textContent = live ? 'Paused' : 'Live'; };
    tr.querySelector('.del').onclick = async () => { if (!confirm('Delete this listing?')) return; await api('seller/products/' + id, { method: 'DELETE' }); tr.remove(); toast('Deleted'); }; });
}
async function editor(id) {
  if (needSeller()) return; let p = { sku: '', title: '', description: '', price: '', qty: 1, category: '', condition: 'new', brand: '', images: [] };
  if (id) { const r = await api('seller/products'); const x = r.items.find(y => y.id === id); if (!x) { $('#view').innerHTML = '<div class="empty">Listing not found.</div>'; return; } p = { ...x, price: (x.price / 100).toFixed(2) }; }
  title(id ? 'Edit listing' : 'Add a listing'); let imgs = p.images.slice();
  $('#view').innerHTML = `<h1>${id ? 'Edit listing' : 'Add a listing'}</h1>${hubTabs(id ? '/sell/listings' : '/sell/new')}<form id="pf" class="panel" style="max-width:820px">
    <label>Photos <small>up to 8; the first one is the main photo</small></label><div class="imgs" id="imgs"></div><input type="file" id="pi" accept="image/jpeg,image/png,image/webp" multiple hidden>
    <label for="pt">Title</label><input id="pt" type="text" maxlength="140" value="${esc(p.title)}" required placeholder="What it is, brand, size, colour">
    <div class="grid2"><div><label for="pp">Price (£)</label><input id="pp" type="number" step="0.01" min="0.01" value="${esc(p.price)}" required></div><div><label for="pq">Quantity in stock</label><input id="pq" type="number" min="0" value="${esc(p.qty)}" required></div></div>
    <div class="grid2"><div><label for="pc">Category</label><select id="pc">${META.cats.map(c => `<option ${p.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div><div><label for="pn">Condition</label><select id="pn">${META.conds.map(c => `<option value="${c}" ${p.condition === c ? 'selected' : ''}>${c[0].toUpperCase() + c.slice(1)}</option>`).join('')}</select></div></div>
    <div class="grid2"><div><label for="ps">SKU <small>your own reference</small></label><input id="ps" type="text" maxlength="60" value="${esc(p.sku)}" required></div><div><label for="pb">Brand <small>optional</small></label><input id="pb" type="text" maxlength="60" value="${esc(p.brand)}"></div></div>
    <label for="pd">Description</label><textarea id="pd" maxlength="5000" style="min-height:160px">${esc(p.description)}</textarea>
    <p class="dim" style="font-size:.9rem">Buyers pay ${money(META.ship)} shipping per order from your shop, however many items they buy.</p>
    <div class="row"><button class="btn go">${id ? 'Save changes' : 'Publish listing'}</button>${id ? '' : '<button class="btn" type="button" id="another">Publish and add another</button>'}</div><p class="err" id="perr"></p></form>`;
  if (!id && !$('#ps').value) $('#ps').value = 'SKU-' + Date.now().toString(36).toUpperCase();
  const draw = () => { $('#imgs').innerHTML = imgs.map((u, i) => `<div class="im"><img src="${esc(u)}" alt="Photo ${i + 1}"><button type="button" data-x="${i}" aria-label="Remove photo ${i + 1}">×</button></div>`).join('') + (imgs.length < 8 ? '<button type="button" class="add" id="addimg">+ Add photos</button>' : '');
    $$('[data-x]').forEach(b => b.onclick = () => { imgs.splice(+b.dataset.x, 1); draw(); }); if ($('#addimg')) $('#addimg').onclick = () => $('#pi').click(); };
  draw();
  $('#pi').onchange = async () => { for (const f of [...$('#pi').files].slice(0, 8 - imgs.length)) { try { if (f.size > 6e6) throw new Error(f.name + ' is over 6 MB'); const j = await api('seller/images', { raw: f, type: f.type }); imgs.push(j.url); draw(); } catch (e) { toast(e.message); } } $('#pi').value = ''; };
  let again = false; if ($('#another')) $('#another').onclick = () => { again = true; $('#pf').requestSubmit(); };
  $('#pf').onsubmit = async e => { e.preventDefault(); try { await api('seller/products', { body: { id, sku: $('#ps').value, title: $('#pt').value, description: $('#pd').value, price: $('#pp').value, quantity: $('#pq').value, category: $('#pc').value, condition: $('#pn').value, brand: $('#pb').value, images: imgs } });
    toast(id ? 'Saved' : 'Your listing is live'); if (again) { again = false; editor(); } else go('/sell/listings'); } catch (er) { again = false; $('#perr').textContent = er.message; } };
}
function bulk() {
  if (needSeller()) return; title('Bulk upload');
  $('#view').innerHTML = `<h1>Bulk upload</h1>${hubTabs('/sell/bulk')}<div class="grid2" style="align-items:start"><div class="panel"><h2>1. Fill in the template</h2><p>One row per product. Save it as <b>CSV</b> or <b>Text (Tab delimited)</b> from Excel, Google Sheets or Numbers.</p><a class="btn" href="/api/seller/template.csv">Download the template</a>
      <p class="dim" style="font-size:.92rem;margin-top:14px">Amazon flat files (item_sku, item_name, standard_price, quantity, main_image_url…) and eBay files (Custom label, Title, Start price…) work as they are. Rows with a SKU you already have update that listing. Put <b>delete</b> in a <b>status</b> column to remove one.</p>
      <dl class="kv" style="font-size:.88rem"><dt>sku</dt><dd>your reference, required</dd><dt>title</dt><dd>required</dd><dt>price</dt><dd>in pounds, e.g. 12.50</dd><dt>quantity</dt><dd>stock</dd><dt>category</dt><dd>${esc(META.cats.slice(0, 4).join(', '))}…</dd><dt>condition</dt><dd>new, used or refurbished</dd><dt>image1–4</dt><dd>https:// links to photos</dd></dl></div>
    <div class="panel"><h2>2. Upload it</h2><div class="drop" id="bdrop" tabindex="0" role="button" aria-label="Choose your file"><b>Choose a file</b> or drop it here<br><span class="dim">.csv or .txt, up to 5,000 products</span></div><input type="file" id="bf" accept=".csv,.txt,.tsv,text/csv,text/plain" hidden><div id="bres"></div></div></div>`;
  let text = '';
  const take = async f => { if (!f) return; text = await f.text(); $('#bres').innerHTML = '<p class="dim">Checking your file…</p>';
    try { const r = await api('seller/bulk?dry=1', { raw: text, type: 'text/plain' }); $('#bres').innerHTML = `<h3 style="margin-top:16px">${esc(f.name)}</h3><p><b class="ok-t">${r.add}</b> new · <b>${r.update}</b> updates${r.delete ? ` · <b>${r.delete}</b> deletes` : ''} · <b class="${r.errors ? 'bad-t' : ''}">${r.errors}</b> with problems</p>
      ${r.errors ? `<div class="tblwrap"><table class="tbl"><thead><tr><th>Row</th><th>SKU</th><th>Problem</th></tr></thead><tbody>${r.rows.filter(x => x.errors).slice(0, 50).map(x => `<tr><td>${x.row}</td><td>${esc(x.sku)}</td><td class="bad-t">${esc(x.errors.join(', '))}</td></tr>`).join('')}</tbody></table></div><p class="dim">Rows with problems are skipped. Fix them and upload again any time.</p>` : ''}
      ${r.add + r.update + r.delete ? `<button class="btn go" id="bgo" type="button" style="margin-top:12px">Publish ${r.add + r.update + r.delete} product${r.add + r.update + r.delete > 1 ? 's' : ''}</button>` : ''}`;
      if ($('#bgo')) $('#bgo').onclick = async () => { $('#bgo').disabled = true; try { const j = await api('seller/bulk', { raw: text, type: 'text/plain' }); $('#bres').innerHTML = `<p class="ok-t" style="margin-top:16px"><b>Done.</b> ${j.add} added, ${j.update} updated${j.delete ? `, ${j.delete} deleted` : ''}.</p><a class="btn go" href="/sell/listings" data-nav>See your listings</a>`; } catch (e) { toast(e.message); $('#bgo').disabled = false; } };
    } catch (e) { $('#bres').innerHTML = `<p class="err">${esc(e.message)}</p>`; } };
  $('#bdrop').onclick = () => $('#bf').click(); $('#bdrop').onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#bf').click(); } }; $('#bf').onchange = () => take($('#bf').files[0]);
  $('#bdrop').ondragover = e => { e.preventDefault(); $('#bdrop').classList.add('over'); }; $('#bdrop').ondragleave = () => $('#bdrop').classList.remove('over'); $('#bdrop').ondrop = e => { e.preventDefault(); $('#bdrop').classList.remove('over'); take(e.dataTransfer.files[0]); };
}
async function sellOrders() {
  if (needSeller()) return; title('Orders'); const r = await api('seller/orders');
  $('#view').innerHTML = `<h1>Orders</h1>${hubTabs('/sell/orders')}${r.orders.length ? r.orders.map(o => `<section class="parcel" data-o="${o.id}"><div class="ph2"><span><b>${o.id}</b> · ${new Date(o.paidAt || o.created).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</span><span>${pill(o.status)}</span></div>
      ${o.lines.map(l => `<div class="line"><img src="${esc(l.img)}" alt=""><div>${esc(l.title)}<div class="dim">SKU ${esc(l.sku)} · Qty <b>${l.qty}</b></div></div><b>${money(l.price * l.qty)}</b></div>`).join('')}
      <div class="ph2" style="border:0;border-top:1px solid var(--line);align-items:flex-start"><div><b>Send to</b><br>${esc((o.address || {}).name || o.buyer)}<br><span class="dim">${esc((o.address || {}).lines || '')}</span></div><div style="text-align:right">Items ${money(o.items)}<br>Shipping ${money(o.shipping)}</div></div>
      <div class="ph2" style="border:0;border-top:1px solid var(--line)">${o.status === 'dispatched' ? `<span class="ok-t">Sent${o.tracking ? ` · ${esc(o.carrier || 'Tracking')}: ${esc(o.tracking)}` : ''}</span>` : `<form class="row disp" style="width:100%"><label class="sr" for="ca${o.id}">Carrier</label><input id="ca${o.id}" class="ca" type="text" placeholder="Carrier, e.g. Royal Mail" style="max-width:220px"><label class="sr" for="tr${o.id}">Tracking number</label><input id="tr${o.id}" class="tr" type="text" placeholder="Tracking number (optional)" style="max-width:240px"><button class="btn go sm">Mark as sent</button></form>`}</div></section>`).join('') : '<div class="empty">No orders yet. We e-mail you as soon as someone buys.</div>'}`;
  $$('.disp').forEach(f => f.onsubmit = async e => { e.preventDefault(); const id = f.closest('[data-o]').dataset.o; try { await api(`seller/orders/${id}/dispatch`, { body: { carrier: f.querySelector('.ca').value, tracking: f.querySelector('.tr').value } }); toast('Marked as sent. The buyer is told.'); sellOrders(); } catch (er) { toast(er.message); } });
}
function shopDetails() {
  if (needSeller()) return; title('Shop details'); const s = ME.seller;
  $('#view').innerHTML = `<h1>Shop details</h1>${hubTabs('/sell/shop')}<form id="sf" class="panel" style="max-width:700px"><label for="sn">Shop name</label><input id="sn" type="text" maxlength="60" value="${esc(s.storeName)}"><label for="sa">About your shop</label><textarea id="sa" maxlength="600">${esc(s.about)}</textarea>
    <button class="btn go" style="margin-top:14px">Save</button><p class="err" id="serr"></p><h3 style="margin-top:18px">Verified company</h3><p class="dim" style="margin:0">${esc(s.company.name)} · ${esc(s.company.number)}<br>${esc(s.company.address)}</p></form>`;
  $('#sf').onsubmit = async e => { e.preventDefault(); try { const j = await api('seller/profile', { body: { storeName: $('#sn').value, about: $('#sa').value } }); ME.seller = j.seller; toast('Saved'); } catch (er) { $('#serr').textContent = er.message; } };
}
async function admin() {
  if (need()) return; if (!ME.admin) { $('#view').innerHTML = '<div class="empty">Admins only.</div>'; return; } title('Admin'); const r = await api('admin/sellers'), st = r.stats;
  $('#view').innerHTML = `<h1>Admin</h1><div class="stats"><div><b>${st.sellers}</b><span>verified sellers</span></div><div><b>${st.products}</b><span>live listings</span></div><div><b>${st.orders}</b><span>paid orders</span></div><div><b>${money(st.sales)}</b><span>total sales</span></div></div>
    ${r.payouts.length ? `<h2>Payout requests</h2><table class="tbl" style="margin-bottom:22px"><tbody>${r.payouts.map(x => `<tr><td>${esc(x.store)}</td><td>${esc(x.seller)}</td><td>${money(x.amount)}</td><td>${new Date(x.at).toLocaleDateString('en-GB')}</td><td class="row"><button class="btn sm go" data-pay="${x.id}" type="button">Mark paid</button><button class="btn sm danger" data-rej="${x.id}" type="button">Reject</button></td></tr>`).join('')}</tbody></table>` : ''}
    <h2>Sellers</h2>${r.sellers.map(x => `<section class="panel" style="margin-bottom:14px" data-e="${esc(x.email)}"><div class="row between"><div><b>${esc(x.company.name)}</b> · ${esc(x.company.number)} ${pill(x.status)}<div class="dim" style="font-size:.9rem">${esc(x.name)} &lt;${esc(x.email)}&gt; · name on file: ${esc(x.legalName)} ${x.person ? `<span class="ok-t">(matches ${esc(x.person.name)}, ${esc(x.person.role)})</span>` : '<span class="bad-t">(not an officer)</span>'}</div></div>
      <div class="row">${x.docName ? `<a class="btn sm" href="/api/admin/doc/${encodeURIComponent(x.email)}" target="_blank" rel="noopener">Open document</a>` : ''}<button class="btn sm" data-a="recheck" type="button">Check again</button><button class="btn sm go" data-a="approve" type="button">Approve</button><button class="btn sm danger" data-a="reject" type="button">Reject</button>${x.status === 'verified' ? '<button class="btn sm danger" data-a="suspend" type="button">Suspend</button>' : ''}</div></div>${checksList(x.verify)}${x.reason ? `<p class="bad-t" style="margin:0">${esc(x.reason)}</p>` : ''}</section>`).join('') || '<div class="empty">No sellers yet.</div>'}`;
  $$('[data-a]').forEach(b => b.onclick = async () => { const e = b.closest('[data-e]').dataset.e, a = b.dataset.a; let reason = ''; if (a === 'reject' || a === 'suspend') { reason = prompt('Reason shown to the seller:') || ''; if (!reason) return; }
    b.disabled = true; try { await api('admin/sellers/' + encodeURIComponent(e), { body: { action: a, reason } }); toast('Done'); admin(); } catch (er) { toast(er.message); b.disabled = false; } });
  $$('[data-pay],[data-rej]').forEach(b => b.onclick = async () => { await api('admin/payouts/' + (b.dataset.pay || b.dataset.rej), { body: { action: b.dataset.pay ? 'paid' : 'reject' } }); admin(); });
}
ROUTES.push([/^\/sell\/start$/, sellStart], [/^\/sell$/, sell], [/^\/sell\/listings$/, listings], [/^\/sell\/new$/, () => editor()], [/^\/sell\/edit\/([a-f0-9]{10})$/, editor], [/^\/sell\/bulk$/, bulk], [/^\/sell\/orders$/, sellOrders], [/^\/sell\/shop$/, shopDetails], [/^\/admin$/, admin]);
